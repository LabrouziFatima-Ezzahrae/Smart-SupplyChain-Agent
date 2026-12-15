export interface AllocationItem {
  sku_id: string;
  recommended_order_qty: number;
  line_cost_mad: number;
  status: string;
}

export interface TerritorialAgentResponse {
  scenario_id: string;
  budget_cap_mad: number;
  iteration_count: number;
  constraints_satisfied: boolean;
  solver_output: {
    total_procurement_cost_mad: number;
    remaining_budget_mad: number;
    estimated_stockout_risk_pct: number;
    allocations: AllocationItem[];
  };
  agent_negotiation_log: string[];
}

export const SCENARIOS = [
  {
    scenario_id: "NORMAL",
    label: "Situation Normale (Hiver Standard)",
    badge: "Enveloppe 180 000 MAD",
  },
  {
    scenario_id: "CHOC_NEIGE",
    label: "Alerte Neige & Coupure Routes (+35% Demande)",
    badge: "Urgence Hiver",
  },
  {
    scenario_id: "BUDGET_SERRE",
    label: "Restriction Budgétaire (-25% Enveloppe)",
    badge: "Plafond 135 000 MAD",
  },
];

export const ZONES_DOUARS = [
  {
    zone_id: "DOUAR_01",
    name: "Douar Tizi N'Test (Haute Altitude)",
    isolation_risk: "ELEVE",
    road_status: "COUPE_NEIGE",
    households: 120,
  },
  {
    zone_id: "DOUAR_02",
    name: "Douar Ait Bouguemez",
    isolation_risk: "ELEVE",
    road_status: "DIFFICILE",
    households: 180,
  },
  {
    zone_id: "DOUAR_03",
    name: "Douar Imilchil Centre",
    isolation_risk: "MOYEN",
    road_status: "OUVERT",
    households: 250,
  },
  {
    zone_id: "DOUAR_04",
    name: "Douar Oulad Teima Rural",
    isolation_risk: "FAIBLE",
    road_status: "OUVERT",
    households: 310,
  },
];

export const SKU_META: Record<string, { label: string; priority: string }> = {
  KIT_ALIM_01: {
    label: "Panier Alimentaire Essentiel (Farine, Huile, Sucre, Thé)",
    priority: "CRITIQUE",
  },
  KIT_CHAUFF_02: {
    label: "Bouteilles Gaz Butane & Combustible Chauffage",
    priority: "CRITIQUE",
  },
  KIT_SANTE_03: {
    label: "Trousse Premiers Secours & Hygiène Familiale",
    priority: "CRITIQUE",
  },
  KIT_COUV_04: {
    label: "Lot Couvertures Thermiques Hiver",
    priority: "HAUTE",
  },
  KIT_ALIM_BETAIL_05: {
    label: "Sac Fourrage & Aliment Bétail (Orge)",
    priority: "MOYENNE",
  },
  KIT_DIVERS_06: {
    label: "Fournitures Non-Urgentes & Équipement Secondaire",
    priority: "BASSE",
  },
};

export const DEMO_BACKUP_OUTPUTS: Record<string, TerritorialAgentResponse> = {
  NORMAL: {
    scenario_id: "NORMAL",
    budget_cap_mad: 180000.0,
    iteration_count: 2,
    constraints_satisfied: true,
    solver_output: {
      total_procurement_cost_mad: 179900.0,
      remaining_budget_mad: 100.0,
      estimated_stockout_risk_pct: 45.1,
      allocations: [
        { sku_id: "KIT_ALIM_01", recommended_order_qty: 415, line_cost_mad: 91300, status: "PROTEGE" },
        { sku_id: "KIT_CHAUFF_02", recommended_order_qty: 410, line_cost_mad: 45100, status: "PROTEGE" },
        { sku_id: "KIT_SANTE_03", recommended_order_qty: 290, line_cost_mad: 43500, status: "PROTEGE" },
        { sku_id: "KIT_COUV_04", recommended_order_qty: 0, line_cost_mad: 0, status: "STANDARD" },
        { sku_id: "KIT_ALIM_BETAIL_05", recommended_order_qty: 0, line_cost_mad: 0, status: "REDUIT_PAR_AGENT" },
        { sku_id: "KIT_DIVERS_06", recommended_order_qty: 0, line_cost_mad: 0, status: "REDUIT_PAR_AGENT" },
      ],
    },
    agent_negotiation_log: [
      "Itération 1 : Dépassement budgétaire de +144 850 MAD (besoin brut : 324 850 MAD vs enveloppe : 180 000 MAD).",
      "Arbitrage Agent : Réduction à 0 de Fournitures Non-Urgentes & Équipement Secondaire (KIT_DIVERS_06) et plafonnement de Sac Fourrage & Aliment Bétail (KIT_ALIM_BETAIL_05) pour sécuriser les paniers alimentaires, le gaz et la santé (CRITIQUE).",
      "Itération 2 : Contrainte budgétaire respectée (179 900 MAD <= 180 000 MAD). Validation transmise.",
    ],
  },
  CHOC_NEIGE: {
    scenario_id: "CHOC_NEIGE",
    budget_cap_mad: 180000.0,
    iteration_count: 2,
    constraints_satisfied: true,
    solver_output: {
      total_procurement_cost_mad: 179890.0,
      remaining_budget_mad: 110.0,
      estimated_stockout_risk_pct: 59.3,
      allocations: [
        { sku_id: "KIT_ALIM_01", recommended_order_qty: 232, line_cost_mad: 51040, status: "PROTEGE" },
        { sku_id: "KIT_CHAUFF_02", recommended_order_qty: 585, line_cost_mad: 64350, status: "PROTEGE" },
        { sku_id: "KIT_SANTE_03", recommended_order_qty: 430, line_cost_mad: 64500, status: "PROTEGE" },
        { sku_id: "KIT_COUV_04", recommended_order_qty: 0, line_cost_mad: 0, status: "STANDARD" },
        { sku_id: "KIT_ALIM_BETAIL_05", recommended_order_qty: 0, line_cost_mad: 0, status: "REDUIT_PAR_AGENT" },
        { sku_id: "KIT_DIVERS_06", recommended_order_qty: 0, line_cost_mad: 0, status: "REDUIT_PAR_AGENT" },
      ],
    },
    agent_negotiation_log: [
      "Itération 1 : Dépassement budgétaire de +305 285 MAD suite à la hausse de demande (+35%) (besoin brut : 485 285 MAD vs enveloppe : 180 000 MAD).",
      "Arbitrage Agent : Réduction à 0 de Sac Fourrage & Aliment Bétail (KIT_ALIM_BETAIL_05), Fournitures Non-Urgentes & Équipement Secondaire (KIT_DIVERS_06) pour sécuriser les paniers alimentaires, le gaz et la santé (CRITIQUE).",
      "Itération 2 : Contrainte budgétaire respectée (179 890 MAD <= 180 000 MAD). Validation transmise.",
    ],
  },
  BUDGET_SERRE: {
    scenario_id: "BUDGET_SERRE",
    budget_cap_mad: 135000.0,
    iteration_count: 2,
    constraints_satisfied: true,
    solver_output: {
      total_procurement_cost_mad: 134890.0,
      remaining_budget_mad: 110.0,
      estimated_stockout_risk_pct: 60.9,
      allocations: [
        { sku_id: "KIT_ALIM_01", recommended_order_qty: 132, line_cost_mad: 29040, status: "PROTEGE" },
        { sku_id: "KIT_CHAUFF_02", recommended_order_qty: 485, line_cost_mad: 53350, status: "PROTEGE" },
        { sku_id: "KIT_SANTE_03", recommended_order_qty: 350, line_cost_mad: 52500, status: "PROTEGE" },
        { sku_id: "KIT_COUV_04", recommended_order_qty: 0, line_cost_mad: 0, status: "REDUIT_PAR_AGENT" },
        { sku_id: "KIT_ALIM_BETAIL_05", recommended_order_qty: 0, line_cost_mad: 0, status: "REDUIT_PAR_AGENT" },
        { sku_id: "KIT_DIVERS_06", recommended_order_qty: 0, line_cost_mad: 0, status: "REDUIT_PAR_AGENT" },
      ],
    },
    agent_negotiation_log: [
      "Itération 1 : Dépassement budgétaire de +258 420 MAD suite à la hausse de demande (+15%) (besoin brut : 393 420 MAD vs enveloppe : 135 000 MAD).",
      "Arbitrage Agent : Réduction à 0 de Sac Fourrage & Aliment Bétail (KIT_ALIM_BETAIL_05), Fournitures Non-Urgentes & Équipement Secondaire (KIT_DIVERS_06) et plafonnement de Lot Couvertures Thermiques Hiver (KIT_COUV_04) pour sécuriser les paniers alimentaires, le gaz et la santé (CRITIQUE).",
      "Itération 2 : Contrainte budgétaire respectée (134 890 MAD <= 135 000 MAD). Validation transmise.",
    ],
  },
};