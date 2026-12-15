# app/agents/nodes/pulp_territorial_optimizer.py
import logging
from typing import Dict, Any, List, Optional
import numpy as np
import pulp
from scipy.optimize import milp, LinearConstraint, Bounds

logger = logging.getLogger("pulp_territorial_optimizer")

BASE_BUDGET_MAD = 180000.0
MAX_DEPOT_CAPACITY = 3500

SCENARIO_RULES: Dict[str, Dict[str, float]] = {
    "NORMAL": {
        "budget": BASE_BUDGET_MAD,
        "demand_multiplier": 1.0,
    },
    "CHOC_NEIGE": {
        "budget": BASE_BUDGET_MAD,
        "demand_multiplier": 1.35,
    },
    "BUDGET_SERRE": {
        "budget": BASE_BUDGET_MAD * 0.75,  # 135000.0
        "demand_multiplier": 1.15,
    },
}


def _create_var(
    problem: pulp.LpProblem,
    name: str,
    low_bound: Optional[float] = None,
    up_bound: Optional[float] = None,
    is_integer: bool = False,
):
    """Crée une variable compatible avec PuLP 4.x (add_variable) et PuLP <=3.x."""
    cat_v4 = "Integer" if is_integer else "Continuous"
    if hasattr(problem, "add_variable"):
        return problem.add_variable(
            name,
            lowBound=low_bound,
            upBound=up_bound,
            cat=cat_v4,
        )
    cat_v3 = pulp.LpInteger if is_integer else pulp.LpContinuous
    return pulp.LpVariable(
        name,
        lowBound=low_bound,
        upBound=up_bound,
        cat=cat_v3,
    )


def _solve_with_scipy(
    prepared_kits: List[Dict[str, Any]],
    budget_cap: float,
) -> tuple[str, Dict[str, float]]:
    """
    Résout le même problème d'optimisation via scipy.optimize.milp
    lorsque le solveur externe PuLP/HiGHS est indisponible.
    Variables : [x_0..x_{n-1} (entiers), unmet_0..unmet_{n-1} (continus >= 0)]
    """
    n = len(prepared_kits)
    if n == 0:
        return "Optimal", {}

    c = np.zeros(2 * n, dtype=float)
    lb = np.zeros(2 * n, dtype=float)
    ub = np.full(2 * n, np.inf, dtype=float)
    integrality = np.zeros(2 * n, dtype=int)

    for i, item in enumerate(prepared_kits):
        c[i] = item["unit_cost_mad"]
        lb[i] = 0.0
        if item["max_allowed"] is not None:
            ub[i] = float(item["max_allowed"])
        integrality[i] = 1  # x_i entier

        c[n + i] = 10000.0
        lb[n + i] = 0.0
        integrality[n + i] = 0  # unmet_i continu

    rows = []
    row_lb = []
    row_ub = []

    # 1) unmet_i + x_i >= adjusted_demand_i - current_depot_stock_i
    for i, item in enumerate(prepared_kits):
        r = np.zeros(2 * n, dtype=float)
        r[i] = 1.0
        r[n + i] = 1.0
        rhs = item["adjusted_demand"] - float(item["current_depot_stock"])
        rows.append(r)
        row_lb.append(rhs)
        row_ub.append(np.inf)

    # 2) sum(unit_cost_mad * x_i) <= budget_cap
    r_bud = np.zeros(2 * n, dtype=float)
    for i, item in enumerate(prepared_kits):
        r_bud[i] = item["unit_cost_mad"]
    rows.append(r_bud)
    row_lb.append(-np.inf)
    row_ub.append(float(budget_cap))

    # 3) sum(x_i) <= MAX_DEPOT_CAPACITY - sum(current_depot_stock_i)
    total_init_stock = sum(float(item["current_depot_stock"]) for item in prepared_kits)
    r_cap = np.zeros(2 * n, dtype=float)
    for i in range(n):
        r_cap[i] = 1.0
    rows.append(r_cap)
    row_lb.append(-np.inf)
    row_ub.append(float(MAX_DEPOT_CAPACITY) - total_init_stock)

    A = np.vstack(rows)
    constraints = LinearConstraint(A, lb=np.array(row_lb), ub=np.array(row_ub))
    bounds = Bounds(lb=lb, ub=ub)

    res = milp(c=c, integrality=integrality, bounds=bounds, constraints=constraints)
    qty_map: Dict[str, float] = {}
    for i, item in enumerate(prepared_kits):
        val = float(res.x[i]) if (res.x is not None and len(res.x) > i) else 0.0
        qty_map[item["kit_id"]] = max(0.0, val)

    status_str = "Optimal" if res.success else (res.message or "Fallback_MILP")
    return status_str, qty_map


def solve_territorial_allocation(
    kits: List[Dict[str, Any]],
    scenario_id: str = "NORMAL",
    max_allowed_by_kit: Optional[Dict[str, int]] = None,
) -> Dict[str, Any]:
    """
    Exécute le modèle d'optimisation pour l'allocation des kits (PuLP en priorité,
    avec repli automatique sur SciPy MILP si aucun solveur PuLP n'est exécutable).
    """
    scen_key = (scenario_id or "NORMAL").upper().strip()
    if scen_key not in SCENARIO_RULES:
        raise ValueError(
            f"Scénario invalide '{scenario_id}'. Scénarios supportés : {list(SCENARIO_RULES.keys())}"
        )

    budget_cap = float(SCENARIO_RULES[scen_key]["budget"])
    demand_mult = float(SCENARIO_RULES[scen_key]["demand_multiplier"])
    caps = max_allowed_by_kit or {}

    prepared_kits: List[Dict[str, Any]] = []
    for idx, kit in enumerate(kits):
        kit_id = str(kit.get("kit_id") or kit.get("id") or kit.get("sku") or f"KIT_{idx+1}")
        kit_name = str(kit.get("kit_name") or kit.get("name") or kit_id)
        unit_cost = float(kit.get("unit_cost_mad", 0.0))
        depot_stock = max(0, int(kit.get("current_depot_stock", 0)))
        forecast_dem = max(0.0, float(kit.get("forecasted_demand", 0.0)))
        adj_demand = forecast_dem * demand_mult

        raw_cap = caps.get(kit_id, kit.get("max_allowed", None))
        max_allowed = max(0, int(raw_cap)) if raw_cap is not None else None

        prepared_kits.append(
            {
                "kit_id": kit_id,
                "kit_name": kit_name,
                "douar": kit.get("douar"),
                "unit_cost_mad": unit_cost,
                "current_depot_stock": depot_stock,
                "forecasted_demand": forecast_dem,
                "adjusted_demand": adj_demand,
                "max_allowed": max_allowed,
            }
        )

    problem = pulp.LpProblem(f"Territorial_Supply_{scen_key}", pulp.LpMinimize)

    x_vars: Dict[str, Any] = {}
    unmet_vars: Dict[str, Any] = {}

    for item in prepared_kits:
        kid = item["kit_id"]
        x_vars[kid] = _create_var(
            problem,
            f"x_{kid}",
            low_bound=0,
            up_bound=item["max_allowed"],
            is_integer=True,
        )
        unmet_vars[kid] = _create_var(
            problem,
            f"unmet_{kid}",
            low_bound=0.0,
            up_bound=None,
            is_integer=False,
        )

        problem += (
            unmet_vars[kid] >= item["adjusted_demand"] - (item["current_depot_stock"] + x_vars[kid]),
            f"unmet_def_{kid}",
        )

        if item["max_allowed"] is not None:
            problem += (
                x_vars[kid] <= item["max_allowed"],
                f"arbitrage_cap_{kid}",
            )

    problem += (
        pulp.lpSum(item["unit_cost_mad"] * x_vars[item["kit_id"]] for item in prepared_kits) <= budget_cap,
        "budget_cap_constraint",
    )

    problem += (
        pulp.lpSum(item["current_depot_stock"] + x_vars[item["kit_id"]] for item in prepared_kits)
        <= MAX_DEPOT_CAPACITY,
        "depot_capacity_constraint",
    )

    problem += (
        pulp.lpSum(
            10000.0 * unmet_vars[item["kit_id"]] + item["unit_cost_mad"] * x_vars[item["kit_id"]]
            for item in prepared_kits
        ),
        "objective_min_unmet_and_cost",
    )

    scipy_qty_map: Optional[Dict[str, float]] = None
    try:
        solve_result = problem.solve()
        if hasattr(solve_result, "status_str"):
            solver_status = str(solve_result.status_str)
        else:
            solver_status = pulp.LpStatus.get(solve_result, str(solve_result))
    except Exception as exc:
        logger.warning(f"PuLP solver unavailable ({exc}), switching to SciPy MILP fallback.")
        solver_status, scipy_qty_map = _solve_with_scipy(prepared_kits, budget_cap)

    allocations: List[Dict[str, Any]] = []
    total_procurement_cost = 0.0
    total_depot_stock_after = 0
    total_adjusted_demand = 0.0
    total_unmet_demand = 0.0

    for item in prepared_kits:
        kid = item["kit_id"]
        if scipy_qty_map is not None:
            val = scipy_qty_map.get(kid, 0.0)
        else:
            val = pulp.value(x_vars[kid])

        order_qty = max(0, int(round(float(val) if val is not None else 0.0)))
        cost_i = round(order_qty * item["unit_cost_mad"], 2)
        stock_after_i = item["current_depot_stock"] + order_qty
        unmet_i = round(max(0.0, item["adjusted_demand"] - stock_after_i), 2)

        needed_to_cover = max(0.0, item["adjusted_demand"] - item["current_depot_stock"])
        was_capped_by_agent = item["max_allowed"] is not None and (
            order_qty < needed_to_cover
            or (order_qty == item["max_allowed"] and needed_to_cover > item["max_allowed"])
        )
        was_constrained = order_qty + 1e-6 < needed_to_cover

        alloc_status = "REDUIT_PAR_AGENT" if (was_capped_by_agent or was_constrained) else "PROTEGE"

        total_procurement_cost += cost_i
        total_depot_stock_after += stock_after_i
        total_adjusted_demand += item["adjusted_demand"]
        total_unmet_demand += unmet_i

        allocations.append(
            {
                "kit_id": kid,
                "kit_name": item["kit_name"],
                "douar": item["douar"],
                "unit_cost_mad": item["unit_cost_mad"],
                "current_depot_stock": item["current_depot_stock"],
                "forecasted_demand": item["forecasted_demand"],
                "adjusted_demand": round(item["adjusted_demand"], 2),
                "order_quantity": order_qty,
                "unmet_demand": unmet_i,
                "max_allowed": item["max_allowed"],
                "status": alloc_status,
            }
        )

    total_procurement_cost = round(total_procurement_cost, 2)
    remaining_budget = round(budget_cap - total_procurement_cost, 2)
    total_adjusted_demand = round(total_adjusted_demand, 2)
    total_unmet_demand = round(total_unmet_demand, 2)

    stockout_risk_pct = (
        round((total_unmet_demand / total_adjusted_demand) * 100.0, 2)
        if total_adjusted_demand > 0
        else 0.0
    )

    solver_output = {
        "solver_status": solver_status,
        "scenario_id": scen_key,
        "budget_cap_mad": round(budget_cap, 2),
        "total_procurement_cost_mad": total_procurement_cost,
        "remaining_budget_mad": remaining_budget,
        "total_depot_stock_after": total_depot_stock_after,
        "total_adjusted_demand": total_adjusted_demand,
        "total_unmet_demand": total_unmet_demand,
        "estimated_stockout_risk_pct": stockout_risk_pct,
        "allocations": allocations,
    }

    logger.info(
        f"[PuLP/SciPy:{scen_key}] Status={solver_status} | Cost={total_procurement_cost} MAD | "
        f"Remaining={remaining_budget} MAD | StockoutRisk={stockout_risk_pct}%"
    )
    return solver_output