from typing import Dict, Any, Callable
from langgraph.graph import StateGraph, END
from app.agents.territorial_state import TerritorialAgentState
from app.agents.nodes.pulp_territorial_optimizer import solve_territorial_allocation

# ---------------------------------------------------------------------------
# 1. Solveur de secours (même signature que la fonction PuLP de Membre 1)
#    Permet de tester votre boucle LangGraph immédiatement en autonomie.
# ---------------------------------------------------------------------------
def _fallback_solver(
    schema_data: dict,
    scenario_id: str,
    max_qty_overrides: dict[str, int] | None = None,
    enforce_budget: bool = True,
) -> dict:
    max_qty_overrides = max_qty_overrides or {}
    scenarios = {s["scenario_id"]: s for s in schema_data["scenarios"]}
    sc = scenarios[scenario_id]

    budget_cap = schema_data["budget_cap_mad"] * sc["budget_multiplier"]
    demand_mult = sc["demand_multiplier"]

    # Tri par ratio pénalité/coût décroissant pour simuler l'optimisation
    skus = sorted(
        schema_data["supply_kits_skus"],
        key=lambda x: x["stockout_penalty_mad"] / x["unit_cost_mad"],
        reverse=True,
    )

    allocations = []
    total_cost = 0.0
    total_unmet = 0
    total_net_demand = 0

    for sku in skus:
        sid = sku["sku_id"]
        net_demand = max(
            0, round(sku["forecasted_demand"] * demand_mult) - sku["current_depot_stock"]
        )
        total_net_demand += net_demand

        allowed_qty = max_qty_overrides.get(sid, net_demand)
        target_qty = min(net_demand, allowed_qty)

        if enforce_budget:
            affordable_qty = int((budget_cap - total_cost) // sku["unit_cost_mad"])
            qty = max(0, min(target_qty, affordable_qty))
        else:
            qty = target_qty

        line_cost = round(qty * sku["unit_cost_mad"], 2)
        total_cost += line_cost
        total_unmet += max(0, net_demand - qty)

        allocations.append({
            "sku_id": sid,
            "recommended_order_qty": qty,
            "line_cost_mad": line_cost,
            "status": "STANDARD",
        })

    # Remettre les kits dans l'ordre initial du schéma JSON
    order_map = {s["sku_id"]: i for i, s in enumerate(schema_data["supply_kits_skus"])}
    allocations.sort(key=lambda a: order_map[a["sku_id"]])

    risk_pct = round(
        (total_unmet / total_net_demand * 100) if total_net_demand > 0 else 0.0, 1
    )

    return {
        "total_procurement_cost_mad": round(total_cost, 2),
        "remaining_budget_mad": round(budget_cap - total_cost, 2),
        "estimated_stockout_risk_pct": risk_pct,
        "allocations": allocations,
    }

def membre1_pulp_solver(
    schema_data: dict,
    scenario_id: str,
    max_qty_overrides: dict[str, int] | None = None,
    enforce_budget: bool = True,
) -> dict:
    """Adapte la fonction PuLP de Membre 1 au contrat JSON de l'agent LangGraph."""
    scenarios = {s["scenario_id"]: s for s in schema_data["scenarios"]}
    sc = scenarios[scenario_id]
    budget_cap = float(schema_data["budget_cap_mad"] * sc["budget_multiplier"])
    demand_mult = float(sc["demand_multiplier"])

    # Itération 1 : calcul du besoin brut sans plafond budgétaire (avant appel à PuLP)
    if not enforce_budget:
        allocations = []
        total_cost = 0.0
        for sku in schema_data["supply_kits_skus"]:
            net_demand = max(
                0, round(sku["forecasted_demand"] * demand_mult) - sku["current_depot_stock"]
            )
            line_cost = round(net_demand * sku["unit_cost_mad"], 2)
            total_cost += line_cost
            allocations.append({
                "sku_id": sku["sku_id"],
                "recommended_order_qty": net_demand,
                "line_cost_mad": line_cost,
                "status": "STANDARD",
            })
        return {
            "total_procurement_cost_mad": round(total_cost, 2),
            "remaining_budget_mad": round(budget_cap - total_cost, 2),
            "estimated_stockout_risk_pct": 0.0,
            "allocations": allocations,
        }

    # Itération 2+ : appel au solveur PuLP de Membre 1 (sans passer enforce_budget)
    adapted_kits = [
        {
            **sku,
            "kit_id": sku["sku_id"],
            "kit_name": sku["label"],
        }
        for sku in schema_data["supply_kits_skus"]
    ]

    pulp_res = solve_territorial_allocation(
        kits=adapted_kits,
        scenario_id=scenario_id,
        max_allowed_by_kit=max_qty_overrides,
    )

    mapped_allocations = [
        {
            "sku_id": item["kit_id"],
            "recommended_order_qty": item["order_quantity"],
            "line_cost_mad": round(item["order_quantity"] * item["unit_cost_mad"], 2),
            "status": "STANDARD",
        }
        for item in pulp_res["allocations"]
    ]

    return {
        "total_procurement_cost_mad": pulp_res["total_procurement_cost_mad"],
        "remaining_budget_mad": pulp_res["remaining_budget_mad"],
        "estimated_stockout_risk_pct": pulp_res["estimated_stockout_risk_pct"],
        "allocations": mapped_allocations,
    }
# ---------------------------------------------------------------------------
# 2. Graphe cyclique LangGraph (4 nœuds + routage conditionnel)
# ---------------------------------------------------------------------------

def build_territorial_graph(solver_fn: Callable = membre1_pulp_solver):

    def noeud_evaluation_initiale(state: TerritorialAgentState) -> Dict[str, Any]:
        """Itération 1 : évalue le besoin brut du scénario sans plafond strict."""
        schema = state["schema_data"]
        sc_id = state["scenario_id"]
        scenarios = {s["scenario_id"]: s for s in schema["scenarios"]}
        sc = scenarios[sc_id]

        budget_cap = round(schema["budget_cap_mad"] * sc["budget_multiplier"], 2)
        max_units = schema["max_depot_capacity_units"]

        raw_output = solver_fn(
            schema_data=schema,
            scenario_id=sc_id,
            max_qty_overrides=None,
            enforce_budget=False,
        )

        cost = raw_output["total_procurement_cost_mad"]
        total_units = sum(a["recommended_order_qty"] for a in raw_output["allocations"])
        overrun = round(max(0.0, cost - budget_cap), 2)
        satisfied = (cost <= budget_cap) and (total_units <= max_units)

        logs = list(state.get("agent_negotiation_log", []))
        if overrun > 0:
            hausse_pct = int(round((sc["demand_multiplier"] - 1.0) * 100))
            detail_choc = (
                f" suite à la hausse de demande (+{hausse_pct}%)" if hausse_pct > 0 else ""
            )
            logs.append(
                f"Itération 1 : Dépassement budgétaire de +{overrun:,.0f} MAD{detail_choc} "
                f"(besoin brut : {cost:,.0f} MAD vs enveloppe : {budget_cap:,.0f} MAD).".replace(",", " ")
            )
        else:
            logs.append(
                f"Itération 1 : Enveloppe budgétaire respectée "
                f"({cost:,.0f} MAD <= {budget_cap:,.0f} MAD).".replace(",", " ")
            )

        return {
            "budget_cap_mad": budget_cap,
            "max_depot_capacity_units": max_units,
            "iteration_count": 1,
            "constraints_satisfied": satisfied,
            "solver_output": raw_output,
            "initial_overrun_mad": overrun,
            "agent_negotiation_log": logs,
        }

    def routeur_contraintes(state: TerritorialAgentState) -> str:
        """Arête conditionnelle : déclenche l'arbitrage si le budget/stock dépasse."""
        if state["constraints_satisfied"] or state["iteration_count"] >= 3:
            return "finaliser"
        return "arbitrer"

    def noeud_arbitrage_priorites(state: TerritorialAgentState) -> Dict[str, Any]:
        """Règle métier : coupe BASSE/MOYENNE pour protéger les kits CRITIQUE."""
        schema = state["schema_data"]
        sc_id = state["scenario_id"]
        skus_by_id = {s["sku_id"]: s for s in schema["supply_kits_skus"]}
        current_allocs = {
            a["sku_id"]: a["recommended_order_qty"]
            for a in state["solver_output"]["allocations"]
        }

        overrides = dict(state.get("max_qty_overrides", {}))
        reduced = set(state.get("reduced_skus", []))
        protected = set(state.get("protected_skus", []))
        iteration = state["iteration_count"]

        cut_labels = []
        capped_labels = []

        for sku_id, sku in skus_by_id.items():
            prio = sku["priority"]
            short_name = sku["label"].split("(")[0].strip()

            if prio == "CRITIQUE":
                protected.add(sku_id)

            elif prio == "BASSE":
                overrides[sku_id] = 0
                reduced.add(sku_id)
                cut_labels.append(f"{short_name} ({sku_id})")

            elif prio == "MOYENNE":
                # En scénario de crise ou itération >= 2, on coupe à 0 ; sinon plafonné à 25 %
                if sc_id in ("CHOC_NEIGE", "BUDGET_SERRE") or iteration >= 2:
                    overrides[sku_id] = 0
                    reduced.add(sku_id)
                    cut_labels.append(f"{short_name} ({sku_id})")
                else:
                    overrides[sku_id] = int(current_allocs.get(sku_id, 0) * 0.25)
                    reduced.add(sku_id)
                    capped_labels.append(f"{short_name} ({sku_id})")

            elif prio == "HAUTE" and (sc_id == "BUDGET_SERRE" or iteration >= 2):
                overrides[sku_id] = int(current_allocs.get(sku_id, 0) * 0.50)
                reduced.add(sku_id)
                capped_labels.append(f"{short_name} ({sku_id})")

        logs = list(state["agent_negotiation_log"])
        actions_msg = []
        if cut_labels:
            actions_msg.append(f"réduction à 0 de {', '.join(cut_labels)}")
        if capped_labels:
            actions_msg.append(f"plafonnement de {', '.join(capped_labels)}")

        phrase_actions = " et ".join(actions_msg)
        phrase_actions = phrase_actions[0].upper() + phrase_actions[1:]
        logs.append(
            f"Arbitrage Agent : {phrase_actions} "
            f"pour sécuriser les paniers alimentaires, le gaz et la santé (CRITIQUE)."
        )

        return {
            "max_qty_overrides": overrides,
            "reduced_skus": list(reduced),
            "protected_skus": list(protected),
            "agent_negotiation_log": logs,
        }

    def noeud_resolution_contrainte(state: TerritorialAgentState) -> Dict[str, Any]:
        """Relance le solveur sous contrainte budgétaire stricte avec les plafonds."""
        next_iter = state["iteration_count"] + 1
        new_output = solver_fn(
            schema_data=state["schema_data"],
            scenario_id=state["scenario_id"],
            max_qty_overrides=state["max_qty_overrides"],
            enforce_budget=True,
        )

        cost = new_output["total_procurement_cost_mad"]
        total_units = sum(a["recommended_order_qty"] for a in new_output["allocations"])
        budget_cap = state["budget_cap_mad"]
        satisfied = (cost <= budget_cap) and (
            total_units <= state["max_depot_capacity_units"]
        )

        logs = list(state["agent_negotiation_log"])
        if satisfied:
            logs.append(
                f"Itération {next_iter} : Contrainte budgétaire respectée "
                f"({cost:,.0f} MAD <= {budget_cap:,.0f} MAD). Validation transmise.".replace(",", " ")
            )
        else:
            logs.append(
                f"Itération {next_iter} : Tension persistante ({cost:,.0f} MAD), "
                f"nouvel ajustement requis.".replace(",", " ")
            )

        return {
            "iteration_count": next_iter,
            "constraints_satisfied": satisfied,
            "solver_output": new_output,
            "agent_negotiation_log": logs,
        }

    def noeud_finalisation(state: TerritorialAgentState) -> Dict[str, Any]:
        """Assigne le statut final (PROTEGE / REDUIT_PAR_AGENT) à chaque kit."""
        skus_by_id = {s["sku_id"]: s for s in state["schema_data"]["supply_kits_skus"]}
        reduced = set(state.get("reduced_skus", []))
        protected = set(state.get("protected_skus", []))

        output = dict(state["solver_output"])
        annotated_allocs = []
        for item in output["allocations"]:
            sid = item["sku_id"]
            prio = skus_by_id[sid]["priority"]
            if sid in reduced:
                status = "REDUIT_PAR_AGENT"
            elif sid in protected or prio == "CRITIQUE":
                status = "PROTEGE"
            else:
                status = "STANDARD"
            annotated_allocs.append({**item, "status": status})

        output["allocations"] = annotated_allocs
        return {"solver_output": output}

    # Assemblage du StateGraph LangGraph
    workflow = StateGraph(TerritorialAgentState)
    workflow.add_node("evaluation_initiale", noeud_evaluation_initiale)
    workflow.add_node("arbitrage_priorites", noeud_arbitrage_priorites)
    workflow.add_node("resolution_contrainte", noeud_resolution_contrainte)
    workflow.add_node("finalisation", noeud_finalisation)

    workflow.set_entry_point("evaluation_initiale")
    workflow.add_conditional_edges(
        "evaluation_initiale",
        routeur_contraintes,
        {"arbitrer": "arbitrage_priorites", "finaliser": "finalisation"},
    )
    workflow.add_edge("arbitrage_priorites", "resolution_contrainte")
    workflow.add_conditional_edges(
        "resolution_contrainte",
        routeur_contraintes,
        {"arbitrer": "arbitrage_priorites", "finaliser": "finalisation"},
    )
    workflow.add_edge("finalisation", END)

    return workflow.compile()


def run_territorial_arbitrage(
    schema_data: Dict[str, Any],
    scenario_id: str = "CHOC_NEIGE",
    solver_fn: Callable = membre1_pulp_solver,
) -> Dict[str, Any]:
    """Exécute la boucle complète et renvoie exactement les 6 clés de AgentState."""
    app_graph = build_territorial_graph(solver_fn=solver_fn)
    initial_state: TerritorialAgentState = {
        "scenario_id": scenario_id,
        "budget_cap_mad": schema_data["budget_cap_mad"],
        "iteration_count": 0,
        "constraints_satisfied": False,
        "solver_output": {
            "total_procurement_cost_mad": 0.0,
            "remaining_budget_mad": 0.0,
            "estimated_stockout_risk_pct": 0.0,
            "allocations": [],
        },
        "agent_negotiation_log": [],
        "schema_data": schema_data,
        "max_depot_capacity_units": schema_data["max_depot_capacity_units"],
        "max_qty_overrides": {},
        "reduced_skus": [],
        "protected_skus": [],
        "initial_overrun_mad": 0.0,
    }

    final_state = app_graph.invoke(initial_state)

    return {
        "scenario_id": final_state["scenario_id"],
        "budget_cap_mad": final_state["budget_cap_mad"],
        "iteration_count": final_state["iteration_count"],
        "constraints_satisfied": final_state["constraints_satisfied"],
        "solver_output": final_state["solver_output"],
        "agent_negotiation_log": final_state["agent_negotiation_log"],
    }