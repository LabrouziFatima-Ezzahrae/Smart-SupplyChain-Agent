# app/agents/nodes/decision_node.py
"""LangGraph node: Make reorder decisions based on forecasts and territorial PuLP optimization."""

import logging
from typing import Dict, Any, List

from app.agents.nodes.intelligent_decision_node import (
    IntelligentDecisionNode,
    UrgencyLevel,
)
from app.agents.nodes.pulp_territorial_optimizer import solve_territorial_allocation
from app.agents.nodes.fetch_data_node import load_territorial_supply_data
from app.agents.state import CycleState

logger = logging.getLogger(__name__)


class DecisionNode:
    """
    Decision node wrapper that bridges the agent cycle with intelligent decision engine.

    Supports both old simple API and new advanced API with sales history.
    """

    def __init__(self, service_level: float = 0.95, cost_multiplier: float = 1.0):
        """
        Args:
            service_level: Target service level (0-1). Higher = less stockout risk.
            cost_multiplier: Adjust cost optimization aggressiveness.
        """
        self.engine = IntelligentDecisionNode(
            service_level=service_level, cost_multiplier=cost_multiplier
        )

    def decide(
        self,
        sku_item: Dict[str, Any],
        forecast: Dict[str, Any],
        learned_params: Dict[str, Any] = None,
        recent_sales: List[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Make reorder decision using intelligent decision engine.

        Args:
            sku_item: Inventory record (dict or object with attributes)
            forecast: 7-day forecast from LLM
            learned_params: Optional learned parameters from feedback
            recent_sales: Optional recent sales for volatility calculation

        Returns:
            Dict with decision results (backward compatible with old format)
        """

        # Handle both dict and object input
        if not isinstance(sku_item, dict):
            sku_item = sku_item.__dict__ if hasattr(sku_item, "__dict__") else {}

        # Default to empty sales list if not provided (fallback to baseline)
        if recent_sales is None:
            recent_sales = []

        try:
            # Call intelligent decision engine
            result = self.engine.decide(
                sku_item=sku_item,
                forecast=forecast,
                recent_sales=recent_sales,
                pending_orders=sku_item.get("pending_orders", 0),
                learned_params=learned_params,
            )

            # Convert DecisionResult to dict for backward compatibility
            return {
                "reorder_required": result.reorder_required,
                "order_quantity": result.order_quantity,
                "urgency_level": result.urgency_level.value,
                "reason": result.reason,
                "details": result.details,
                "cost_analysis": result.cost_analysis,
                "explanation": result.reason,  # For backward compatibility
            }

        except Exception as e:
            logger.error(f"Decision error: {str(e)}")
            # Fallback: conservative decision
            current = sku_item.get("quantity", 0)
            threshold = sku_item.get("threshold", 10)

            if current < threshold:
                order_qty = int(threshold * 1.5 - current)
            else:
                order_qty = 0

            return {
                "reorder_required": order_qty > 0,
                "order_quantity": order_qty,
                "urgency_level": "medium" if order_qty > 0 else "low",
                "reason": f"Decision failed; using fallback (stock: {current}, threshold: {threshold})",
                "details": {"error": str(e)},
                "cost_analysis": {},
                "explanation": "Fallback decision",
            }


def run_territorial_decision_node(state: CycleState) -> CycleState:
    """
    LangGraph node: Execute PuLP linear optimization for territorial kits
    and update state budget & solver output fields.
    """
    try:
        kits = getattr(state, "territorial_kits", None) or []
        if not kits:
            kits, douars = load_territorial_supply_data()
            state.territorial_kits = kits
            if not getattr(state, "douars_data", None):
                state.douars_data = douars

        scenario_id = getattr(state, "scenario_id", None) or "NORMAL"
        max_allowed = getattr(state, "max_allowed_by_kit", None) or {}

        solver_out = solve_territorial_allocation(
            kits=kits,
            scenario_id=scenario_id,
            max_allowed_by_kit=max_allowed,
        )

        budget_cap = float(solver_out["budget_cap_mad"])
        remaining_budget = float(solver_out["remaining_budget_mad"])

        state.budget_cap_mad = budget_cap
        state.budget = budget_cap
        state.solver_output = solver_out
        state.budget_remaining = remaining_budget

        if hasattr(state, "allocations"):
            state.allocations = solver_out.get("allocations", [])

        logger.info(
            f"[{state.cycle_id}] Territorial PuLP decision complete: "
            f"scenario={solver_out['scenario_id']}, budget_cap={budget_cap}, "
            f"remaining={remaining_budget}, risk={solver_out['estimated_stockout_risk_pct']}%"
        )
        return state

    except Exception as e:
        logger.error(f"[{state.cycle_id}] Territorial decision error: {str(e)}")
        if hasattr(state, "add_error"):
            state.add_error("TERRITORIAL_DECISION", str(e))
        elif hasattr(state, "errors") and isinstance(state.errors, list):
            state.errors.append(str(e))
        return state