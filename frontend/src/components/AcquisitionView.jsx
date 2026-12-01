import React, { useMemo, useState } from 'react';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, Table2 } from 'lucide-react';
import DataTable from './DataTable.jsx';
import ThemeBadge from './ThemeBadge.jsx';
import { formatCurrency, formatInt, formatPct, kpiGlowStyle } from '../utils/formatters.js';
import { ratio, sumBy, summarizeCuts } from '../utils/dashboardMetrics.js';

const cost = value => value === null ? '—' : formatCurrency(value, 2);
const tooltipStyle = { backgroundColor: '#0B1124', borderColor: '#38BDF8', borderRadius: '8px', fontSize: '11px' };

export default function AcquisitionView({ cohorts, campaigns, monthlySnapshots, showPortfolioMetrics }) {
  const [subView, setSubView] = useState('charts');
  const metrics = useMemo(() => {
    const leads = sumBy(campaigns, 'resultadosLeads');
    const spend = sumBy(campaigns, 'importeGastado');
    const channelGroups = new Map();
    for (const campaign of campaigns) {
      const { canalMeta } = campaign;
      const channel = channelGroups.get(canalMeta) || { name: canalMeta.replace(' Meta Ads', ''), leads: 0, spend: 0 };
      channel.leads += campaign.resultadosLeads;
      channel.spend += campaign.importeGastado;
      channelGroups.set(canalMeta, channel);
    }
    const comparable = showPortfolioMetrics
      ? cohorts.filter(c => c.leadsMeta > 0 && c.gastoMeta > 0 && c.matriculaRegistrada !== false)
      : [];
    const cohortLeads = sumBy(comparable, 'leadsMeta');
    const cohortMat = sumBy(comparable, 'matriculados');
    const ranked = comparable.filter(c => c.leadsMeta >= 120)
      .map(c => ({ ...c, reference: c.matriculados * 100 / c.leadsMeta }))
      .sort((a, b) => b.reference - a.reference || b.leadsMeta - a.leadsMeta);
    return {
      leads, cpl: ratio(spend, leads),
      comparableCount: comparable.length,
      enrollmentCost: ratio(sumBy(comparable, 'gastoMeta'), cohortMat),
      enrollmentRatio: ratio(cohortMat * 100, cohortLeads),
      channels: [...channelGroups.values()].sort((a, b) => b.leads - a.leads),
      monthly: summarizeCuts(monthlySnapshots),
      ranked
    };
  }, [campaigns, cohorts, monthlySnapshots, showPortfolioMetrics]);

  const campaignColumns = [
    {
      key: 'nombreCampana',
      header: 'Campaña Meta Ads',
      mono: true,
      isMeta: true,
      render: r => <span className="font-semibold text-sky-300">{r.nombreCampana}</span>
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
      render: r => r.resultadosLeads > 0 ? formatCurrency(r.importeGastado / r.resultadosLeads, 2) : '—',
      exportValue: r => ratio(r.importeGastado, r.resultadosLeads)
    },
    {
      key: 'importeGastado',
      header: 'Importe Gastado',
      align: 'right',
      mono: true,
      isMeta: true,
      render: r => formatCurrency(r.importeGastado, 2)
    },
  ];

  const cards = [
    { label: 'Leads Meta', value: formatInt(metrics.leads) },
    { label: 'CPL ponderado', value: cost(metrics.cpl) },
    { label: 'Campañas con resultados', value: formatInt(campaigns.filter(c => c.resultadosLeads > 0).length) },
    ...(showPortfolioMetrics ? [
      { label: 'Matrículas / leads · ref.', value: metrics.enrollmentRatio === null ? '—' : formatPct(metrics.enrollmentRatio, 2) },
      { label: 'Gasto por matrícula · ref.', value: cost(metrics.enrollmentCost) }
    ] : [])
  ];
  const topCount = Math.min(5, Math.ceil(metrics.ranked.length / 2));
  const topRows = metrics.ranked.slice(0, topCount);
  const lowRows = metrics.ranked.slice(topCount).reverse().slice(0, 5);

  const KPI_ACCENTS = ['#38BDF8', '#60A5FA', '#818CF8', '#2DD4BF', '#34D399'];

  return (
    <div className="h-full flex flex-col gap-2.5 min-h-0">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className={`grid grid-cols-2 ${showPortfolioMetrics ? 'sm:grid-cols-5' : 'sm:grid-cols-3'} gap-2 flex-1 min-w-0`}>
          {cards.map((card, idx) => (
            <div
              key={card.label}
              className="px-3 py-2.5"
              style={kpiGlowStyle(KPI_ACCENTS[idx % KPI_ACCENTS.length])}
            >
              <div className="text-[10px] font-semibold uppercase text-[#94A3B8] truncate">{card.label}</div>
              <div
                className="mt-0.5 text-base xl:text-lg font-bold font-mono-num text-white"
                style={{ textShadow: '0 0 16px rgba(255, 255, 255, 0.15)' }}
              >
                {card.value}
              </div>
            </div>
          ))}
        </div>
        <div className="inline-flex rounded-xl bg-[#0F1733]/90 border border-white/[0.06] p-1 shrink-0">
          <button
            type="button"
            onClick={() => setSubView('charts')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
              subView === 'charts' ? 'btn-glow-primary text-white' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Vista Gráfica</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('table')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
              subView === 'table' ? 'btn-glow-primary text-white' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Tabla Campañas ({campaigns.length})</span>
          </button>
        </div>
      </div>

      {showPortfolioMetrics && (
        <p className="text-[10px] text-slate-400">
          Ratios de matrícula sobre {metrics.comparableCount} ediciones con pauta, leads Meta y matrícula registrada. La matrícula incluye todos los orígenes.
        </p>
      )}
      {subView === 'charts' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
          <div className="lg:col-span-6 dashboard-card p-3 min-h-[150px]">
            <h3 className="text-xs font-bold text-white mb-2">Resultados y costo por canal</h3>
            {metrics.channels.length ? (
              <table className="w-full text-[11px] text-slate-300">
                <thead>
                  <tr className="border-b border-white/[0.06] text-slate-400">
                    <th className="text-left pb-1">Canal</th><th className="text-right pb-1">Leads</th>
                    <th className="text-right pb-1">% de leads</th><th className="text-right pb-1">CPL</th>
                    <th className="text-right pb-1">Gasto</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.channels.map(channel => {
                    const sharePct = metrics.leads ? (channel.leads * 100) / metrics.leads : 0;
                    return (
                      <tr key={channel.name} className="border-b border-slate-400/[0.08] last:border-b-0">
                        <th className="text-left py-2.5 text-[#38BDF8] font-semibold">{channel.name}</th>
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
                            <span className="font-mono-num text-[#F1F5F9] w-11 text-right">{metrics.leads ? formatPct(sharePct) : '—'}</span>
                          </div>
                        </td>
                        <td className="text-right font-mono-num">{cost(ratio(channel.spend, channel.leads))}</td>
                        <td className="text-right font-mono-num">{formatCurrency(channel.spend, 0)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : <p className="text-xs text-slate-400">Sin campañas para la selección.</p>}
            <p className="mt-2 text-[10px] text-slate-400">Formulario y WhatsApp reportan resultados de captación de distinto tipo.</p>
          </div>

          {showPortfolioMetrics && (
            <>
              <div className="lg:col-span-6 dashboard-card p-3 flex flex-col min-h-[190px]">
                <h3 className="text-xs font-bold text-white">Leads y CPL por corte</h3>
                <p className="text-[10px] text-slate-400">CPL calculado sobre ediciones con gasto registrado y leads en el mismo corte.</p>
                {metrics.monthly.length ? (
                  <div className="flex-1 min-h-[145px] mt-1">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={metrics.monthly} margin={{ top: 6, right: 8, left: 0, bottom: 4 }}>
                        <defs>
                          <linearGradient id="acqLeadsGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.34" />
                            <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.02" />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.10)" vertical={false} />
                        <XAxis dataKey="mes" tick={{ fontSize: 10, fill: '#CBD5E1' }} axisLine={false} tickLine={false} />
                        <YAxis yAxisId="leads" width={44} tick={{ fontSize: 10, fill: '#22D3EE' }} axisLine={false} tickLine={false} />
                        <YAxis yAxisId="cost" orientation="right" width={36} tick={{ fontSize: 10, fill: '#CBD5E1' }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: '#FFFFFF' }} labelStyle={{ color: '#38BDF8' }}
                          formatter={(v, name) => [name.startsWith('CPL') ? cost(v) : formatInt(v), name]} />
                        <Legend wrapperStyle={{ fontSize: '10px', color: '#CBD5E1' }} />
                        <Area yAxisId="leads" type="monotone" dataKey="leads" name="Leads registrados" fill="url(#acqLeadsGrad)" stroke="#22D3EE" strokeWidth={2.2} isAnimationActive={false} />
                        <Line yAxisId="cost" type="monotone" dataKey="cpl" name="CPL de cortes (S/)" stroke="#F8FAFC" strokeWidth={2.2} style={{ filter: 'drop-shadow(0 0 6px rgba(255, 255, 255, 0.7))' }} dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#22D3EE', strokeWidth: 1.5 }} isAnimationActive={false} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                ) : <p className="mt-2 text-xs text-slate-400">Sin cortes disponibles para la selección.</p>}
              </div>
              {[
                { title: 'Mayor relación matrículas / leads', rows: topRows, color: '#34D399' },
                { title: 'Menor relación matrículas / leads', rows: lowRows, color: '#F87171' }
              ].map(list => (
                <div key={list.title} className="lg:col-span-6 dashboard-card p-3 min-h-0 overflow-y-auto">
                  <h3 className="text-xs font-bold text-white">{list.title}</h3>
                  <p className="text-[10px] text-slate-400 mb-1.5">Referencia por edición con ≥120 leads. Matrículas de todos los orígenes.</p>
                  {list.rows.length ? list.rows.map(row => (
                    <div key={row.codificacion} className="mb-1 px-2.5 py-1.5 rounded-lg bg-[#121A36]/85 border border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
                      <span className="min-w-0 flex items-center gap-2">
                        <ThemeBadge tematica={row.tematica} color={row.tematicaColor} />
                        <span className="text-white font-mono-num font-bold">{row.codificacion}</span>
                        <span className="text-slate-300 truncate" title={row.programa}>{row.programa}</span>
                      </span>
                      <span className="shrink-0 font-mono-num font-bold" style={{ color: list.color }}>{formatPct(row.reference, 2)}</span>
                    </div>
                  )) : <p className="text-xs text-slate-400">Sin ediciones adicionales con el volumen mínimo.</p>}
                </div>
              ))}
            </>
          )}
        </div>
      ) : (
        <DataTable title="Resultados por campaña Meta Ads" subtitle="CPL = gasto / resultados reportados"
          columns={campaignColumns} rows={campaigns} defaultSortKey="resultadosLeads"
          exportFilename="captacion-campanas-meta-ads-pucp" fillHeight />
      )}
    </div>
  );
}
