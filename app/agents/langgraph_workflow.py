# app/agents/langgraph_workflow.py
"""LangGraph workflow for the autonomous supply chain agent."""

import json
import logging
import os
from datetime import datetime
from typing import Dict, Any, Optional

from langgraph.graph import StateGraph, END

from app.agents.state import CycleState
from app.agents.nodes.fetch_data_node import fetch_data_node
from app.agents.nodes.forecast_node import forecast_node
from app.agents.nodes.decision_node import (
    DecisionNode,
    run_territorial_decision_node,
)
from app.agents.nodes.action_node import ActionNode
from app.agents.nodes.memory_node import MemoryNode
from app.models.database import SessionLocal
from app.agents.streaming import job_stream_manager
from app.agents.nodes.finance_node import FinanceNode
from app.config.settings import settings

# Import Decision Subgraph Nodes
from app.agents.nodes.decision_subgraph import (
    analyze_trends_node,
    check_constraints_node,
    optimize_cost_node,
)

logger = logging.getLogger("langgraph_workflow")

# Initialize node implementations
_finance_node_impl = FinanceNode()
_action_node_impl = ActionNode(session_factory=SessionLocal)
_memory_node_impl = MemoryNode()


def _load_dynamic_budget():
    try:
        config_path = os.path.join("app", "config", "dynamic_settings.json")
        if os.path.exists(config_path):
            with open(config_path, "r") as f:
                data = json.load(f)
                return data.get("budget", settings.DEFAULT_BUDGET)
    except Exception as e:
        logger.error(f"Failed to load dynamic settings: {e}")
    return settings.DEFAULT_BUDGET


def ensure_state(state) -> CycleState:
    """Convert dict to CycleState if needed."""
    if isinstance(state, dict):
        valid_fields = CycleState.__dataclass_fields__.keys()
        filtered = {k: v for k, v in state.items() if k in valid_fields}
        return CycleState(**filtered)
    return state


def state_to_dict(state: CycleState) -> dict:
    """Convert CycleState to dict for LangGraph."""
    return state.__dict__


def fetch_node_wrapper(state) -> dict:
    """Wrapper for fetch_data_node."""
    cycle_state = ensure_state(state)
    job_stream_manager.log_event(
        cycle_state.cycle_id, "progress", "🔄 Syncing with ERP system...", stage="FETCH"
    )
    result = fetch_data_node(cycle_state)
    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        f"✅ Data synced. {len(result.inventory_data)} SKUs & {len(result.territorial_kits)} territorial kits loaded.",
        stage="FETCH",
    )
    return state_to_dict(result)


def forecast_node_wrapper(state) -> dict:
    """Wrapper for forecast_node."""
    cycle_state = ensure_state(state)
    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        "🧠 Analyzing market trends...",
        stage="FORECAST",
    )
    result = forecast_node(cycle_state)
    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        f"✅ Forecasts updated for {len(result.forecast_results)} items.",
        stage="FORECAST",
    )
    return state_to_dict(result)


def analyze_trends_wrapper(state) -> dict:
    cycle_state = ensure_state(state)
    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        "📊 Subgraph: Analyzing trends...",
        stage="DECISION",
    )
    result = analyze_trends_node(cycle_state)
    return state_to_dict(result)


def check_constraints_wrapper(state) -> dict:
    cycle_state = ensure_state(state)
    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        "🚧 Subgraph: Checking constraints...",
        stage="DECISION",
    )
    result = check_constraints_node(cycle_state)
    return state_to_dict(result)


def optimize_cost_wrapper(state) -> dict:
    cycle_state = ensure_state(state)
    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        "💎 Subgraph: Optimizing cost...",
        stage="DECISION",
    )
    result = optimize_cost_node(cycle_state)

    reorders = [d for d in result.decisions if d.get("reorder_required")]
    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        f"Decisions complete. {len(reorders)} reorders identified.",
        stage="DECISION",
    )

    return state_to_dict(result)


def territorial_pulp_wrapper(state) -> dict:
    """Wrapper for run_territorial_decision_node (PuLP linear optimizer)."""
    cycle_state = ensure_state(state)
    scenario = getattr(cycle_state, "scenario_id", "NORMAL")
    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        f"📐 Running PuLP territorial optimization (scenario={scenario})...",
        stage="DECISION",
    )
    result = run_territorial_decision_node(cycle_state)
    solver_out = result.solver_output or {}
    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        (
            f"✅ PuLP complete: cost={solver_out.get('total_procurement_cost_mad', 0)} MAD, "
            f"remaining={solver_out.get('remaining_budget_mad', 0)} MAD, "
            f"risk={solver_out.get('estimated_stockout_risk_pct', 0)}%"
        ),
        details=solver_out,
        stage="DECISION",
    )
    return state_to_dict(result)


def finance_node_wrapper(state) -> dict:
    """Wrapper for finance_node."""
    cycle_state = ensure_state(state)
    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        "💰 Finance Agent reviewing budget...",
        stage="FINANCE",
    )

    result = _finance_node_impl.review_orders(cycle_state)

    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "finance_feedback",
        f"💰 {result['finance_feedback']}",
        details={"budget_remaining": result.get("budget_remaining")},
        stage="FINANCE",
    )

    return state_to_dict(cycle_state)


def action_node_wrapper(state) -> dict:
    """Wrapper for action_node."""
    cycle_state = ensure_state(state)
    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        "🛒 Preparing Purchase Orders...",
        stage="ACTION",
    )

    executed_actions = []
    for decision in cycle_state.decisions:
        if decision.get("reorder_required"):
            action_result = _action_node_impl.execute(decision)
            if action_result.get("executed"):
                executed_actions.append(action_result)
                job_stream_manager.log_event(
                    cycle_state.cycle_id,
                    "action_item",
                    f"✅ Order Placed: {action_result['sku']} - {action_result['quantity']} units",
                    details=action_result,
                    stage="ACTION",
                )

    cycle_state.actions = executed_actions

    job_stream_manager.log_event(
        cycle_state.cycle_id,
        "progress",
        f"✅ Cycle Complete. {len(executed_actions)} orders processed.",
        stage="ACTION",
    )
    return state_to_dict(cycle_state)


def memory_node_wrapper(state) -> dict:
    """Wrapper for memory_node."""
    cycle_state = ensure_state(state)

    summary = {"run_at": cycle_state.started_at.isoformat(), "summary": []}

    for decision in cycle_state.decisions:
        if decision.get("reorder_required"):
            summary["summary"].append(
                {
                    "sku": decision.get("sku"),
                    "product_name": decision.get("product_name"),
                    "decision": decision,
                }
            )

    _memory_node_impl.append_run_summary(SessionLocal, summary)

    return state_to_dict(cycle_state)


# Define the graph with Dict type
workflow = StateGraph(dict)

# Add nodes
workflow.add_node("fetch_data", fetch_node_wrapper)
workflow.add_node("forecast", forecast_node_wrapper)

# Decision Subgraph Nodes + Territorial PuLP Node
workflow.add_node("analyze_trends", analyze_trends_wrapper)
workflow.add_node("check_constraints", check_constraints_wrapper)
workflow.add_node("optimize_cost", optimize_cost_wrapper)
workflow.add_node("territorial_pulp", territorial_pulp_wrapper)

workflow.add_node("finance", finance_node_wrapper)
workflow.add_node("action", action_node_wrapper)
workflow.add_node("memory", memory_node_wrapper)

# Define edges
workflow.set_entry_point("fetch_data")
workflow.add_edge("fetch_data", "forecast")
workflow.add_edge("forecast", "analyze_trends")
workflow.add_edge("analyze_trends", "check_constraints")
workflow.add_edge("check_constraints", "optimize_cost")
workflow.add_edge("optimize_cost", "territorial_pulp")
workflow.add_edge("territorial_pulp", "finance")
workflow.add_edge("finance", "action")
workflow.add_edge("action", "memory")
workflow.add_edge("memory", END)

# Compile
app = workflow.compile()


def run_cycle(
    cycle_id: str,
    recent_revenue: float = 0.0,
    scenario_id: str = "NORMAL",
    max_allowed_by_kit: Optional[Dict[str, int]] = None,
):
    """Run the LangGraph workflow."""
    initial_state = {
        "cycle_id": cycle_id,
        "cycle_number": 1,
        "started_at": datetime.utcnow(),
        "inventory_data": [],
        "sales_data": [],
        "sales_by_sku": {},
        "orders_data": [],
        "pending_orders_by_sku": {},
        "overdue_orders": [],
        "alerts_data": [],
        "forecast_results": [],
        "analyzed_skus": [],
        "constrained_skus": [],
        "decisions": [],
        "actions": [],
        "agent_dialogues": [],
        "skip_forecast": False,
        "urgent_mode": False,
        "errors": [],
        "failed_skus": [],
        "summary": {},
        "completed": False,
        "budget": _load_dynamic_budget(),
        "recent_sales_revenue": recent_revenue,
        "finance_feedback": "",
        "finance_rejections": [],
        "negotiation_rounds": 0,
        "budget_remaining": 0.0,
        # Territorial / PuLP fields (Membre 1)
        "scenario_id": scenario_id,
        "budget_cap_mad": 180000.0,
        "douars_data": [],
        "territorial_kits": [],
        "max_allowed_by_kit": max_allowed_by_kit or {},
        "solver_output": {},
        "allocations": [],
    }

    try:
        result_state = app.invoke(initial_state)

        result_dict = {
            "cycle_id": cycle_id,
            "decisions": result_state.get("decisions", []),
            "actions": result_state.get("actions", []),
            "forecast_results": result_state.get("forecast_results", []),
            "status": "completed",
            "skus_processed": len(result_state.get("inventory_data", [])),
            "errors": result_state.get("errors", []),
            # Territorial / PuLP outputs
            "scenario_id": result_state.get("scenario_id", scenario_id),
            "budget_cap_mad": result_state.get("budget_cap_mad", 180000.0),
            "solver_output": result_state.get("solver_output", {}),
            "allocations": result_state.get("allocations", []),
        }

        return result_dict
    except Exception as e:
        logger.error(f"Workflow failed: {e}", exc_info=True)
        job_stream_manager.log_event(
            cycle_id, "error", f"Workflow failed: {str(e)}", stage="ERROR"
        )
        raise e