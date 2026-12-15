import { useState, useEffect } from 'react';
import {
  Play,
  CheckCircle,
  AlertTriangle,
  Package,
  Clock,
  Activity,
  MessageSquare,
  ArrowRight,
  Snowflake,
  TrendingDown,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiService } from '../api';
import Card from '../components/ui/Card';

const TERRITORIAL_ENDPOINT = 'http://127.0.0.1:8000/agent/territorial-arbitrage';

const SKU_LABELS: Record<string, { name: string; priority: string; unitCost: number }> = {
  KIT_ALIM_01: {
    name: 'Panier Alimentaire Essentiel (Farine, Huile, Sucre, Thé)',
    priority: 'CRITIQUE',
    unitCost: 220,
  },
  KIT_CHAUFF_02: {
    name: 'Bouteilles Gaz Butane & Combustible Chauffage',
    priority: 'CRITIQUE',
    unitCost: 110,
  },
  KIT_SANTE_03: {
    name: 'Trousse Premiers Secours & Hygiène Familiale',
    priority: 'CRITIQUE',
    unitCost: 150,
  },
  KIT_COUV_04: {
    name: 'Lot Couvertures Thermiques Hiver',
    priority: 'HAUTE',
    unitCost: 130,
  },
  KIT_ALIM_BETAIL_05: {
    name: 'Sac Fourrage & Aliment Bétail (Orge)',
    priority: 'MOYENNE',
    unitCost: 180,
  },
  KIT_DIVERS_06: {
    name: 'Fournitures Non-Urgentes & Équipement Secondaire',
    priority: 'BASSE',
    unitCost: 95,
  },
};

const DOUARS_INFO = [
  { id: 'DOUAR_01', nom: "Douar Tizi N'Test", route: 'COUPE_NEIGE', foyers: 120 },
  { id: 'DOUAR_02', nom: 'Douar Ait Bouguemez', route: 'DIFFICILE', foyers: 180 },
  { id: 'DOUAR_03', nom: 'Douar Imilchil Centre', route: 'OUVERT', foyers: 250 },
  { id: 'DOUAR_04', nom: 'Douar Oulad Teima Rural', route: 'OUVERT', foyers: 310 },
];

const BACKUP_OUTPUTS: Record<string, any> = {
  NORMAL: {
    scenario_id: 'NORMAL',
    budget_cap_mad: 180000.0,
    iteration_count: 2,
    constraints_satisfied: true,
    solver_output: {
      total_procurement_cost_mad: 179900.0,
      remaining_budget_mad: 100.0,
      estimated_stockout_risk_pct: 45.1,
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
      'Itération 1 : Dépassement budgétaire de +144 850 MAD (besoin brut : 324 850 MAD vs enveloppe : 180 000 MAD).',
      'Arbitrage Agent : Réduction à 0 de Fournitures Non-Urgentes & Équipement Secondaire (KIT_DIVERS_06) et plafonnement de Sac Fourrage & Aliment Bétail (KIT_ALIM_BETAIL_05) pour sécuriser les paniers alimentaires, le gaz et la santé (CRITIQUE).',
      'Itération 2 : Contrainte budgétaire respectée (179 900 MAD <= 180 000 MAD). Validation transmise.',
    ],
  },
  CHOC_NEIGE: {
    scenario_id: 'CHOC_NEIGE',
    budget_cap_mad: 180000.0,
    iteration_count: 2,
    constraints_satisfied: true,
    solver_output: {
      total_procurement_cost_mad: 179890.0,
      remaining_budget_mad: 110.0,
      estimated_stockout_risk_pct: 59.3,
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
      'Itération 1 : Dépassement budgétaire de +305 285 MAD suite à la hausse de demande (+35%) (besoin brut : 485 285 MAD vs enveloppe : 180 000 MAD).',
      'Arbitrage Agent : Réduction à 0 de Sac Fourrage & Aliment Bétail (KIT_ALIM_BETAIL_05), Fournitures Non-Urgentes & Équipement Secondaire (KIT_DIVERS_06) pour sécuriser les paniers alimentaires, le gaz et la santé (CRITIQUE).',
      'Itération 2 : Contrainte budgétaire respectée (179 890 MAD <= 180 000 MAD). Validation transmise.',
    ],
  },
  BUDGET_SERRE: {
    scenario_id: 'BUDGET_SERRE',
    budget_cap_mad: 135000.0,
    iteration_count: 2,
    constraints_satisfied: true,
    solver_output: {
      total_procurement_cost_mad: 134890.0,
      remaining_budget_mad: 110.0,
      estimated_stockout_risk_pct: 60.9,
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
      'Itération 1 : Dépassement budgétaire de +258 420 MAD suite à la hausse de demande (+15%) (besoin brut : 393 420 MAD vs enveloppe : 135 000 MAD).',
      'Arbitrage Agent : Réduction à 0 de Sac Fourrage & Aliment Bétail (KIT_ALIM_BETAIL_05), Fournitures Non-Urgentes & Équipement Secondaire (KIT_DIVERS_06) et plafonnement de Lot Couvertures Thermiques Hiver (KIT_COUV_04) pour sécuriser les paniers alimentaires, le gaz et la santé (CRITIQUE).',
      'Itération 2 : Contrainte budgétaire respectée (134 890 MAD <= 135 000 MAD). Validation transmise.',
    ],
  },
};

const formatMAD = (amount: number) =>
  `${Number(amount || 0).toLocaleString('fr-FR')} MAD`;

const normalizePayload = (raw: any) => {
  const inner = raw?.data ?? raw?.result ?? raw ?? {};
  const solver = inner.solver_output ?? inner;
  const allocations = Array.isArray(solver.allocations) ? solver.allocations : [];

  return {
    scenario_id: inner.scenario_id ?? solver.scenario_id ?? 'NORMAL',
    budget_cap_mad: inner.budget_cap_mad ?? solver.budget_cap_mad ?? 180000,
    iteration_count: inner.iteration_count ?? 1,
    constraints_satisfied: inner.constraints_satisfied ?? true,
    solver_output: {
      total_procurement_cost_mad: solver.total_procurement_cost_mad ?? 0,
      remaining_budget_mad: solver.remaining_budget_mad ?? 0,
      estimated_stockout_risk_pct: solver.estimated_stockout_risk_pct ?? 0,
      allocations,
    },
    agent_negotiation_log: Array.isArray(inner.agent_negotiation_log)
      ? inner.agent_negotiation_log
      : [],
  };
};

export default function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [scenarioId, setScenarioId] = useState<'NORMAL' | 'CHOC_NEIGE' | 'BUDGET_SERRE'>('NORMAL');
  const [territorialData, setTerritorialData] = useState<any>(BACKUP_OUTPUTS.NORMAL);
  const [sourceLabel, setSourceLabel] = useState<string>('Backup Démo Prêt');
  const [errorBanner, setErrorBanner] = useState<string>('');

  const [stats, setStats] = useState({
    budgetRemaining: 100,
    totalCost: 179900,
    stockoutRisk: 45.1,
    kitsCount: 6,
  });
  const [pendingOrders, setPendingOrders] = useState<any[]>([]);
  const [agentStatus, setAgentStatus] = useState<string>('idle');
  const [recentJobs, setRecentJobs] = useState<any[]>([]);
  const [narrative, setNarrative] = useState<string>('');

  const applyTerritorialPayload = (rawPayload: any, fromLiveApi: boolean, errMsg = '') => {
    const payload = normalizePayload(rawPayload);
    setTerritorialData(payload);
    setErrorBanner(errMsg);
    setSourceLabel(
      fromLiveApi
        ? 'Backend Live (FastAPI + PuLP/HiGHS + LangGraph)'
        : 'Backup Hors-Ligne (demo_backup_outputs.json)'
    );

    const solver = payload.solver_output;
    const allocs = solver.allocations;

    setStats({
      budgetRemaining: solver.remaining_budget_mad,
      totalCost: solver.total_procurement_cost_mad,
      stockoutRisk: solver.estimated_stockout_risk_pct,
      kitsCount: allocs.length || 6,
    });

    const logs = payload.agent_negotiation_log;
    setNarrative(
      logs.length > 0
        ? logs[logs.length - 1]
        : 'Arbitrage territorial terminé sous contrainte budgétaire en MAD.'
    );
  };

  const triggerTerritorialScenario = async (targetScenario: 'NORMAL' | 'CHOC_NEIGE' | 'BUDGET_SERRE') => {
    setScenarioId(targetScenario);
    setAgentStatus('running');
    setErrorBanner('');

    try {
      const res = await fetch(TERRITORIAL_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario_id: targetScenario }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ''}`);
      }

      const liveJson = await res.json();
      applyTerritorialPayload(liveJson, true, '');
    } catch (err: any) {
      applyTerritorialPayload(
        BACKUP_OUTPUTS[targetScenario] || BACKUP_OUTPUTS.NORMAL,
        false,
        `Backend indisponible (${err?.message || 'erreur réseau'}) — affichage du backup démo.`
      );
    } finally {
      setAgentStatus('idle');
    }
  };

  const fetchAuxiliaryData = async () => {
    try {
      const ordersRes = await apiService.orders.list().catch(() => ({ data: [] }));
      const allOrders = Array.isArray(ordersRes?.data) ? ordersRes.data : [];
      setPendingOrders(allOrders.filter((o: any) => o.status === 'Needs Approval'));

      const jobsRes = await apiService.agent.jobs().catch(() => ({ data: [] }));
      let jobs: any[] = [];
      if (Array.isArray(jobsRes?.data)) {
        jobs = jobsRes.data;
      } else if (Array.isArray(jobsRes?.data?.recent_jobs)) {
        jobs = jobsRes.data.recent_jobs;
      } else if (Array.isArray(jobsRes?.data?.jobs)) {
        jobs = jobsRes.data.jobs;
      }
      setRecentJobs(jobs.slice(0, 5));
    } catch (error) {
      console.error('Failed to fetch auxiliary dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    applyTerritorialPayload(BACKUP_OUTPUTS.NORMAL, false);
    fetchAuxiliaryData();
  }, []);

  const handleApproveOrder = async (orderId: number) => {
    try {
      await apiService.orders.updateStatus(orderId, 'Approved');
      fetchAuxiliaryData();
    } catch (error) {
      console.error('Failed to approve order:', error);
    }
  };

  const handleRejectOrder = async (orderId: number) => {
    try {
      await apiService.orders.updateStatus(orderId, 'Rejected');
      fetchAuxiliaryData();
    } catch (error) {
      console.error('Failed to reject order:', error);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-slate-400 font-medium">Chargement du Centre Territorial...</p>
        </div>
      </div>
    );
  }

  const allocations = territorialData?.solver_output?.allocations || [];
  const negotiationLogs = territorialData?.agent_negotiation_log || [];

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* SECTION NARRATIVE & SCÉNARIOS TERRITORIAUX */}
      <div className="bg-ink-800 border border-ink-700 rounded-none p-8 text-white shadow-panel relative overflow-hidden">
        <div className="relative z-10">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-accent/15 rounded-none">
                <MessageSquare className="w-6 h-6 text-accent" />
              </div>
              <div>
                <h1 className="font-heading text-2xl md:text-3xl font-bold uppercase tracking-tight">
                  Allocation Territoriale Multi-Douars (Maroc)
                </h1>
                <p className="text-xs text-slate-400">
                  Cellule Provinciale de Coordination / INDH • Source :{' '}
                  <span className="text-accent font-semibold">{sourceLabel}</span>
                </p>
              </div>
            </div>
          </div>

          {errorBanner && (
            <div className="mb-4 px-3.5 py-2 text-xs bg-amber-500/15 border border-amber-500/40 text-amber-200">
              {errorBanner}
            </div>
          )}

          <p className="text-base md:text-lg leading-relaxed font-medium opacity-95 max-w-4xl">
            &ldquo;{narrative}&rdquo;
          </p>

          {/* 3 Boutons de Scénarios */}
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              onClick={() => triggerTerritorialScenario('NORMAL')}
              disabled={agentStatus === 'running'}
              className={`px-4 py-2.5 rounded-none font-bold flex items-center gap-2 transition-all border ${
                scenarioId === 'NORMAL'
                  ? 'bg-accent text-ink-900 border-accent'
                  : 'bg-ink-900 text-slate-200 border-ink-700 hover:border-accent/60'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              Situation Normale (180 000 MAD)
            </button>

            <button
              onClick={() => triggerTerritorialScenario('CHOC_NEIGE')}
              disabled={agentStatus === 'running'}
              className={`px-4 py-2.5 rounded-none font-bold flex items-center gap-2 transition-all border ${
                scenarioId === 'CHOC_NEIGE'
                  ? 'bg-accent text-ink-900 border-accent'
                  : 'bg-ink-900 text-slate-200 border-ink-700 hover:border-accent/60'
              }`}
            >
              <Snowflake className="w-4 h-4" />
              Alerte Neige (+35% Demande)
            </button>

            <button
              onClick={() => triggerTerritorialScenario('BUDGET_SERRE')}
              disabled={agentStatus === 'running'}
              className={`px-4 py-2.5 rounded-none font-bold flex items-center gap-2 transition-all border ${
                scenarioId === 'BUDGET_SERRE'
                  ? 'bg-accent text-ink-900 border-accent'
                  : 'bg-ink-900 text-slate-200 border-ink-700 hover:border-accent/60'
              }`}
            >
              <TrendingDown className="w-4 h-4" />
              Budget Serré (-25% Enveloppe)
            </button>

            <button
              onClick={() => triggerTerritorialScenario(scenarioId)}
              disabled={agentStatus === 'running'}
              className="px-4 py-2.5 rounded-none font-bold flex items-center gap-2 bg-ink-900 text-accent border border-accent/40 hover:bg-ink-700 transition-all"
            >
              <Play className="w-4 h-4 fill-current" />
              {agentStatus === 'running' ? 'Arbitrage...' : 'Relancer Scénario'}
            </button>
          </div>
        </div>

        <div className="absolute top-0 right-0 -mt-10 -mr-10 w-64 h-64 bg-ink-800/10 rounded-full blur-3xl"></div>
        <div className="absolute bottom-0 left-0 -mb-10 -ml-10 w-64 h-64 bg-accent/20 rounded-full blur-3xl"></div>
      </div>

      {/* KPI GRID EN MAD */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Link to="/settings" className="block transform transition-transform hover:-translate-y-1">
          <KPI
            icon={<span className="text-xs font-extrabold text-emerald-400">MAD</span>}
            label="Coût Total Alloué"
            value={formatMAD(stats.totalCost)}
            color="bg-emerald-500/10"
            action={`Plafond : ${formatMAD(territorialData?.budget_cap_mad)}`}
          />
        </Link>
        <KPI
          icon={<Clock className="w-6 h-6 text-orange-400" />}
          label="Reliquat Budget"
          value={formatMAD(stats.budgetRemaining)}
          color="bg-orange-500/10"
          highlight={stats.budgetRemaining < 500}
        />
        <KPI
          icon={<AlertTriangle className="w-6 h-6 text-red-400" />}
          label="Risque de Rupture"
          value={`${stats.stockoutRisk} %`}
          color="bg-red-500/10"
        />
        <KPI
          icon={<Package className="w-6 h-6 text-slate-300" />}
          label="Kits Territoriaux"
          value={stats.kitsCount}
          color="bg-ink-700"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* COLONNE PRINCIPALE (2/3) : ALLOCATIONS PAR KIT + JOURNAL D'ARBITRAGE */}
        <div className="lg:col-span-2 space-y-6">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <CheckCircle className="w-5 h-5 text-accent" />
            Allocations par Kit &amp; Décisions de l&apos;Agent ({territorialData?.iteration_count ?? 1} itération(s))
          </h2>

          {negotiationLogs.length > 0 && (
            <div className="bg-ink-800 rounded-none border border-ink-700 p-4 space-y-2">
              {negotiationLogs.map((entry: string, idx: number) => (
                <div
                  key={idx}
                  className="text-sm text-slate-200 bg-ink-900 border border-ink-700 px-4 py-2.5"
                >
                  {entry}
                </div>
              ))}
            </div>
          )}

          <div className="bg-ink-800 rounded-none shadow-sm border border-ink-700 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-ink-900 border-b border-ink-700">
                  <tr>
                    <th className="px-6 py-4 text-sm font-semibold text-slate-400">Kit</th>
                    <th className="px-6 py-4 text-sm font-semibold text-slate-400">Priorité</th>
                    <th className="px-6 py-4 text-sm font-semibold text-slate-400">Quantité</th>
                    <th className="px-6 py-4 text-sm font-semibold text-slate-400">Coût</th>
                    <th className="px-6 py-4 text-sm font-semibold text-slate-400 text-right">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-700">
                  {allocations.map((alloc: any, i: number) => {
                    const code = alloc.sku_id ?? alloc.kit_id ?? `KIT_${i + 1}`;
                    const meta = SKU_LABELS[code] || {
                      name: alloc.kit_name ?? alloc.label ?? code,
                      priority: alloc.priority ?? '-',
                      unitCost: alloc.unit_cost_mad ?? 0,
                    };
                    const qty = alloc.recommended_order_qty ?? alloc.order_quantity ?? 0;
                    const lineCost =
                      alloc.line_cost_mad ?? Number(qty) * Number(alloc.unit_cost_mad ?? meta.unitCost ?? 0);

                    const badgeStyle =
                      alloc.status === 'PROTEGE'
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : alloc.status === 'REDUIT_PAR_AGENT'
                        ? 'bg-red-500/15 text-red-400 border-red-500/30'
                        : 'bg-ink-900 text-slate-300 border-ink-700';

                    return (
                      <tr key={code} className="hover:bg-ink-900/60 transition-colors">
                        <td className="px-6 py-4">
                          <div className="font-bold text-white">{meta.name}</div>
                          <div className="text-xs text-slate-500 font-mono">{code}</div>
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-300">{meta.priority}</td>
                        <td className="px-6 py-4 font-bold text-white">{qty}</td>
                        <td className="px-6 py-4 text-slate-300 font-mono">{formatMAD(lineCost)}</td>
                        <td className="px-6 py-4 text-right">
                          <span className={`text-xs px-2.5 py-1 border font-semibold ${badgeStyle}`}>
                            {alloc.status ?? 'STANDARD'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {pendingOrders.length > 0 && (
            <div className="bg-ink-800 rounded-none border border-ink-700 p-4 space-y-3">
              <h3 className="text-sm font-bold text-white uppercase">Commandes en attente de validation</h3>
              {pendingOrders.map((order: any) => (
                <div key={order.id} className="flex items-center justify-between bg-ink-900 p-3 border border-ink-700">
                  <div>
                    <div className="font-bold text-white">{order.product_name}</div>
                    <div className="text-xs text-slate-400">{order.quantity} unités</div>
                  </div>
                  <div className="space-x-2">
                    <button
                      onClick={() => handleApproveOrder(order.id)}
                      className="px-3 py-1 bg-emerald-500/15 text-emerald-400 text-xs font-bold border border-emerald-500/30"
                    >
                      Valider
                    </button>
                    <button
                      onClick={() => handleRejectOrder(order.id)}
                      className="px-3 py-1 bg-ink-800 text-slate-400 text-xs border border-ink-700"
                    >
                      Refuser
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* COLONNE LATÉRALE (1/3) : DOUARS CIBLÉS & ACTIVITÉ */}
        <div className="space-y-6">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Activity className="w-5 h-5 text-accent" />
            Douars Ciblés
          </h2>

          <div className="bg-ink-800 rounded-none shadow-sm border border-ink-700 p-4 space-y-3">
            {DOUARS_INFO.map((d) => (
              <div key={d.id} className="p-3 bg-ink-900 border border-ink-700">
                <div className="font-semibold text-sm text-white">{d.nom}</div>
                <div className="flex justify-between text-xs text-slate-400 mt-1">
                  <span>{d.foyers} foyers</span>
                  <span className="text-accent font-mono">{d.route}</span>
                </div>
              </div>
            ))}
          </div>

          {recentJobs.length > 0 && (
            <div className="bg-ink-800 rounded-none border border-ink-700 p-4 space-y-3">
              <h3 className="text-sm font-bold text-white">Exécutions Récentes</h3>
              {recentJobs.map((job: any, idx: number) => (
                <div key={idx} className="text-xs text-slate-400 border-b last:border-0 border-ink-700 pb-2">
                  <span className="text-white font-semibold">{job.status}</span> •{' '}
                  <span className="font-mono">{job.id?.substring(0, 8)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KPI({ icon, label, value, color, highlight = false, action }: any) {
  return (
    <Card
      className={`border-l-4 ${
        highlight ? 'border-l-orange-500 ring-2 ring-orange-500/20' : 'border-l-transparent'
      } transition-all hover:shadow-md h-full`}
    >
      <div className="flex items-start justify-between h-full">
        <div className="flex flex-col justify-between h-full">
          <div>
            <p className="text-sm font-medium text-slate-400">{label}</p>
            <h3 className="text-2xl font-bold text-white mt-1">{value}</h3>
          </div>
          {action && (
            <div className="mt-2 text-xs font-bold text-accent flex items-center gap-1">
              {action} <ArrowRight className="w-3 h-3" />
            </div>
          )}
        </div>
        <div className={`p-3 rounded-none ${color}`}>{icon}</div>
      </div>
    </Card>
  );
}