import json
from pathlib import Path
from app.agents.territorial_arbitrage import run_territorial_arbitrage


def test_all_territorial_scenarios():
    schema_path = Path("data/territorial_supply_schema.json")
    schema_data = json.loads(schema_path.read_text(encoding="utf-8"))

    backups = {}
    for scenario_id in ["NORMAL", "CHOC_NEIGE", "BUDGET_SERRE"]:
        res = run_territorial_arbitrage(schema_data, scenario_id=scenario_id)

        assert res["constraints_satisfied"] is True, f"Échec contrainte sur {scenario_id}"
        assert res["solver_output"]["remaining_budget_mad"] >= 0
        assert len(res["agent_negotiation_log"]) >= 2

        alloc_map = {a["sku_id"]: a for a in res["solver_output"]["allocations"]}
        assert alloc_map["KIT_DIVERS_06"]["status"] == "REDUIT_PAR_AGENT"
        assert alloc_map["KIT_DIVERS_06"]["recommended_order_qty"] == 0
        assert alloc_map["KIT_ALIM_01"]["status"] == "PROTEGE"

        backups[scenario_id] = res
        print(f"\n=== SCÉNARIO : {scenario_id} (Itérations : {res['iteration_count']}) ===")
        for line in res["agent_negotiation_log"]:
            print(" -", line)

    backup_path = Path("data/demo_backup_outputs.json")
    backup_path.write_text(
        json.dumps(backups, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"\nSauvegarde générée avec succès : {backup_path}")


if __name__ == "__main__":
    test_all_territorial_scenarios()