from typing import TypedDict, List, Dict, Any


class AllocationItem(TypedDict):
    sku_id: str
    recommended_order_qty: int
    line_cost_mad: float
    status: str  # "PROTEGE" | "REDUIT_PAR_AGENT" | "STANDARD"


class SolverOutput(TypedDict):
    total_procurement_cost_mad: float
    remaining_budget_mad: float
    estimated_stockout_risk_pct: float
    allocations: List[AllocationItem]


class TerritorialAgentState(TypedDict):
    # --- Clés publiques du contrat AgentState (intouchables) ---
    scenario_id: str
    budget_cap_mad: float
    iteration_count: int
    constraints_satisfied: bool
    solver_output: SolverOutput
    agent_negotiation_log: List[str]

    # --- Clés internes utilisées uniquement pendant la boucle LangGraph ---
    schema_data: Dict[str, Any]
    max_depot_capacity_units: int
    max_qty_overrides: Dict[str, int]
    reduced_skus: List[str]
    protected_skus: List[str]
    initial_overrun_mad: float