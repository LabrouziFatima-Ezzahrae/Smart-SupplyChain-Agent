# app/agents/nodes/fetch_data_node.py
"""LangGraph node: Fetch inventory, sales, orders, and territorial supply data."""

import json
import logging
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, Any, List, Tuple
from sqlalchemy.orm import Session

from app.models.database import SessionLocal
from app.models import schemas
from app.utils.common import serialize_model
from app.agents.state import CycleState

logger = logging.getLogger("fetch_data_node")

SCENARIO_BUDGETS_MAD: Dict[str, float] = {
    "NORMAL": 180000.0,
    "CHOC_NEIGE": 180000.0,
    "BUDGET_SERRE": 180000.0 * 0.75,  # 135000.0
}

FALLBACK_DOUARS: List[Dict[str, Any]] = [
    {"douar_id": "DOUAR_01", "name": "Douar Tizi", "priority": 1},
    {"douar_id": "DOUAR_02", "name": "Douar Anfgou", "priority": 1},
    {"douar_id": "DOUAR_03", "name": "Douar Imilchil", "priority": 2},
    {"douar_id": "DOUAR_04", "name": "Douar Ait Hkim", "priority": 2},
]

FALLBACK_KITS: List[Dict[str, Any]] = [
    {
        "kit_id": "KIT_ALIM_01",
        "kit_name": "Kit Alimentaire Essentiel",
        "unit_cost_mad": 450.0,
        "current_depot_stock": 220,
        "forecasted_demand": 420.0,
        "douar": "Douar Tizi",
    },
    {
        "kit_id": "KIT_ALIM_02",
        "kit_name": "Kit Alimentaire Familial",
        "unit_cost_mad": 680.0,
        "current_depot_stock": 180,
        "forecasted_demand": 340.0,
        "douar": "Douar Anfgou",
    },
    {
        "kit_id": "KIT_ALIM_03",
        "kit_name": "Kit Alimentaire Hiver",
        "unit_cost_mad": 520.0,
        "current_depot_stock": 150,
        "forecasted_demand": 310.0,
        "douar": "Douar Imilchil",
    },
    {
        "kit_id": "KIT_COUV_04",
        "kit_name": "Kit Couvertures Thermiques",
        "unit_cost_mad": 300.0,
        "current_depot_stock": 260,
        "forecasted_demand": 390.0,
        "douar": "Douar Ait Hkim",
    },
    {
        "kit_id": "KIT_CHAUF_05",
        "kit_name": "Kit Chauffage & Bois",
        "unit_cost_mad": 250.0,
        "current_depot_stock": 190,
        "forecasted_demand": 240.0,
        "douar": "Douar Tizi",
    },
    {
        "kit_id": "KIT_DIVERS_06",
        "kit_name": "Kit Divers & Confort",
        "unit_cost_mad": 400.0,
        "current_depot_stock": 140,
        "forecasted_demand": 180.0,
        "douar": "Douar Anfgou",
    },
]


def load_territorial_supply_data(
    schema_path: str = "territorial_supply_schema.json",
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Charge les kits et douars depuis territorial_supply_schema.json si présent,
    sinon retourne les 6 kits (KIT_ALIM_01 à KIT_DIVERS_06) et 4 douars de secours.
    """
    candidate_paths = [
        Path(schema_path),
        Path(__file__).resolve().parents[3] / schema_path,  # Racine du dépôt
        Path(__file__).resolve().parents[2] / schema_path,  # Dossier app/
    ]

    found_path = next((p for p in candidate_paths if p.exists() and p.is_file()), None)

    if found_path is None:
        logger.info(
            f"[{schema_path}] non trouvé : utilisation des 6 kits et 4 douars de secours."
        )
        return [dict(k) for k in FALLBACK_KITS], [dict(d) for d in FALLBACK_DOUARS]

    try:
        with found_path.open("r", encoding="utf-8") as f:
            payload = json.load(f)

        kits = payload.get("kits") or payload.get("supply_kits") or [dict(k) for k in FALLBACK_KITS]
        douars = payload.get("douars") or payload.get("territories") or [dict(d) for d in FALLBACK_DOUARS]

        logger.info(
            f"Chargé {len(kits)} kits et {len(douars)} douars depuis {found_path}"
        )
        return kits, douars
    except Exception as exc:
        logger.warning(
            f"Erreur de lecture de {found_path} ({exc}) : repli sur les données de secours."
        )
        return [dict(k) for k in FALLBACK_KITS], [dict(d) for d in FALLBACK_DOUARS]


def fetch_data_node(state: CycleState) -> CycleState:
    """
    LangGraph node: Fetch inventory, sales, orders, and territorial supply data.
    """
    db: Session = SessionLocal()
    try:
        logger.info(f"[{state.cycle_id}] Fetching inventory and sales data...")

        # Fetch all inventory
        inventory = db.query(schemas.Inventory).all()
        state.inventory_data = {
            item.sku: {
                "sku": item.sku,
                "product_name": item.product_name,
                "quantity": item.quantity or 0,
                "threshold": item.threshold or 10,
                "reorder_cost": (
                    item.reorder_cost if item.reorder_cost is not None else 50.0
                ),
                "unit_price": item.unit_price if item.unit_price is not None else 0.0,
                "holding_cost_percent": (
                    item.holding_cost_percent
                    if item.holding_cost_percent is not None
                    else 0.15
                ),
                "lead_time_days": item.lead_time_days or 7,
                "safety_stock": item.safety_stock or 5,
            }
            for item in inventory
        }

        logger.info(f"[{state.cycle_id}] Fetched {len(state.inventory_data)} SKUs")

        # Fetch recent sales (last 7 days)
        seven_days_ago = datetime.utcnow() - timedelta(days=7)
        sales = (
            db.query(schemas.Sales)
            .filter(schemas.Sales.date >= seven_days_ago)
            .order_by(schemas.Sales.date.desc())
            .all()
        )

        state.sales_data = [serialize_model(s) for s in sales]

        state.sales_by_sku = {}
        total_revenue = 0.0
        price_map = {item.sku: (item.unit_price or 0.0) for item in inventory}

        for sale in sales:
            sku = sale.sku
            if sku not in state.sales_by_sku:
                state.sales_by_sku[sku] = []
            state.sales_by_sku[sku].append(serialize_model(sale))

            price = price_map.get(sku, 0.0)
            total_revenue += sale.sold_quantity * price

        state.recent_sales_revenue = total_revenue

        # Fetch recent orders
        orders = (
            db.query(schemas.Orders)
            .order_by(schemas.Orders.order_date.desc())
            .limit(500)
            .all()
        )
        state.orders_data = [serialize_model(o) for o in orders]

        state.pending_orders_by_sku = {}
        state.overdue_orders = []
        now = datetime.utcnow().replace(tzinfo=None)

        for order in orders:
            if order.status == "Pending":
                state.pending_orders_by_sku[order.sku] = (
                    state.pending_orders_by_sku.get(order.sku, 0) + order.quantity
                )

                sku_data = state.inventory_data.get(order.sku, {})
                lead_time = sku_data.get("lead_time_days", 7)
                order_date_naive = (
                    order.order_date.replace(tzinfo=None)
                    if order.order_date.tzinfo
                    else order.order_date
                )
                expected_delivery = order_date_naive + timedelta(days=lead_time)

                if expected_delivery < now:
                    days_overdue = (now - expected_delivery).days
                    state.overdue_orders.append(
                        {
                            "order_id": order.id,
                            "sku": order.sku,
                            "days_overdue": days_overdue,
                            "supplier": sku_data.get("supplier", "Unknown"),
                        }
                    )

        # Fetch recent alerts
        alerts = (
            db.query(schemas.Alerts)
            .order_by(schemas.Alerts.created_at.desc())
            .limit(200)
            .all()
        )
        state.alerts_data = [serialize_model(a) for a in alerts]

        # Alimentation des données territoriales et du budget selon le scénario
        kits, douars = load_territorial_supply_data()
        state.territorial_kits = kits
        state.douars_data = douars

        scenario_key = (getattr(state, "scenario_id", None) or "NORMAL").upper()
        budget_mad = SCENARIO_BUDGETS_MAD.get(scenario_key, 180000.0)
        state.budget_cap_mad = budget_mad
        state.budget = budget_mad

        return state

    except Exception as e:
        logger.error(f"[{state.cycle_id}] Error fetching data: {str(e)}")
        state.add_error("DATA_FETCH", str(e))
        return state
    finally:
        db.close()