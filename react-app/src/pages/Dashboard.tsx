import { useState, useEffect, useRef } from 'react';
import {
  Play,
  Snowflake,
  TrendingDown,
  ShieldCheck,
  MapPin,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  Bot,
  GitBranch,
  Layers,
} from 'lucide-react';

const TERRITORIAL_ENDPOINT = 'http://127.0.0.1:8000/agent/territorial-arbitrage';

const SKU_CONFIG = [
  {
    sku_id: 'KIT_ALIM_01',
    name: 'Panier Alimentaire Essentiel',
    detail: 'Farine, Huile, Sucre, Thé',
    priority: 'CRITIQUE' as const,
    stock: 140,
    baseDemand: 650,
    unitCost: 220,
    color: '#A3E635',
  },
  {
    sku_id: 'KIT_CHAUFF_02',
    name: 'Bouteilles Gaz Butane & Chauffage',
    detail: 'Combustible hiver haute altitude',
    priority: 'CRITIQUE' as const,
    stock: 90,
    baseDemand: 500,
    unitCost: 110,
    color: '#4ADE80',
  },
  {
    sku_id: 'KIT_SANTE_03',
    name: 'Trousse Premiers Secours & Hygiène',
    detail: 'Soins urgents & hygiène familiale',
    priority: 'CRITIQUE' as const,
    stock: 110,
    baseDemand: 400,
    unitCost: 150,
    color: '#2DD4BF',
  },
  {
    sku_id: 'KIT_COUV_04',
    name: 'Lot Couvertures Thermiques Hiver',
    detail: 'Isolation thermique foyers',
    priority: 'HAUTE' as const,
    stock: 200,
    baseDemand: 450,
    unitCost: 130,
    color: '#FACC15',
  },
  {
    sku_id: 'KIT_ALIM_BETAIL_05',
    name: 'Sac Fourrage & Aliment Bétail',
    detail: 'Orge & compléments pastoraux',
    priority: 'MOYENNE' as const,
    stock: 160,
    baseDemand: 600,
    unitCost: 180,
    color: '#94A3B8',
  },
  {
    sku_id: 'KIT_DIVERS_06',
    name: 'Fournitures Non-Urgentes',
    detail: 'Équipement secondaire différable',
    priority: 'BASSE' as const,
    stock: 220,
    baseDemand: 350,
    unitCost: 95,
    color: '#52525B',
  },
];

const DOUARS_INFO = [
  {
    id: 'DOUAR_01',
    nom: "Douar Tizi N'Test",
    altitude: '2 100m • Haut Atlas',
    baseRoute: 'COUPE_NEIGE',
    foyers: 120,
  },
  {
    id: 'DOUAR_02',
    nom: 'Douar Ait Bouguemez',
    altitude: '1 850m • Vallée Heureuse',
    baseRoute: 'DIFFICILE',
    foyers: 180,
  },
  {
    id: 'DOUAR_03',
    nom: 'Douar Imilchil Centre',
    altitude: '2 120m • Plateau',
    baseRoute: 'OUVERT',
    foyers: 250,
  },
  {
    id: 'DOUAR_04',
    nom: 'Douar Oulad Teima Rural',
    altitude: 'Piémont • Accès Direct',
    baseRoute: 'OUVERT',
    foyers: 310,
  },
];

const TRAJECTORY_SERIES: Record<'NORMAL' | 'CHOC_NEIGE' | 'BUDGET_SERRE' | 'CUSTOM', number[]> = {
  NORMAL: [26, 54, 82, 112, 138, 162, 179.84],
  CHOC_NEIGE: [42, 84, 124, 152, 168, 176, 179.96],
  BUDGET_SERRE: [24, 48, 74, 98, 116, 128, 134.88],
  CUSTOM: [30, 62, 95, 120, 140, 155, 168],
};

const BACKUP_OUTPUTS: Record<string, any> = {
  NORMAL: {
    scenario_id: 'NORMAL',
    budget_cap_mad: 180000,
    iteration_count: 2,
    constraints_satisfied: true,
    solver_output: {
      total_procurement_cost_mad: 179840,
      remaining_budget_mad: 160,
      estimated_stockout_risk_pct: 26.88,
      allocations: [
        { sku_id: 'KIT_ALIM_01', recommended_order_qty: 415, line_cost_mad: 91300, status: 'PROTEGE' },
        { sku_id: 'KIT_CHAUFF_02', recommended_order_qty: 410, line_cost_mad: 45100, status: 'PROTEGE' },
        { sku_id: 'KIT_SANTE_03', recommended_order_qty: 290, line_cost_mad: 43500, status: 'PROTEGE' },
        { sku_id: 'KIT_COUV_04', recommended_order_qty: 0, line_cost_mad: 0, status: 'STANDARD' },
        { sku_id: 'KIT_ALIM_BETAIL_05', recommended_order_qty: 0, line_cost_mad: 0, status: 'REDUIT_PAR_AGENT' },
        { sku_id: 'KIT_DIVERS_06', recommended_order_qty: 0, line_cost_mad: 0, status: 'REDUIT_PAR_AGENT' },
      ],
    },
    agent_negotiation_log: [
      'Perception : Demande hivernale standard (1.0x) évaluée sur 4 douars (860 foyers).',
      'Arbitrage Agent : Protection des kits CRITIQUE (Alimentation, Gaz, Santé) et gel des postes secondaires.',
      'Validation : Contrainte budgétaire (180 000 MAD) et capacité entrepôt (3 500 u.) satisfaites.',
    ],
  },
  CHOC_NEIGE: {
    scenario_id: 'CHOC_NEIGE',
    budget_cap_mad: 180000,
    iteration_count: 2,
    constraints_satisfied: true,
    solver_output: {
      total_procurement_cost_mad: 179960,
      remaining_budget_mad: 40,
      estimated_stockout_risk_pct: 41.49,
      allocations: [
        { sku_id: 'KIT_ALIM_01', recommended_order_qty: 232, line_cost_mad: 51040, status: 'PROTEGE' },
        { sku_id: 'KIT_CHAUFF_02', recommended_order_qty: 585, line_cost_mad: 64350, status: 'PROTEGE' },
        { sku_id: 'KIT_SANTE_03', recommended_order_qty: 430, line_cost_mad: 64500, status: 'PROTEGE' },
        { sku_id: 'KIT_COUV_04', recommended_order_qty: 0, line_cost_mad: 0, status: 'STANDARD' },
        { sku_id: 'KIT_ALIM_BETAIL_05', recommended_order_qty: 0, line_cost_mad: 0, status: 'REDUIT_PAR_AGENT' },
        { sku_id: 'KIT_DIVERS_06', recommended_order_qty: 0, line_cost_mad: 0, status: 'REDUIT_PAR_AGENT' },
      ],
    },
    agent_negotiation_log: [
      "Perception : Alerte neige (+35% demande) — Douar Tizi N'Test signalé COUPE_NEIGE.",
      'Arbitrage Agent : Hausse prioritaire du Gaz Butane (585 u.) et Santé (430 u.) ; coupe à 0 du fourrage et divers.',
      'Validation : 179 960 MAD engagés sous plafond 180 000 MAD (reliquat 40 MAD).',
    ],
  },
  BUDGET_SERRE: {
    scenario_id: 'BUDGET_SERRE',
    budget_cap_mad: 135000,
    iteration_count: 2,
    constraints_satisfied: true,
    solver_output: {
      total_procurement_cost_mad: 134880,
      remaining_budget_mad: 120,
      estimated_stockout_risk_pct: 42.46,
      allocations: [
        { sku_id: 'KIT_ALIM_01', recommended_order_qty: 132, line_cost_mad: 29040, status: 'PROTEGE' },
        { sku_id: 'KIT_CHAUFF_02', recommended_order_qty: 485, line_cost_mad: 53350, status: 'PROTEGE' },
        { sku_id: 'KIT_SANTE_03', recommended_order_qty: 350, line_cost_mad: 52500, status: 'PROTEGE' },
        { sku_id: 'KIT_COUV_04', recommended_order_qty: 0, line_cost_mad: 0, status: 'REDUIT_PAR_AGENT' },
        { sku_id: 'KIT_ALIM_BETAIL_05', recommended_order_qty: 0, line_cost_mad: 0, status: 'REDUIT_PAR_AGENT' },
        { sku_id: 'KIT_DIVERS_06', recommended_order_qty: 0, line_cost_mad: 0, status: 'REDUIT_PAR_AGENT' },
      ],
    },
    agent_negotiation_log: [
      'Perception : Enveloppe réduite à 135 000 MAD (-25%) avec demande ajustée (+15%).',
      'Arbitrage Agent : Concentration exclusive sur les 3 kits vitaux pour éviter une rupture sanitaire/thermique.',
      'Validation : 134 880 MAD alloués (reliquat 120 MAD). Risque résiduel affiché à 42,46%.',
    ],
  },
};

function RollingNumber({
  value,
  decimals = 0,
  suffix = '',
  duration = 650,
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  duration?: number;
}) {
  const [shown, setShown] = useState<number>(value);
  const prevRef = useRef<number>(value);

  useEffect(() => {
    const start = prevRef.current;
    const end = Number(value) || 0;
    if (start === end) {
      setShown(end);
      return;
    }

    let raf = 0;
    const t0 = performance.now();

    const tick = (now: number) => {
      const p = Math.min((now - t0) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(start + (end - start) * eased);
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        prevRef.current = end;
        setShown(end);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  const text = shown.toLocaleString('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return (
    <span className="tabular-nums">
      {text}
      {suffix ? ` ${suffix}` : ''}
    </span>
  );
}

/**
 * Courbe lumineuse façon référence[cite: 8] adaptée aux k MAD engagés
 */
function GlowTrajectoryChart({ points, maxVal = 200 }: { points: number[]; maxVal?: number }) {
  const w = 520;
  const h = 150;
  const px = 14;
  const py = 18;

  const coords = points.map((val, idx) => {
    const x = px + (idx / Math.max(points.length - 1, 1)) * (w - px * 2);
    const ratio = Math.min(1, Math.max(0, val / maxVal));
    const y = h - py - ratio * (h - py * 2);
    return { x, y, val };
  });

  const lineD = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaD = `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${h - py} L ${coords[0].x.toFixed(1)} ${h - py} Z`;
  const lastPt = coords[coords.length - 1];

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-40 overflow-visible">
        <defs>
          <linearGradient id="indigoGlowArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.0" />
          </linearGradient>
          <linearGradient id="limeBlueStroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="100%" stopColor="#A3E635" />
          </linearGradient>
        </defs>

        <path d={areaD} fill="url(#indigoGlowArea)" className="transition-all duration-700" />
        <path
          d={lineD}
          fill="none"
          stroke="url(#limeBlueStroke)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="transition-all duration-700"
        />

        {lastPt && (
          <g className="transition-all duration-700">
            <circle cx={lastPt.x} cy={lastPt.y} r="7" fill="#A3E635" fillOpacity="0.25" />
            <circle
              cx={lastPt.x}
              cy={lastPt.y}
              r="4"
              fill="#A3E635"
              stroke="#0D0F0E"
              strokeWidth="2"
            />
          </g>
        )}
      </svg>

      <div className="flex justify-between text-[11px] font-mono text-zinc-500 mt-1 px-1">
        <span>J+1</span>
        <span>J+3</span>
        <span>J+6</span>
        <span>J+9</span>
        <span>J+12</span>
        <span>J+14</span>
      </div>
    </div>
  );
}

function computeCustomAgentSimulation(
  budgetMad: number,
  demandSurgePct: number,
  snowCutActive: boolean
) {
  const mult = 1 + demandSurgePct / 100 + (snowCutActive ? 0.1 : 0);
  const priorityOrder = ['CRITIQUE', 'HAUTE', 'MOYENNE', 'BASSE'];

  const items = SKU_CONFIG.map((sku) => {
    const adjDemand = Math.round(sku.baseDemand * mult);
    const netNeed = Math.max(0, adjDemand - sku.stock);
    return { ...sku, adjDemand, netNeed, qty: 0, lineCost: 0, status: 'REDUIT_PAR_AGENT' };
  });

  const rawCost = items.reduce((sum, it) => sum + it.netNeed * it.unitCost, 0);
  let remainingBudget = budgetMad;
  let remainingDepotSpace = Math.max(
    0,
    3500 - items.reduce((sum, it) => sum + it.stock, 0)
  );

  for (const prio of priorityOrder) {
    for (const it of items) {
      if (it.priority !== prio) continue;
      if (it.unitCost <= 0 || remainingBudget <= 0 || remainingDepotSpace <= 0) continue;

      const affordable = Math.floor(remainingBudget / it.unitCost);
      const qty = Math.max(0, Math.min(it.netNeed, affordable, remainingDepotSpace));
      it.qty = qty;
      it.lineCost = qty * it.unitCost;
      remainingBudget -= it.lineCost;
      remainingDepotSpace -= qty;
      it.status = qty > 0 ? 'PROTEGE' : 'REDUIT_PAR_AGENT';
    }
  }

  const totalCost = items.reduce((sum, it) => sum + it.lineCost, 0);
  const totalAdjDemand = items.reduce((sum, it) => sum + it.adjDemand, 0);
  const totalCovered = items.reduce((sum, it) => sum + it.stock + it.qty, 0);
  const unmet = Math.max(0, totalAdjDemand - totalCovered);
  const riskPct =
    totalAdjDemand > 0 ? Math.round((unmet / totalAdjDemand) * 10000) / 100 : 0;

  const cutNames = items
    .filter((it) => it.qty === 0 && it.netNeed > 0)
    .map((it) => it.name);

  return {
    scenario_id: 'SIMULATION_PERSO',
    budget_cap_mad: budgetMad,
    iteration_count: 2,
    constraints_satisfied: totalCost <= budgetMad,
    solver_output: {
      total_procurement_cost_mad: totalCost,
      remaining_budget_mad: Math.max(0, budgetMad - totalCost),
      estimated_stockout_risk_pct: riskPct,
      allocations: items.map((it) => ({
        sku_id: it.sku_id,
        recommended_order_qty: it.qty,
        line_cost_mad: it.lineCost,
        status: it.status,
      })),
    },
    agent_negotiation_log: [
      `Perception : Besoin brut estimé à ${rawCost.toLocaleString('fr-FR')} MAD (choc +${
        demandSurgePct + (snowCutActive ? 10 : 0)
      }%${snowCutActive ? ", route Tizi N'Test coupée" : ''}) face à ${budgetMad.toLocaleString(
        'fr-FR'
      )} MAD.`,
      `Arbitrage Agent : ${
        cutNames.length > 0
          ? `Arbitrage en faveur des kits vitaux ; postes différés/réduits : ${cutNames.join(', ')}.`
          : 'Budget suffisant pour couvrir l’ensemble des besoins nets prioritaires.'
      }`,
      `Validation Solveur : ${totalCost.toLocaleString(
        'fr-FR'
      )} MAD engagés (reliquat ${(budgetMad - totalCost).toLocaleString(
        'fr-FR'
      )} MAD) • Risque résiduel : ${riskPct}%.`,
    ],
  };
}

export default function Dashboard() {
  const [preset, setPreset] = useState<'NORMAL' | 'CHOC_NEIGE' | 'BUDGET_SERRE' | 'CUSTOM'>('NORMAL');
  const [customBudget, setCustomBudget] = useState<number>(180000);
  const [customSurge, setCustomSurge] = useState<number>(0);
  const [snowCut, setSnowCut] = useState<boolean>(false);

  const [data, setData] = useState<any>(BACKUP_OUTPUTS.NORMAL);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isLive, setIsLive] = useState<boolean>(false);
  const [activeAgentStep, setActiveAgentStep] = useState<number>(2);
  const [pulseTick, setPulseTick] = useState<number>(0);

  const playAgentTrace = () => {
    setActiveAgentStep(0);
    setTimeout(() => setActiveAgentStep(1), 240);
    setTimeout(() => setActiveAgentStep(2), 480);
  };

  const selectPreset = async (target: 'NORMAL' | 'CHOC_NEIGE' | 'BUDGET_SERRE') => {
    setPreset(target);
    setIsRunning(true);
    playAgentTrace();

    if (target === 'NORMAL') {
      setCustomBudget(180000);
      setCustomSurge(0);
      setSnowCut(false);
    } else if (target === 'CHOC_NEIGE') {
      setCustomBudget(180000);
      setCustomSurge(35);
      setSnowCut(true);
    } else if (target === 'BUDGET_SERRE') {
      setCustomBudget(135000);
      setCustomSurge(15);
      setSnowCut(false);
    }

    try {
      const res = await fetch(TERRITORIAL_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario_id: target }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setData(json);
      setIsLive(true);
    } catch {
      setData(BACKUP_OUTPUTS[target]);
      setIsLive(false);
    } finally {
      setIsRunning(false);
      setPulseTick((t) => t + 1);
    }
  };

  const runCustomSimulation = () => {
    setPreset('CUSTOM');
    playAgentTrace();
    const sim = computeCustomAgentSimulation(customBudget, customSurge, snowCut);
    setData(sim);
    setIsLive(false);
    setPulseTick((t) => t + 1);
  };

  useEffect(() => {
    selectPreset('NORMAL');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const solver = data?.solver_output || {};
  const budgetCap = Number(data?.budget_cap_mad ?? customBudget) || 180000;
  const totalCost = Number(solver.total_procurement_cost_mad) || 0;
  const remainingBudget = Number(solver.remaining_budget_mad) || 0;
  const stockoutRisk = Number(solver.estimated_stockout_risk_pct) || 0;
  const usedPct = Math.min(100, Math.round((totalCost / budgetCap) * 1000) / 10);

  const demandMult =
    preset === 'NORMAL'
      ? 1.0
      : preset === 'CHOC_NEIGE'
      ? 1.35
      : preset === 'BUDGET_SERRE'
      ? 1.15
      : 1 + customSurge / 100 + (snowCut ? 0.1 : 0);

  const allocMap = new Map<string, any>();
  for (const a of solver.allocations || []) {
    allocMap.set(a.sku_id ?? a.kit_id, a);
  }

  const kitRows = SKU_CONFIG.map((cfg) => {
    const raw = allocMap.get(cfg.sku_id) || {};
    const qty = Number(raw.recommended_order_qty ?? raw.order_quantity ?? 0);
    const lineCost = Number(raw.line_cost_mad ?? qty * cfg.unitCost);
    const adjDemand = Math.round(cfg.baseDemand * demandMult);
    const netNeed = Math.max(0, adjDemand - cfg.stock);
    return { ...cfg, qty, lineCost, adjDemand, netNeed };
  });

  const logs: string[] = data?.agent_negotiation_log || [];
  const baseSeries = TRAJECTORY_SERIES[preset] || TRAJECTORY_SERIES.NORMAL;
  const seriesPoints =
    preset === 'CUSTOM'
      ? baseSeries.map((v, idx, arr) =>
          idx === arr.length - 1 ? Number((totalCost / 1000).toFixed(2)) : v
        )
      : baseSeries;

  return (
    <div className="min-h-screen bg-[#0D0F0E] text-zinc-100 p-4 md:p-7 selection:bg-lime-400 selection:text-black">
      <div className="max-w-[1440px] mx-auto space-y-5">
        {/* EN-TÊTE SOLUTION */}
        <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-[#141716] border border-white/[0.07] rounded-2xl px-5 py-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-lime-400 text-black flex items-center justify-center shadow-md shadow-lime-400/20">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-zinc-400">Maroc • Cellule Provinciale / INDH</span>
                <span className="text-zinc-600">•</span>
                <span className="text-lime-400 font-semibold">Agent d&apos;Arbitrage Territorial</span>
              </div>
              <h1 className="text-lg md:text-xl font-bold text-white">
                Allocation Multi-Douars Sous Contrainte Budgétaire (MAD)
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isRunning ? 'bg-lime-400 animate-ping' : isLive ? 'bg-lime-400' : 'bg-amber-400'
              }`}
            />
            <span className="text-zinc-300 font-medium">
              {preset === 'CUSTOM'
                ? 'Simulation Interactive Agent'
                : isLive
                ? 'Backend FastAPI + Solveur Connecté'
                : 'Backup Démo Synchronisé'}
            </span>
          </div>
        </header>

        {/* GRILLE PRINCIPALE : ZONE PRINCIPALE (8/12) + COLONNE DROITE INSPIRÉE RÉFÉRENCE[cite: 8] (4/12) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-8 space-y-5">
            {/* SÉLECTEUR DES 3 SCÉNARIOS + CURSEURS DYNAMIQUES */}
            <section className="bg-[#141716] border border-white/[0.07] rounded-2xl p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  onClick={() => selectPreset('NORMAL')}
                  className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                    preset === 'NORMAL'
                      ? 'bg-lime-400 text-black border-lime-300 shadow-lg shadow-lime-400/15'
                      : 'bg-[#191D1B] text-zinc-200 border-white/[0.06] hover:border-lime-400/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      Situation Normale
                    </span>
                    <span className="font-mono">180k MAD</span>
                  </div>
                  <p className={`text-xs mt-1 ${preset === 'NORMAL' ? 'text-black/80' : 'text-zinc-400'}`}>
                    Demande 1.0x • Plafond 180 000 MAD
                  </p>
                </button>

                <button
                  onClick={() => selectPreset('CHOC_NEIGE')}
                  className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                    preset === 'CHOC_NEIGE'
                      ? 'bg-lime-400 text-black border-lime-300 shadow-lg shadow-lime-400/15'
                      : 'bg-[#191D1B] text-zinc-200 border-white/[0.06] hover:border-lime-400/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <Snowflake className="w-4 h-4" />
                      Alerte Neige
                    </span>
                    <span className="font-mono">+35%</span>
                  </div>
                  <p className={`text-xs mt-1 ${preset === 'CHOC_NEIGE' ? 'text-black/80' : 'text-zinc-400'}`}>
                    Routes coupées • Hausse urgence hiver
                  </p>
                </button>

                <button
                  onClick={() => selectPreset('BUDGET_SERRE')}
                  className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                    preset === 'BUDGET_SERRE'
                      ? 'bg-lime-400 text-black border-lime-300 shadow-lg shadow-lime-400/15'
                      : 'bg-[#191D1B] text-zinc-200 border-white/[0.06] hover:border-lime-400/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <TrendingDown className="w-4 h-4" />
                      Budget Serré
                    </span>
                    <span className="font-mono">-25%</span>
                  </div>
                  <p className={`text-xs mt-1 ${preset === 'BUDGET_SERRE' ? 'text-black/80' : 'text-zinc-400'}`}>
                    Plafond 135 000 MAD • Demande +15%
                  </p>
                </button>
              </div>

              <div className="pt-3 border-t border-white/[0.06] grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                <div className="lg:col-span-4">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-zinc-300 font-semibold inline-flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-lime-400" />
                      Budget Alloué (MAD)
                    </span>
                    <span className="font-mono text-lime-400 font-bold">
                      {customBudget.toLocaleString('fr-FR')} MAD
                    </span>
                  </div>
                  <input
                    type="range"
                    min={90000}
                    max={260000}
                    step={5000}
                    value={customBudget}
                    onChange={(e) => setCustomBudget(Number(e.target.value))}
                    className="w-full accent-lime-400 cursor-pointer"
                  />
                </div>

                <div className="lg:col-span-4">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-zinc-300 font-semibold">Choc de Demande (%)</span>
                    <span className="font-mono text-lime-400 font-bold">+{customSurge}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    step={5}
                    value={customSurge}
                    onChange={(e) => setCustomSurge(Number(e.target.value))}
                    className="w-full accent-lime-400 cursor-pointer"
                  />
                </div>

                <div className="lg:col-span-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSnowCut((v) => !v)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                      snowCut
                        ? 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                        : 'bg-[#0D0F0E] text-zinc-400 border-white/10'
                    }`}
                  >
                    {snowCut ? "Route Tizi N'Test : COUPÉE" : "Route Tizi N'Test : NORMALE"}
                  </button>

                  <button
                    type="button"
                    onClick={runCustomSimulation}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-white/10 hover:bg-lime-400 hover:text-black text-white border border-white/15 transition inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Simuler
                  </button>
                </div>
              </div>
            </section>

            {/* BLOC COURBE LUMINEUSE (INSPIRÉ DU GRAPHIQUE PRINCIPAL[cite: 8]) */}
            <section className="bg-[#141716] border border-white/[0.07] rounded-2xl p-5">
              <div className="flex flex-wrap items-start justify-between gap-4 mb-2">
                <div>
                  <div className="text-xs text-zinc-400">Engagement Budgétaire Optimisé</div>
                  <div className="flex items-baseline gap-3 mt-1">
                    <span className="text-2xl md:text-3xl font-extrabold text-white">
                      <RollingNumber value={totalCost} suffix="MAD" />
                    </span>
                    <span className="text-xs font-mono text-lime-400 font-semibold">
                      {usedPct}% du plafond ({budgetCap.toLocaleString('fr-FR')} MAD)
                    </span>
                  </div>
                </div>
                <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-[#0D0F0E] border border-white/10 text-zinc-300">
                  Horizon 14j • k MAD
                </span>
              </div>
              <GlowTrajectoryChart points={seriesPoints} maxVal={200} />
            </section>

            {/* 4 COMPTEURS ANIMÉS */}
            <section key={pulseTick} className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#141716] border border-white/[0.07] rounded-2xl p-4">
                <div className="text-xs text-zinc-400">Coût Total Alloué</div>
                <div className="text-2xl font-extrabold text-lime-400 mt-1">
                  <RollingNumber value={totalCost} suffix="MAD" />
                </div>
                <div className="w-full h-1.5 bg-white/10 rounded-full mt-2.5 overflow-hidden">
                  <div
                    className="h-full bg-lime-400 transition-all duration-700"
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">{usedPct}% du plafond</div>
              </div>

              <div className="bg-[#141716] border border-white/[0.07] rounded-2xl p-4">
                <div className="text-xs text-zinc-400">Enveloppe Autorisée</div>
                <div className="text-2xl font-extrabold text-white mt-1">
                  <RollingNumber value={budgetCap} suffix="MAD" />
                </div>
                <div className="text-[11px] text-zinc-400 mt-3">
                  Reliquat : <span className="text-white font-mono">{remainingBudget} MAD</span>
                </div>
              </div>

              <div className="bg-[#141716] border border-white/[0.07] rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Risque de Rupture</span>
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                </div>
                <div className="text-2xl font-extrabold text-amber-300 mt-1">
                  <RollingNumber value={stockoutRisk} decimals={2} suffix="%" />
                </div>
                <div className="text-[11px] text-zinc-400 mt-3">
                  Part de demande non couverte
                </div>
              </div>

              <div className="bg-[#141716] border border-white/[0.07] rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Boucle Agent</span>
                  <GitBranch className="w-3.5 h-3.5 text-lime-400" />
                </div>
                <div className="text-2xl font-extrabold text-white mt-1">
                  <RollingNumber value={data?.iteration_count ?? 2} suffix="tours" />
                </div>
                <div className="text-[11px] text-lime-400 mt-3">
                  {data?.constraints_satisfied ? 'Contraintes validées' : 'Dépassement détecté'}
                </div>
              </div>
            </section>

            {/* BOUCLE D'ARBITRAGE VISIBLE */}
            <section className="bg-[#141716] border border-white/[0.07] rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-3.5">
                <Sparkles className="w-4 h-4 text-lime-400" />
                <h2 className="text-sm font-bold text-white">
                  Cycle de Décision de l&apos;Agent (Ce qui s&apos;est passé à ce clic)
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {logs.map((msg, idx) => {
                  const isCurrent = idx === activeAgentStep;
                  return (
                    <div
                      key={idx}
                      className={`rounded-xl p-3.5 border transition-all duration-300 ${
                        isCurrent
                          ? 'bg-[#1A1F1C] border-lime-400/50 shadow-md shadow-lime-400/10'
                          : 'bg-[#0D0F0E] border-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono mb-1.5">
                        <span className="text-lime-400 font-bold">PHASE 0{idx + 1}</span>
                        <CheckCircle2 className="w-3.5 h-3.5 text-lime-400" />
                      </div>
                      <p className="text-xs text-zinc-200 leading-relaxed">{msg}</p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* BESOIN NET VS QUANTITÉ ALLOUÉE PAR KIT */}
            <section className="bg-[#141716] border border-white/[0.07] rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-lime-400" />
                  <h2 className="text-sm font-bold text-white">
                    Besoin Net Estimé vs. Décision de l&apos;Agent par Kit
                  </h2>
                </div>
                <div className="flex items-center gap-4 text-[11px] text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-white/20" />
                    Besoin net
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-lime-400" />
                    Alloué
                  </span>
                </div>
              </div>

              <div className="space-y-3.5">
                {kitRows.map((row) => {
                  const maxRef = Math.max(...kitRows.map((r) => r.netNeed), 1);
                  const needPct = Math.min(100, Math.round((row.netNeed / maxRef) * 100));
                  const allocPct = Math.min(100, Math.round((row.qty / maxRef) * 100));
                  const isProtected = row.qty > 0;

                  return (
                    <div
                      key={row.sku_id}
                      className="rounded-xl bg-[#0D0F0E] border border-white/[0.06] p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white">{row.name}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                row.priority === 'CRITIQUE'
                                  ? 'bg-lime-400/15 text-lime-300 border border-lime-400/30'
                                  : 'bg-white/5 text-zinc-400 border border-white/10'
                              }`}
                            >
                              {row.priority}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {row.detail} • {row.unitCost} MAD/u
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-xs font-bold text-white">
                            <RollingNumber value={row.qty} suffix="u." />{' '}
                            <span className="text-zinc-500 font-normal">
                              / {row.netNeed} u. besoin
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-lime-400">
                            <RollingNumber value={row.lineCost} suffix="MAD" />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="w-full h-1.5 rounded-full bg-white/5 overflow-hidden">
                          <div
                            className="h-full bg-white/25 transition-all duration-700"
                            style={{ width: `${needPct}%` }}
                          />
                        </div>
                        <div className="w-full h-2 rounded-full bg-white/5 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-700 ${
                              isProtected ? 'bg-lime-400' : 'bg-zinc-700'
                            }`}
                            style={{ width: `${allocPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* COLONNE DROITE (4/12) : SYNTHÈSE BUDGET + DOUARS + NOTE DÉMO (INSPIRÉ DE LA COLONNE DROITE[cite: 8]) */}
          <aside className="xl:col-span-4 space-y-5">
            <div className="bg-[#141716] border border-white/[0.07] rounded-2xl p-5 space-y-4">
              <div>
                <div className="text-xs text-zinc-400">Reliquat Disponible</div>
                <div className="text-2xl font-extrabold text-lime-400 mt-1">
                  <RollingNumber value={remainingBudget} suffix="MAD" />
                </div>
              </div>

              <div className="rounded-xl bg-[#0D0F0E] border border-white/[0.06] p-3.5 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-zinc-400">Plafond actif</span>
                  <span className="font-mono font-bold text-white">
                    {budgetCap.toLocaleString('fr-FR')} MAD
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Capacité dépôt</span>
                  <span className="font-mono font-bold text-white">3 500 u.</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Statut contraintes</span>
                  <span className="font-mono font-bold text-lime-400">
                    {data?.constraints_satisfied ? 'CONFORME' : 'ALERTE'}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-gradient-to-br from-blue-600/30 via-indigo-600/20 to-lime-500/15 border border-white/10 p-4 space-y-1.5">

                <div className="text-xs font-bold uppercase tracking-wider text-lime-400">
                  Guide d&apos;Utilisation
                </div>
                <ol className="space-y-2 text-xs text-zinc-300 leading-relaxed list-decimal list-inside">
                  <li>
                    <span className="text-white font-semibold">Sélectionnez un scénario</span> (Normal, Alerte Neige, Budget Serré) ou réglez les paramètres personnalisés.
                  </li>
                  <li>
                    <span className="text-white font-semibold">Cliquez sur Simuler</span> pour exécuter l&apos;arbitrage sous contrainte budgétaire et logistique.
                  </li>
                  <li>
                    <span className="text-white font-semibold">Analysez les résultats</span> via la courbe d&apos;engagement, l&apos;état des douars et l&apos;allocation par kit.
                  </li>
                </ol>
              </div>
            </div>

            <div className="bg-[#141716] border border-white/[0.07] rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-lime-400" />
                <h2 className="text-sm font-bold text-white">Périmètre Territorial (860 Foyers)</h2>
              </div>

              <div className="space-y-2.5">
                {DOUARS_INFO.map((d) => {
                  const status =
                    d.id === 'DOUAR_01' && snowCut ? 'COUPE_NEIGE' : d.baseRoute;
                  const isCut = status === 'COUPE_NEIGE';
                  const isHard = status === 'DIFFICILE';

                  return (
                    <div
                      key={d.id}
                      className="rounded-xl bg-[#0D0F0E] border border-white/[0.06] p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-xs font-bold text-white">{d.nom}</div>
                        <div className="text-[11px] text-zinc-400">
                          {d.altitude} • <span className="text-zinc-200">{d.foyers} foyers</span>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-1 rounded ${
                          isCut
                            ? 'bg-red-500/15 text-red-300 border border-red-500/30'
                            : isHard
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            : 'bg-lime-400/15 text-lime-300 border border-lime-400/30'
                        }`}
                      >
                        {status}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}