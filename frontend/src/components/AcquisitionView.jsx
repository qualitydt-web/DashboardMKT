import React, { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  BarChart3,
  Table2,
  Search,
  RotateCcw,
  Users,
  Target,
  GraduationCap,
  Megaphone,
  Wallet,
  ArrowUpRight
} from 'lucide-react';
import DataTable from './DataTable.jsx';
import ThemeBadge from './ThemeBadge.jsx';
import ContosoKpiCard from './ContosoKpiCard.jsx';
import useViewportScale from '../utils/useViewportScale.js';
import { formatCurrency, formatInt, formatPct } from '../utils/formatters.js';
import { ratio, sumBy, summarizeCuts } from '../utils/dashboardMetrics.js';

const cost = value => (value === null ? '—' : formatCurrency(value, 2));
const tooltipStyle = { backgroundColor: '#0B1124', borderColor: '#38BDF8', borderRadius: '8px', fontSize: '11px' };

function medianOf(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export default function AcquisitionView({
  cohorts = [],
  campaigns = [],
  monthlySnapshots = [],
  catalogs = {},
  filters = {},
  setFilters,
  onResetFilters,
  onSelectProduct,
  showPortfolioMetrics = true
}) {
  const [subView, setSubView] = useState('charts');
  const vp = useViewportScale();

  const metrics = useMemo(() => {
    const leads = sumBy(campaigns, 'resultadosLeads');
    const spend = sumBy(campaigns, 'importeGastado');

    let formLeads = 0;
    let wspLeads = 0;
    const channelGroups = new Map();
    for (const campaign of campaigns) {
      const { canalMeta } = campaign;
      if (canalMeta === 'WhatsApp Meta Ads') wspLeads += campaign.resultadosLeads;
      else formLeads += campaign.resultadosLeads;

      const channel = channelGroups.get(canalMeta) || { name: canalMeta.replace(' Meta Ads', ''), leads: 0, spend: 0 };
      channel.leads += campaign.resultadosLeads;
      channel.spend += campaign.importeGastado;
      channelGroups.set(canalMeta, channel);
    }

    const comparable = cohorts.filter(c => c.leadsMeta > 0 && c.gastoMeta > 0 && c.matriculaRegistrada !== false);
    const totalMatriculados = sumBy(
      cohorts.filter(c => c.matriculaRegistrada !== false),
      'matriculados'
    );
    const convRates = comparable.map(c => (c.matriculados * 100) / c.leadsMeta);
    const medianConv = medianOf(convRates);

    const ranked = comparable
      .filter(c => c.leadsMeta >= 120)
      .map(c => ({ ...c, reference: (c.matriculados * 100) / c.leadsMeta }))
      .sort((a, b) => b.reference - a.reference || b.leadsMeta - a.leadsMeta);

    return {
      leads,
      formLeads,
      wspLeads,
      spend,
      cpl: ratio(spend, leads),
      totalMatriculados,
      comparableCount: comparable.length,
      enrollmentCost: ratio(sumBy(comparable, 'gastoMeta'), sumBy(comparable, 'matriculados')),
      medianConv,
      channels: [...channelGroups.values()].sort((a, b) => b.leads - a.leads),
      monthly: summarizeCuts(monthlySnapshots),
      ranked
    };
  }, [campaigns, cohorts, monthlySnapshots]);

  const productOptions = useMemo(() => {
    const map = new Map();
    for (const c of cohorts) {
      map.set(c.codificacion, {
        cod: c.codificacion,
        leads: c.leadsMeta || c.leadsEfectivos || 0
      });
    }
    for (const camp of campaigns) {
      if (!map.has(camp.codigoBase)) {
        map.set(camp.codigoBase, { cod: camp.codigoBase, leads: camp.resultadosLeads || 0 });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.leads - a.leads);
  }, [cohorts, campaigns]);

  const hasActiveFilter =
    Boolean(filters.search?.trim()) ||
    (filters.tematica && filters.tematica !== 'ALL') ||
    (filters.ciclo && filters.ciclo !== 'ALL') ||
    (filters.canal && filters.canal !== 'ALL');

  const selectCls =
    'text-[11px] py-1 px-2 rounded-lg border border-white/[0.12] bg-[#0F1733]/90 text-[#F1F5F9] focus:outline-none focus:border-[#38BDF8] cursor-pointer min-w-0';

  const campaignColumns = [
    {
      key: 'nombreCampana',
      header: 'Campaña Meta Ads',
      mono: true,
      isMeta: true,
      render: r => (
        <button
          type="button"
          onClick={() => onSelectProduct?.(r.codigoBase)}
          className="font-semibold text-sky-300 hover:underline cursor-pointer text-left"
        >
          {r.nombreCampana}
        </button>
      )
    },
    {
      key: 'tematica',
      header: 'Temática',
      render: r => <ThemeBadge tematica={r.tematica} color={r.tematicaColor} />
    },
    {
      key: 'canalMeta',
      header: 'Canal',
      isMeta: true,
      render: r => (
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
            r.canalMeta.includes('WhatsApp')
              ? 'bg-emerald-950/60 text-[#34D399] border border-emerald-500/30'
              : r.canalMeta.includes('Webinar')
              ? 'bg-slate-800 text-slate-200 border border-slate-600'
              : 'bg-sky-950/60 text-[#22D3EE] border border-sky-500/30'
          }`}
        >
          {r.canalMeta.replace(' Meta Ads', '')}
        </span>
      )
    },
    {
      key: 'programaNombre',
      header: 'Programa Vinculado',
      render: r => (
        <div className="max-w-[230px] truncate" title={r.programaNombre}>
          {r.programaNombre}
        </div>
      )
    },
    {
      key: 'resultadosLeads',
      header: 'Leads',
      align: 'right',
      mono: true,
      isMeta: true,
      render: r => <strong>{formatInt(r.resultadosLeads)}</strong>
    },
    {
      key: 'costoPorResultado',
      header: 'CPL',
      align: 'right',
      mono: true,
      isMeta: true,
      render: r => (r.resultadosLeads > 0 ? formatCurrency(r.importeGastado / r.resultadosLeads, 2) : '—'),
      exportValue: r => ratio(r.importeGastado, r.resultadosLeads)
    },
    {
      key: 'importeGastado',
      header: 'Importe Gastado',
      align: 'right',
      mono: true,
      isMeta: true,
      render: r => formatCurrency(r.importeGastado, 2)
    }
  ];

  const topCount = Math.min(5, Math.ceil(metrics.ranked.length / 2));
  const topRows = metrics.ranked.slice(0, topCount);
  const lowRows = metrics.ranked.slice(topCount).reverse().slice(0, 5);

  return (
    <div className="h-full flex flex-col gap-2 min-h-0 overflow-hidden">
      {/* 1. Barra horizontal de filtros + selector rápido de producto + Gráfica/Tabla */}
      <div className="shrink-0 dashboard-card px-2.5 py-1.5 flex flex-wrap xl:flex-nowrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 min-w-0 flex-1">
          <div className="relative w-[124px] shrink-0">
            <Search className="w-3 h-3 text-[#94A3B8] absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search || ''}
              onChange={e => setFilters?.(prev => ({ ...prev, search: e.target.value }))}
              placeholder="Buscar código..."
              className="w-full pl-6 pr-2 py-1 text-[11px] bg-[#0F1733]/90 border border-white/[0.12] rounded-lg text-[#F1F5F9] placeholder:text-[#94A3B8]/70 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          <select
            value={filters.tematica || 'ALL'}
            onChange={e => setFilters?.(prev => ({ ...prev, tematica: e.target.value }))}
            className={`${selectCls} max-w-[125px]`}
            title="Filtrar por temática"
          >
            <option value="ALL">Todas temáticas</option>
            {(catalogs.tematicas || []).map(t => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={filters.ciclo || 'ALL'}
            onChange={e => setFilters?.(prev => ({ ...prev, ciclo: e.target.value }))}
            className={`${selectCls} max-w-[98px]`}
            title="Filtrar por ciclo lectivo"
          >
            <option value="ALL">Todos ciclos</option>
            {(catalogs.ciclos || []).map(c => (
              <option key={c} value={c}>
                Ciclo {c}
              </option>
            ))}
          </select>

          <select
            value={filters.canal || 'ALL'}
            onChange={e => setFilters?.(prev => ({ ...prev, canal: e.target.value }))}
            className={`${selectCls} max-w-[125px]`}
            title="Filtrar por canal Meta Ads"
          >
            <option value="ALL">Todos canales</option>
            {(catalogs.canalesMeta || []).map(ch => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>

          <select
            value=""
            onChange={e => {
              if (e.target.value) onSelectProduct?.(e.target.value);
            }}
            className={`${selectCls} max-w-[138px] border-[#38BDF8]/40 text-sky-100 font-semibold`}
            title="Abrir detalle de campañas de un producto"
          >
            <option value="">Detalle producto...</option>
            {productOptions.map(p => (
              <option key={p.cod} value={p.cod}>
                {p.cod} ({formatInt(p.leads)} leads)
              </option>
            ))}
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => onResetFilters?.()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#212C67] hover:btn-glow-primary text-[11px] font-semibold text-white transition cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Limpiar</span>
            </button>
          )}
        </div>

        <div className="inline-flex rounded-xl bg-[#0F1733]/90 border border-white/[0.06] p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setSubView('charts')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
              subView === 'charts' ? 'btn-glow-primary text-white' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Vista Gráfica</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('table')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
              subView === 'table' ? 'btn-glow-primary text-white' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Tabla ({campaigns.length})</span>
          </button>
        </div>
      </div>

      {/* 2. 5 Tarjetas KPI Glass/Neon con Total Matriculados y Mediana */}
      <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <ContosoKpiCard
          title="Leads Meta"
          value={formatInt(metrics.leads)}
          subLabel={`Form: ${formatInt(metrics.formLeads)} · WSP: ${formatInt(metrics.wspLeads)}`}
          subColor="#93C5FD"
          icon={Users}
          sparkColor="#38BDF8"
          accentBorderColor="#38BDF8"
          sparkValues={metrics.monthly.map(m => m.leads)}
        />

        <ContosoKpiCard
          title="CPL Ponderado"
          value={cost(metrics.cpl)}
          subLabel={`Gasto: ${formatCurrency(metrics.spend, 0)}`}
          subColor="#93C5FD"
          icon={Target}
          sparkColor="#60A5FA"
          accentBorderColor="#60A5FA"
          sparkValues={metrics.monthly.map(m => m.cpl)}
        />

        <ContosoKpiCard
          title="Matriculados"
          value={formatInt(metrics.totalMatriculados)}
          subLabel={`En ${cohorts.length} ed.`}
          subColor="#34D399"
          icon={GraduationCap}
          sparkColor="#34D399"
          accentBorderColor="#34D399"
          sparkValues={metrics.monthly.map(m => m.matriculados)}
        />

        <ContosoKpiCard
          title="Campañas"
          value={formatInt(campaigns.filter(c => c.resultadosLeads > 0).length)}
          subLabel={`${cohorts.length} productos`}
          subColor="#CBD5E1"
          icon={Megaphone}
          sparkColor="#818CF8"
          accentBorderColor="#818CF8"
        />

        <ContosoKpiCard
          title="Gasto / Matrícula"
          value={showPortfolioMetrics ? cost(metrics.enrollmentCost) : '—'}
          subLabel={
            showPortfolioMetrics && metrics.medianConv !== null
              ? `Mediana Conv: ${formatPct(metrics.medianConv, 2)}`
              : 'Filtrado por canal'
          }
          subColor="#2DD4BF"
          icon={Wallet}
          sparkColor="#2DD4BF"
          accentBorderColor="#2DD4BF"
        />
      </div>

      {subView === 'charts' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
          <div className="lg:col-span-6 dashboard-card p-3 min-h-[150px] flex flex-col justify-between">
            <div>
              <h3 className="text-xs font-bold text-white mb-2">Resultados y costo por canal</h3>
              {metrics.channels.length ? (
                <table className="w-full text-[11px] text-slate-300">
                  <thead>
                    <tr className="border-b border-white/[0.06] text-slate-400">
                      <th className="text-left pb-1">Canal</th>
                      <th className="text-right pb-1">Leads</th>
                      <th className="text-right pb-1">% de leads</th>
                      <th className="text-right pb-1">CPL</th>
                      <th className="text-right pb-1">Gasto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.channels.map(channel => {
                      const sharePct = metrics.leads ? (channel.leads * 100) / metrics.leads : 0;
                      return (
                        <tr key={channel.name} className="border-b border-slate-400/[0.08] last:border-b-0">
                          <th className="text-left py-2 text-[#38BDF8] font-semibold">{channel.name}</th>
                          <td className="text-right font-mono-num text-white font-semibold">{formatInt(channel.leads)}</td>
                          <td className="text-right pl-3">
                            <div className="inline-flex items-center justify-end gap-2 w-full">
                              <div className="w-20 sm:w-24 h-2 bg-[#1E2946] rounded-full overflow-hidden shrink-0">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.max(4, sharePct)}%`,
                                    background: 'linear-gradient(90deg, #3B82F6 0%, #22D3EE 100%)',
                                    boxShadow: '0 0 10px rgba(34, 211, 238, 0.35)'
                                  }}
                                />
                              </div>
                              <span className="font-mono-num text-[#F1F5F9] w-11 text-right">
                                {metrics.leads ? formatPct(sharePct) : '—'}
                              </span>
                            </div>
                          </td>
                          <td className="text-right font-mono-num">{cost(ratio(channel.spend, channel.leads))}</td>
                          <td className="text-right font-mono-num">{formatCurrency(channel.spend, 0)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="text-xs text-slate-400">Sin campañas para la selección.</p>
              )}
            </div>
            <p className="mt-1 text-[10px] text-slate-400">
              Los leads de Formulario y WhatsApp se consolidan por código de producto en su ficha de detalle.
            </p>
          </div>

          <div className="lg:col-span-6 dashboard-card p-3 flex flex-col min-h-[160px]">
            <h3 className="text-xs font-bold text-white">Leads y CPL por corte</h3>
            <p className="text-[10px] text-slate-400">CPL calculado sobre ediciones con gasto registrado y leads en el mismo corte.</p>
            {metrics.monthly.length ? (
              <div className="flex-1 min-h-[130px] mt-1">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={metrics.monthly} margin={{ top: 6, right: 8, left: 0, bottom: 4 }}>
                    <defs>
                      <linearGradient id="acqLeadsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.34" />
                        <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.10)" vertical={false} />
                    <XAxis dataKey="mes" tick={{ fontSize: vp.tickFont, fill: '#CBD5E1' }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="leads" width={vp.yAxisWidth} tick={{ fontSize: vp.tickFont, fill: '#22D3EE' }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="cost" orientation="right" width={vp.yAxisRightWidth} tick={{ fontSize: vp.tickFont, fill: '#CBD5E1' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{ ...tooltipStyle, fontSize: `${vp.tickFont}px` }}
                      itemStyle={{ color: '#FFFFFF' }}
                      labelStyle={{ color: '#38BDF8' }}
                      formatter={(v, name) => [name.startsWith('CPL') ? cost(v) : formatInt(v), name]}
                    />
                    <Legend wrapperStyle={{ fontSize: `${vp.legendFont}px`, color: '#CBD5E1' }} />
                    <Area
                      yAxisId="leads"
                      type="monotone"
                      dataKey="leads"
                      name="Leads registrados"
                      fill="url(#acqLeadsGrad)"
                      stroke="#22D3EE"
                      strokeWidth={2.2}
                      isAnimationActive={false}
                    />
                    <Line
                      yAxisId="cost"
                      type="monotone"
                      dataKey="cpl"
                      name="CPL de cortes (S/)"
                      stroke="#F8FAFC"
                      strokeWidth={2.2}
                      style={{ filter: 'drop-shadow(0 0 6px rgba(255, 255, 255, 0.7))' }}
                      dot={{ r: 3.5 * vp.scale, fill: '#FFFFFF', stroke: '#22D3EE', strokeWidth: 1.5 }}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-400">Sin cortes disponibles para la selección.</p>
            )}
          </div>

          {showPortfolioMetrics &&
            [
              { title: 'Mayor relación matrículas / leads', rows: topRows, color: '#34D399' },
              { title: 'Menor relación matrículas / leads', rows: lowRows, color: '#F87171' }
            ].map(list => (
              <div key={list.title} className="lg:col-span-6 dashboard-card p-3 min-h-0 flex flex-col overflow-hidden">
                <h3 className="text-xs font-bold text-white shrink-0">{list.title}</h3>
                <p className="text-[10px] text-slate-400 mb-1.5 shrink-0">
                  Clic en un producto para ver su embudo, desglose WhatsApp y CPL mensual (ediciones ≥120 leads).
                </p>
                <div className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-0.5">
                  {list.rows.length ? (
                    list.rows.map(row => (
                      <button
                        key={row.codificacion}
                        type="button"
                        onClick={() => onSelectProduct?.(row.codificacion)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#121A36]/85 hover:bg-[#192854] border border-white/[0.06] hover:border-[#38BDF8]/50 flex items-center justify-between gap-2 text-[11px] text-left transition cursor-pointer group"
                      >
                        <span className="min-w-0 flex items-center gap-2">
                          <ThemeBadge tematica={row.tematica} color={row.tematicaColor} />
                          <span className="text-white group-hover:text-sky-300 font-mono-num font-bold shrink-0">
                            {row.codificacion}
                          </span>
                          <span className="text-slate-300 truncate" title={row.programa}>
                            {row.programa}
                          </span>
                        </span>
                        <span className="shrink-0 flex items-center gap-2 font-mono-num">
                          <span className="text-[10px] text-slate-400">{formatInt(row.matriculados)} mat.</span>
                          <span className="font-bold" style={{ color: list.color }}>
                            {formatPct(row.reference, 2)}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-sky-300 opacity-0 group-hover:opacity-100 transition" />
                        </span>
                      </button>
                    ))
                  ) : (
                    <p className="text-xs text-slate-400">Sin ediciones adicionales con el volumen mínimo.</p>
                  )}
                </div>
              </div>
            ))}
        </div>
      ) : (
        <DataTable
          title="Resultados por campaña Meta Ads"
          subtitle="CPL = gasto / resultados reportados · Clic en una campaña para ver el detalle consolidado del producto"
          columns={campaignColumns}
          rows={campaigns}
          defaultSortKey="resultadosLeads"
          exportFilename="captacion-campanas-meta-ads-pucp"
          fillHeight
        />
      )}
    </div>
  );
}
