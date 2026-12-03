import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  DollarSign,
  Users,
  Eye,
  MousePointerClick,
  Activity,
  RefreshCw,
  Search,
  AlertTriangle,
  CheckCircle2,
  History,
  Image as ImageIcon,
  Layers,
  MapPin,
  Settings
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import ContosoKpiCard from './ContosoKpiCard.jsx';
import ThemeBadge from './ThemeBadge.jsx';
import useViewportScale from '../utils/useViewportScale.js';
import {
  formatCurrency,
  formatCompactCurrency,
  formatInt,
  formatPct
} from '../utils/formatters.js';

const MONTH_NAMES_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const GENDER_LABEL = {
  female: 'Mujeres',
  male: 'Hombres',
  unknown: 'No especificado'
};

const PLATFORM_LABEL = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  audience_network: 'Audience Net.',
  messenger: 'Messenger'
};

function formatShortTime(iso) {
  if (!iso) return 'Sin registro';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export default function MetaAdsView({ activeYear = 2026, onGoToSettings }) {
  const vp = useViewportScale();
  const [metaData, setMetaData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [monthlyMetricMode, setMonthlyMetricMode] = useState('leads'); // 'leads' | 'cpl'
  const [activeTab, setActiveTab] = useState('campaigns'); // 'campaigns' | 'creatives' | 'activities'

  const fetchMeta = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const url = forceRefresh ? '/api/meta-analytics?refresh=1' : '/api/meta-analytics';
      const res = await fetch(url);
      const json = await res.json();
      if (!json.ok) {
        setError(json.error || 'No se pudo consultar Meta Analytics.');
      } else {
        setMetaData(json);
      }
    } catch (err) {
      setError(err.message || 'Error de red consultando /api/meta-analytics');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchMeta(false);
  }, [fetchMeta, activeYear]);

  const filteredCampaigns = useMemo(() => {
    const list = metaData?.campaignInsights || [];
    const q = search.trim().toLowerCase();
    return list
      .filter(c => {
        if (channelFilter !== 'ALL' && c.canalMeta !== channelFilter) return false;
        if (statusFilter !== 'ALL' && c.effectiveStatus !== statusFilter) return false;
        if (q) {
          const hay = `${c.campaignName || ''} ${c.codigoBase || ''} ${c.programa || ''} ${c.tematica || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.spend || 0) - (a.spend || 0));
  }, [metaData, search, channelFilter, statusFilter]);

  const kpis = useMemo(() => {
    const list = filteredCampaigns;
    const totalSpend = list.reduce((s, c) => s + (c.spend || 0), 0);
    const totalLeads = list.reduce((s, c) => s + (c.leads || 0), 0);
    const totalReach = list.reduce((s, c) => s + (c.reach || 0), 0);
    const totalImpressions = list.reduce((s, c) => s + (c.impressions || 0), 0);
    const totalClicks = list.reduce((s, c) => s + (c.clicks || 0), 0);
    const cpl = totalLeads > 0 ? totalSpend / totalLeads : 0;
    const ctr = totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0;
    const weightedFreq = totalReach > 0 ? totalImpressions / totalReach : 0;
    const activeCount = list.filter(c => c.effectiveStatus === 'ACTIVE').length;
    const fatigueCount = list.filter(c => (c.frequency || 0) > 3.0).length;

    return {
      totalSpend,
      totalLeads,
      totalReach,
      totalImpressions,
      totalClicks,
      cpl,
      ctr,
      weightedFreq,
      activeCount,
      fatigueCount
    };
  }, [filteredCampaigns]);

  const monthlySeries = useMemo(() => {
    const buckets = MONTH_NAMES_SHORT.map((label, idx) => ({
      mesNum: idx + 1,
      mes: label,
      spend: 0,
      leads: 0,
      impressions: 0,
      clicks: 0,
      cpl: 0
    }));
    const validIds = new Set(filteredCampaigns.map(c => c.campaignId));
    const applyFilter = Boolean(search.trim() || channelFilter !== 'ALL' || statusFilter !== 'ALL');

    for (const row of metaData?.monthlyInsights || []) {
      if (applyFilter && !validIds.has(row.campaignId)) continue;
      if (!row.monthNum || row.monthNum < 1 || row.monthNum > 12) continue;
      const b = buckets[row.monthNum - 1];
      b.spend += row.spend || 0;
      b.leads += row.leads || 0;
      b.impressions += row.impressions || 0;
      b.clicks += row.clicks || 0;
    }

    return buckets.map(b => ({
      ...b,
      spend: Math.round(b.spend * 100) / 100,
      cpl: b.leads > 0 ? Math.round((b.spend / b.leads) * 100) / 100 : 0
    }));
  }, [metaData, filteredCampaigns, search, channelFilter, statusFilter]);

  const platformSummary = useMemo(() => {
    const byPlat = new Map();
    for (const r of metaData?.platformBreakdown || []) {
      const pKey = PLATFORM_LABEL[r.platform] || r.platform || 'Otro';
      if (!byPlat.has(pKey)) {
        byPlat.set(pKey, { platform: pKey, spend: 0, leads: 0, clicks: 0, impressions: 0 });
      }
      const acc = byPlat.get(pKey);
      acc.spend += r.spend || 0;
      acc.leads += r.leads || 0;
      acc.clicks += r.clicks || 0;
      acc.impressions += r.impressions || 0;
    }
    const list = Array.from(byPlat.values()).sort((a, b) => b.spend - a.spend);
    const maxSpend = Math.max(1, ...list.map(x => x.spend));
    return list.map(x => ({
      ...x,
      cpl: x.leads > 0 ? x.spend / x.leads : 0,
      pctWidth: Math.round((x.spend / maxSpend) * 100)
    }));
  }, [metaData]);

  const ageChartData = useMemo(() => {
    const byAge = new Map();
    for (const r of metaData?.demographicBreakdown || []) {
      const age = r.age || 'N/A';
      if (!byAge.has(age)) byAge.set(age, { age, Mujeres: 0, Hombres: 0, Otros: 0, totalLeads: 0, spend: 0 });
      const acc = byAge.get(age);
      const label = GENDER_LABEL[r.gender] || 'Otros';
      if (label === 'Mujeres') acc.Mujeres += r.leads || 0;
      else if (label === 'Hombres') acc.Hombres += r.leads || 0;
      else acc.Otros += r.leads || 0;
      acc.totalLeads += r.leads || 0;
      acc.spend += r.spend || 0;
    }
    return Array.from(byAge.values()).sort((a, b) => a.age.localeCompare(b.age));
  }, [metaData]);

  const topRegions = useMemo(() => {
    return (metaData?.regionBreakdown || []).slice(0, 6);
  }, [metaData]);

  if (loading && !metaData) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-200">
        <RefreshCw className="w-7 h-7 animate-spin text-[#38BDF8]" />
        <p className="text-sm font-medium">Cargando analítica de Meta Ads Graph API v21.0...</p>
      </div>
    );
  }

  if (!metaData?.hasData) {
    return (
      <div className="h-full flex items-center justify-center p-6">
        <div className="dashboard-card max-w-lg p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#38BDF8]/15 border border-[#38BDF8]/30 flex items-center justify-center mx-auto">
            <Activity className="w-6 h-6 text-[#38BDF8]" />
          </div>
          <h2 className="text-base font-bold text-white">Sin caché de Meta Ads API para {activeYear}</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            {error || 'Aún no se ha sincronizado la cuenta de Meta Ads para este año o falta configurar el token cifrado.'}
          </p>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => fetchMeta(true)}
              disabled={refreshing}
              className="px-4 py-2 rounded-lg btn-glow-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Sincronizar Meta API Ahora</span>
            </button>
            {onGoToSettings && (
              <button
                type="button"
                onClick={onGoToSettings}
                className="px-4 py-2 rounded-lg bg-[#252D4A] hover:bg-[#2E3754] border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>Ir a Configuración</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-2.5 min-h-0">
      {/* Barra superior de filtros Meta + Acción Sync */}
      <div className="shrink-0 dashboard-card px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative min-w-[14rem] max-w-[20rem] flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar campaña, código o programa..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0F1733]/90 border border-[#364792]/80 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          <select
            value={channelFilter}
            onChange={e => setChannelFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-[#0F1733]/90 border border-[#364792]/80 text-xs text-white focus:outline-none cursor-pointer"
          >
            <option value="ALL">Todos los canales</option>
            <option value="Formulario Meta Ads">Formulario Meta Ads</option>
            <option value="WhatsApp Meta Ads">WhatsApp Meta Ads</option>
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-[#0F1733]/90 border border-[#364792]/80 text-xs text-white focus:outline-none cursor-pointer"
          >
            <option value="ALL">Todos los estados</option>
            <option value="ACTIVE">Activas</option>
            <option value="PAUSED">Pausadas</option>
          </select>

          <span className="text-[0.68rem] text-slate-400 hidden xl:inline">
            Cuenta <span className="font-mono-num text-sky-300">{metaData.accountId}</span> · Sync{' '}
            {formatShortTime(metaData.fetchedAt)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => fetchMeta(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-glow-primary text-xs font-semibold cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Consultando API...' : 'Actualizar Meta API'}</span>
        </button>
      </div>

      {/* 5 Tarjetas KPI */}
      <div className="shrink-0 grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <ContosoKpiCard
          title="Inversión Meta (API)"
          value={formatCompactCurrency(kpis.totalSpend)}
          subLabel={`${filteredCampaigns.length} campañas · ${kpis.activeCount} activas`}
          subColor="#38BDF8"
          icon={DollarSign}
          sparkColor="#38BDF8"
          sparkValues={monthlySeries.map(m => m.spend)}
          accentBorderColor="#38BDF8"
        />
        <ContosoKpiCard
          title="Leads Meta"
          value={formatInt(kpis.totalLeads)}
          subLabel={`CPL: ${formatCurrency(kpis.cpl, 2)}`}
          subColor="#4ADE80"
          icon={Users}
          sparkColor="#4ADE80"
          sparkValues={monthlySeries.map(m => m.leads)}
          accentBorderColor="#22C55E"
        />
        <ContosoKpiCard
          title="Alcance Único"
          value={formatInt(kpis.totalReach)}
          subLabel={`${formatInt(kpis.totalImpressions)} impresiones`}
          subColor="#93C5FD"
          icon={Eye}
          sparkColor="#60A5FA"
          accentBorderColor="#3B82F6"
        />
        <ContosoKpiCard
          title="CTR Promedio"
          value={formatPct(kpis.ctr, 2)}
          subLabel={`${formatInt(kpis.totalClicks)} clics`}
          subColor="#A78BFA"
          icon={MousePointerClick}
          sparkColor="#A78BFA"
          accentBorderColor="#8B5CF6"
        />
        <ContosoKpiCard
          title="Frecuencia Media"
          value={`${kpis.weightedFreq.toFixed(2)}x`}
          subLabel={
            kpis.fatigueCount > 0
              ? `${kpis.fatigueCount} camp. con fatiga (>3x)`
              : 'Salud óptima (≤ 3.0x)'
          }
          subColor={kpis.weightedFreq > 3 || kpis.fatigueCount > 0 ? '#FBBF24' : '#4ADE80'}
          icon={Activity}
          sparkColor={kpis.weightedFreq > 3 ? '#F59E0B' : '#10B981'}
          accentBorderColor={kpis.weightedFreq > 3 ? '#F59E0B' : '#10B981'}
        />
      </div>

      {/* Zona Central: Gráfico Mensual + Plataformas + Demografía/Regiones */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 shrink-0 lg:h-[34%] min-h-[13.5rem]">
        {/* Evolución Mensual Meta */}
        <div className="lg:col-span-5 dashboard-card p-3 flex flex-col min-h-0">
          <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
            <div>
              <h3 className="text-xs font-bold text-white">Evolución Mensual Meta ({activeYear})</h3>
              <p className="text-[0.65rem] text-slate-400">Inversión (barras) vs. {monthlyMetricMode === 'leads' ? 'Leads' : 'CPL'}</p>
            </div>
            <div className="inline-flex rounded-md bg-[#0F1733] p-0.5 border border-white/10">
              <button
                type="button"
                onClick={() => setMonthlyMetricMode('leads')}
                className={`px-2 py-0.5 rounded text-[0.65rem] font-semibold cursor-pointer ${
                  monthlyMetricMode === 'leads' ? 'btn-glow-primary text-white' : 'text-slate-300'
                }`}
              >
                Leads
              </button>
              <button
                type="button"
                onClick={() => setMonthlyMetricMode('cpl')}
                className={`px-2 py-0.5 rounded text-[0.65rem] font-semibold cursor-pointer ${
                  monthlyMetricMode === 'cpl' ? 'btn-glow-primary text-white' : 'text-slate-300'
                }`}
              >
                CPL
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthlySeries} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="mes" tick={{ fill: '#CBD5E1', fontSize: vp.tickFont }} axisLine={false} tickLine={false} />
                <YAxis
                  yAxisId="left"
                  width={vp.yAxisWidth}
                  tick={{ fill: '#94A3B8', fontSize: vp.smallFont }}
                  tickFormatter={v => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  width={vp.yAxisRightWidth}
                  tick={{ fill: '#38BDF8', fontSize: vp.smallFont }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: '1px solid rgba(56,189,248,0.35)',
                    borderRadius: '8px',
                    fontSize: '0.75rem'
                  }}
                  formatter={(val, name) => [
                    name === 'spend' ? formatCurrency(val, 2) : name === 'cpl' ? formatCurrency(val, 2) : formatInt(val),
                    name === 'spend' ? 'Inversión' : name === 'cpl' ? 'CPL' : 'Leads'
                  ]}
                />
                <Bar yAxisId="left" dataKey="spend" name="spend" fill="#3B82F6" radius={[4, 4, 0, 0]} maxBarSize={26} />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey={monthlyMetricMode === 'leads' ? 'leads' : 'cpl'}
                  name={monthlyMetricMode === 'leads' ? 'leads' : 'cpl'}
                  stroke="#22D3EE"
                  strokeWidth={2.2}
                  dot={{ r: 3, fill: '#22D3EE' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Demografía Edad & Género */}
        <div className="lg:col-span-4 dashboard-card p-3 flex flex-col min-h-0">
          <div className="flex items-center justify-between mb-1.5 shrink-0">
            <div>
              <h3 className="text-xs font-bold text-white">Leads por Edad y Género</h3>
              <p className="text-[0.65rem] text-slate-400">Distribución demográfica de conversiones</p>
            </div>
          </div>
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ageChartData} margin={{ top: 6, right: 6, left: 2, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="age" tick={{ fill: '#CBD5E1', fontSize: vp.smallFont }} axisLine={false} tickLine={false} />
                <YAxis
                  width={vp.yAxisWidth}
                  tick={{ fill: '#94A3B8', fontSize: vp.smallFont }}
                  tickFormatter={v => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v)}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: '1px solid rgba(56,189,248,0.35)',
                    borderRadius: '8px',
                    fontSize: '0.75rem'
                  }}
                />
                <Legend wrapperStyle={{ fontSize: vp.legendFont }} />
                <Bar dataKey="Mujeres" stackId="a" fill="#F472B6" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Hombres" stackId="a" fill="#38BDF8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Plataformas & Top Regiones */}
        <div className="lg:col-span-3 dashboard-card p-3 flex flex-col min-h-0 overflow-y-auto">
          <h3 className="text-xs font-bold text-white mb-2 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Plataformas & Regiones</span>
          </h3>

          <div className="space-y-1.5 mb-3">
            {platformSummary.map(p => (
              <div key={p.platform} className="space-y-0.5">
                <div className="flex items-center justify-between text-[0.68rem]">
                  <span className="font-semibold text-slate-200">{p.platform}</span>
                  <span className="font-mono-num text-slate-300">
                    {formatCompactCurrency(p.spend)} · <span className="text-emerald-300">{formatInt(p.leads)}L</span>
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 to-indigo-400"
                    style={{ width: `${p.pctWidth}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-white/10 pt-2">
            <div className="text-[0.68rem] font-bold text-slate-300 mb-1.5 flex items-center gap-1">
              <MapPin className="w-3 h-3 text-amber-400" />
              <span>Top Regiones por Inversión</span>
            </div>
            <div className="space-y-1">
              {topRegions.map(r => (
                <div key={r.region} className="flex items-center justify-between text-[0.66rem]">
                  <span className="text-slate-200 truncate max-w-[9rem]" title={r.region}>{r.region}</span>
                  <span className="font-mono-num text-sky-300">
                    {formatCompactCurrency(r.spend)} · {formatInt(r.leads)}L
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Panel Inferior con Tabs: Campañas / Creativos / Auditoría */}
      <div className="flex-1 dashboard-card p-3 flex flex-col min-h-[14rem] overflow-hidden">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('campaigns')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'campaigns' ? 'btn-glow-primary text-white' : 'bg-[#0F1733] text-slate-300 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Campañas ({filteredCampaigns.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('creatives')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'creatives' ? 'btn-glow-primary text-white' : 'bg-[#0F1733] text-slate-300 hover:text-white'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Top Creativos ({metaData.topCreatives?.length || 0})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('activities')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'activities' ? 'btn-glow-primary text-white' : 'bg-[#0F1733] text-slate-300 hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Auditoría de Cambios ({metaData.activities?.length || 0})</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto mt-2 pr-1">
          {activeTab === 'campaigns' && (
            <table className="w-full text-left border-collapse text-[0.72rem]">
              <thead className="sticky top-0 bg-[#101833] text-slate-300 border-b border-white/10">
                <tr>
                  <th className="py-1.5 px-2">Campaña</th>
                  <th className="py-1.5 px-2">Temática / Código</th>
                  <th className="py-1.5 px-2">Estado</th>
                  <th className="py-1.5 px-2 text-right">Inversión</th>
                  <th className="py-1.5 px-2 text-right">Leads</th>
                  <th className="py-1.5 px-2 text-right">CPL</th>
                  <th className="py-1.5 px-2 text-right">Alcance</th>
                  <th className="py-1.5 px-2 text-right">CTR</th>
                  <th className="py-1.5 px-2 text-right">Frec.</th>
                  <th className="py-1.5 px-2 text-right">ROAS Ref.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredCampaigns.map(c => (
                  <tr key={c.campaignId || c.campaignName} className="hover:bg-white/[0.04]">
                    <td className="py-1.5 px-2 font-medium text-white max-w-[16rem] truncate" title={c.campaignName}>
                      {c.campaignName}
                    </td>
                    <td className="py-1.5 px-2">
                      <div className="flex items-center gap-1.5">
                        <ThemeBadge tematica={c.tematica} color={c.tematicaColor} compact />
                        {c.codigoBase && (
                          <span className="font-mono-num text-[0.65rem] text-sky-300">{c.codigoBase}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-1.5 px-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[0.62rem] font-bold ${
                          c.effectiveStatus === 'ACTIVE'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-600/30 text-slate-300'
                        }`}
                      >
                        {c.effectiveStatus}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono-num text-white">{formatCurrency(c.spend, 2)}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num text-emerald-300 font-semibold">{formatInt(c.leads)}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num text-slate-200">{formatCurrency(c.cpl, 2)}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num text-slate-300">{formatInt(c.reach)}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num text-sky-300">{formatPct(c.ctr, 2)}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num">
                      <span className={(c.frequency || 0) > 3 ? 'text-amber-300 font-bold inline-flex items-center gap-1' : 'text-slate-300'}>
                        {(c.frequency || 0) > 3 && <AlertTriangle className="w-3 h-3" />}
                        {(c.frequency || 0).toFixed(2)}x
                      </span>
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono-num text-indigo-300">
                      {c.roasRef > 0 ? `${c.roasRef.toFixed(1)}x` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'creatives' && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {(metaData.topCreatives || []).slice(0, 18).map(ad => (
                <div key={ad.adId} className="p-2.5 rounded-xl bg-[#0F1733]/90 border border-white/10 flex gap-2.5">
                  {ad.thumbnailUrl ? (
                    <img
                      src={ad.thumbnailUrl}
                      alt={ad.adName}
                      className="w-14 h-14 rounded-lg object-cover shrink-0 border border-white/10"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-5 h-5 text-slate-500" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-white truncate" title={ad.adName}>{ad.adName}</span>
                      <span className="text-[0.6rem] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 shrink-0">
                        {ad.effectiveStatus}
                      </span>
                    </div>
                    <p className="text-[0.65rem] text-slate-400 truncate" title={ad.campaignName}>{ad.campaignName}</p>
                    <div className="flex items-center gap-3 text-[0.68rem] font-mono-num">
                      <span className="text-emerald-300 font-bold">{formatInt(ad.leads)} leads</span>
                      <span className="text-sky-300">{formatCurrency(ad.spend, 0)}</span>
                      <span className="text-slate-300">CPL {formatCurrency(ad.cpl, 2)}</span>
                      <span className="text-purple-300">CTR {formatPct(ad.ctr, 2)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'activities' && (
            <div className="space-y-1.5">
              {(metaData.activities || []).map((act, i) => (
                <div key={`${act.eventTime}-${i}`} className="flex items-center justify-between gap-3 px-3 py-1.5 rounded-lg bg-[#0F1733]/80 border border-white/[0.06] text-[0.7rem]">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="font-semibold text-white shrink-0">{act.actorName}</span>
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 text-[0.62rem] font-mono-num shrink-0">
                      {act.eventType}
                    </span>
                    <span className="text-slate-300 truncate">{act.objectName}</span>
                  </div>
                  <span className="text-[0.65rem] font-mono-num text-slate-400 shrink-0">{formatShortTime(act.eventTime)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
