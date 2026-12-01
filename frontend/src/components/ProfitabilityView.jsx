import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine
} from 'recharts';
import { BarChart3, Table2 } from 'lucide-react';
import DataTable from './DataTable.jsx';
import ThemeBadge from './ThemeBadge.jsx';
import {
  formatCurrency,
  formatCompactCurrency,
  formatInt,
  formatRoas,
  getRoiRoasStatus,
  kpiGlowStyle
} from '../utils/formatters.js';
import { hasComparableReturn, ratio, sumBy } from '../utils/dashboardMetrics.js';

export default function ProfitabilityView({ cohorts }) {
  const [subView, setSubView] = useState('charts');
  const [rankMode, setRankMode] = useState('contrast'); // 'contrast' | 'top_green' | 'low_red'
  const stats = useMemo(() => {
    const withMeta = cohorts.filter(hasComparableReturn);
    const totalGastado = sumBy(withMeta, 'gastoMeta');
    const totalIngresoReal = sumBy(withMeta, 'ingresoReal');
    const aporte = withMeta.length ? totalIngresoReal - totalGastado : null;
    const withEnrollments = withMeta.filter(c => c.matriculaRegistrada !== false);
    const ticket = ratio(sumBy(withEnrollments, 'ingresoReal'), sumBy(withEnrollments, 'matriculados'));
    const roas = ratio(totalIngresoReal, totalGastado);
    const roi = ratio(aporte * 100, totalGastado);

    const greens = withMeta
      .filter(c => c.gastoMeta > 0 && c.roas >= 10)
      .sort((a, b) => b.roas - a.roas);

    // Programas en rojo (<10x): primero los que ya tienen venta positiva <10x y luego los de mayor gasto en 0x
    const reds = withMeta
      .filter(c => c.gastoMeta > 0 && c.roas < 10)
      .sort((a, b) => {
        if ((a.roas > 0) !== (b.roas > 0)) return a.roas > 0 ? -1 : 1;
        if (a.roas > 0 && b.roas > 0) return a.roas - b.roas;
        return b.gastoMeta - a.gastoMeta;
      });

    let rankingData = [];
    if (rankMode === 'top_green') {
      rankingData = greens.slice(0, 12);
    } else if (rankMode === 'low_red') {
      rankingData = reds.slice(0, 12);
    } else {
      // Contraste directo Verde (>=10x) vs Rojo (<10x) en el mismo gráfico
      rankingData = [...greens.slice(0, 6), ...reds.slice(0, 6)];
    }

    const rankingChart = rankingData.map(c => ({
      cod: c.codificacion,
      programa: c.programa,
      roas: c.roas,
      roi: c.roi,
      gastoMeta: c.gastoMeta,
      ingresoReal: c.ingresoReal
    }));

    return {
      totalIngresoReal: withMeta.length ? totalIngresoReal : null,
      aporte, ticket, roas, roi,
      greensCount: greens.length,
      redsCount: reds.length,
      rankingChart,
      scatterGreen: greens,
      scatterRed: reds,
      maxSpend: Math.max(0, ...withMeta.map(c => c.gastoMeta))
    };
  }, [cohorts, rankMode]);

  const portfolioRoiSt = getRoiRoasStatus(stats.roas);

  const columns = [
    {
      key: 'codificacion',
      header: 'Código',
      mono: true,
      render: r => <span className="font-bold text-sky-300">{r.codificacion}</span>
    },
    {
      key: 'tematica',
      header: 'Temática',
      render: r => <ThemeBadge tematica={r.tematica} color={r.tematicaColor} />
    },
    {
      key: 'programa',
      header: 'Programa Académico',
      render: r => <div className="max-w-[230px] truncate" title={r.programa}>{r.programa}</div>
    },
    {
      key: 'gastoMeta',
      header: 'Gasto Meta',
      align: 'right',
      mono: true,
      render: r => formatCurrency(r.gastoMeta, 2)
    },
    {
      key: 'ingresoReal',
      header: 'Ingreso Real',
      align: 'right',
      mono: true,
      render: r => r.ingresoRealRegistrado === false ? '—' : <strong className="text-sky-200">{formatCurrency(r.ingresoReal, 0)}</strong>,
      exportValue: r => r.ingresoRealRegistrado === false ? null : r.ingresoReal
    },
    {
      key: 'margenNetoPublicitario',
      header: 'Ingreso menos pauta',
      align: 'right',
      mono: true,
      render: r => hasComparableReturn(r) ? formatCurrency(r.margenNetoPublicitario, 0) : '—',
      exportValue: r => hasComparableReturn(r) ? r.margenNetoPublicitario : null
    },
    {
      key: 'roas',
      header: 'ROAS ref.',
      exportValue: r => hasComparableReturn(r) ? r.roas : null,
      align: 'right',
      mono: true,
      render: r => {
        if (!hasComparableReturn(r)) return '—';
        const st = getRoiRoasStatus(r.roas);
        return (
          <span className={`px-2 py-0.5 rounded-full font-bold border ${st.bg} ${st.text} ${st.border}`}>
            {formatRoas(r.roas)}
          </span>
        );
      }
    },
    {
      key: 'roi',
      header: 'ROI publicitario ref.',
      exportValue: r => hasComparableReturn(r) ? r.roi : null,
      align: 'right',
      mono: true,
      render: r => {
        if (!hasComparableReturn(r)) return '—';
        const st = getRoiRoasStatus(r.roas);
        const valStr = `${r.roi >= 0 ? '+' : ''}${formatInt(r.roi)}%`;
        return (
          <span className={`px-2 py-0.5 rounded-full font-bold border ${st.bg} ${st.text} ${st.border}`}>
            {valStr}
          </span>
        );
      }
    }
  ];

  return (
    <div className="h-full flex flex-col gap-2 min-h-0">
      {/* Fila 1: Leyenda Verde/Rojo + Conmutador */}
      <div className="shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-[11px] font-semibold">
          <span className="px-2 py-0.5 rounded-full bg-emerald-950/60 text-[#34D399] border border-emerald-500/30">
            ● Sobre el umbral ≥10x ({stats.greensCount})
          </span>
          <span className="px-2 py-0.5 rounded-full bg-red-950/60 text-[#F87171] border border-red-500/30">
            ● Bajo el umbral &lt;10x ({stats.redsCount})
          </span>
        </div>
        <div className="inline-flex rounded-xl bg-[#0F1733]/90 border border-white/[0.06] p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setSubView('charts')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition ${
              subView === 'charts' ? 'btn-glow-primary text-white' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Vista Gráfica</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('table')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition ${
              subView === 'table' ? 'btn-glow-primary text-white' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Tabla Rentabilidad ({cohorts.length})</span>
          </button>
        </div>
      </div>

      <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {[
          { title: 'Ingreso de ediciones con pauta', value: stats.totalIngresoReal, format: formatCompactCurrency, accent: '#38BDF8' },
          { title: 'Ingreso menos pauta', value: stats.aporte, format: formatCompactCurrency, accent: '#60A5FA' },
          { title: 'Ticket medio por matrícula', value: stats.ticket, format: v => formatCurrency(v, 2), accent: '#818CF8' },
          { title: 'ROAS referencial', value: stats.roas, format: formatRoas, color: true, accent: portfolioRoiSt.level === 'green' ? '#34D399' : '#F87171' },
          { title: 'ROI publicitario ref.', value: stats.roi, format: v => `${formatInt(v)}%`, color: true, accent: portfolioRoiSt.level === 'green' ? '#2DD4BF' : '#F87171' }
        ].map(card => {
          const color = card.color && card.value !== null;
          return (
            <div key={card.title} className="px-3 py-2.5" style={kpiGlowStyle(card.accent)}>
              <div className={`text-[10px] font-semibold uppercase truncate ${color ? portfolioRoiSt.text : 'text-[#94A3B8]'}`}>{card.title}</div>
              <div
                className={`mt-0.5 text-sm xl:text-base font-bold font-mono-num whitespace-nowrap ${color ? portfolioRoiSt.text : 'text-white'}`}
                style={{ textShadow: '0 0 16px rgba(255, 255, 255, 0.15)' }}
              >
                {card.value === null ? '—' : card.format(card.value)}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-slate-400">
        Indicadores sobre {stats.greensCount + stats.redsCount} de {cohorts.length} ediciones con pauta e ingreso reportado. El ROI resta solo el gasto Meta.
      </p>

      {subView === 'charts' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Izquierda: Comparativo ROAS Rojo vs Verde */}
          <div className="lg:col-span-7 dashboard-card p-3 flex flex-col min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 shrink-0">
              <div>
                <h3 className="text-xs font-bold text-white">
                  Semáforo ROAS y ROI: Rentables (Verde) vs. Bajo Retorno (Rojo)
                </h3>
                <p className="text-[10px] text-slate-300">Línea punteada en 10x (umbral verde/rojo)</p>
              </div>
              <div className="inline-flex rounded-lg border border-white/[0.08] p-0.5 bg-[#121A36]/85 text-[10px]">
                {[
                  { id: 'contrast', label: 'Contraste Verde/Rojo' },
                  { id: 'top_green', label: 'Top Verde' },
                  { id: 'low_red', label: 'Alerta Rojo' }
                ].map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setRankMode(m.id)}
                    className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                      rankMode === m.id ? 'btn-glow-primary text-white' : 'text-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 min-h-[180px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.rankingChart} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.10)" horizontal={false} />
                  <XAxis type="number" tickFormatter={v => `${v}x`} tick={{ fontSize: 10, fill: '#CBD5E1' }} />
                  <YAxis type="category" dataKey="cod" interval={0} width={96} tick={{ fontSize: 10, fill: '#FFFFFF', fontWeight: 600 }} />
                  <Tooltip
                    formatter={(v, _n, item) => [
                      `ROAS ${Number(v).toFixed(2)}x (ROI ${item.payload.roi >= 0 ? '+' : ''}${Math.round(item.payload.roi)}%)`,
                      item.payload.cod
                    ]}
                    contentStyle={{ backgroundColor: '#0B1124', borderColor: '#38BDF8', borderRadius: '8px', color: '#FFFFFF', fontSize: '11px' }}
                    itemStyle={{ color: '#FFFFFF', fontWeight: 700 }}
                    labelStyle={{ color: '#38BDF8', fontWeight: 700 }}
                  />
                  <ReferenceLine x={10} stroke="#CBD5E1" strokeDasharray="3 3" />
                  <Bar dataKey="roas" name="ROAS" radius={[0, 4, 4, 0]} barSize={15} isAnimationActive={false}>
                    {stats.rankingChart.map((entry, idx) => (
                      <Cell key={idx} fill={getRoiRoasStatus(entry.roas).color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 dashboard-card p-3 flex flex-col min-h-[245px]">
            <h3 className="text-xs font-bold text-white">Gasto Meta vs. ingreso real por edición</h3>
            <p className="text-[10px] text-slate-400">La línea marca el ingreso equivalente a 10 veces el gasto.</p>
            <div className="flex-1 min-h-[195px]">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 8, right: 12, bottom: 10, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.10)" />
                  <XAxis type="number" dataKey="gastoMeta" name="Gasto Meta" tickFormatter={formatCompactCurrency} tick={{ fontSize: 10, fill: '#CBD5E1' }} />
                  <YAxis type="number" dataKey="ingresoReal" name="Ingreso Real" tickFormatter={formatCompactCurrency} tick={{ fontSize: 10, fill: '#CBD5E1' }} width={65} />
                  <ReferenceLine ifOverflow="extendDomain" segment={[{ x: 0, y: 0 }, { x: stats.maxSpend, y: stats.maxSpend * 10 }]}
                    stroke="#CBD5E1" strokeDasharray="3 3" />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const edition = payload[0].payload;
                      return (
                        <div className="bg-[#121A36]/85 p-2 rounded-lg border border-white/[0.08] shadow-md text-xs text-white">
                          <div className="font-bold text-sky-300">{edition.codificacion}</div>
                          <div className="text-slate-300 max-w-[190px] truncate mb-1">{edition.programa}</div>
                          <div>Gasto Meta {formatCurrency(edition.gastoMeta, 2)}</div>
                          <div>Ingreso real {formatCurrency(edition.ingresoReal, 2)}</div>
                          <div>ROAS referencial {formatRoas(edition.roas)}</div>
                        </div>
                      );
                    }}
                  />
                  <Scatter name="Verde (≥10x)" data={stats.scatterGreen} fill="#0D9E56" fillOpacity={0.85} isAnimationActive={false} />
                  <Scatter name="Rojo (<10x)" data={stats.scatterRed} fill="#DC2626" fillOpacity={0.88} isAnimationActive={false} />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      ) : (
        <DataTable
          title="Retorno publicitario por edición"
          subtitle="ROAS = ingreso real de la edición / gasto Meta. ROI publicitario = (ingreso real − gasto Meta) / gasto Meta."
          columns={columns}
          rows={cohorts}
          defaultSortKey="ingresoReal"
          exportFilename="rentabilidad-campanas-pucp"
          fillHeight
        />
      )}
    </div>
  );
}
