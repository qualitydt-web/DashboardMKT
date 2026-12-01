import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  LabelList,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine
} from 'recharts';
import { BarChart3, Table2 } from 'lucide-react';
import DataTable from './DataTable.jsx';
import ThemeBadge from './ThemeBadge.jsx';
import ProductStatsPanel from './ProductStatsPanel.jsx';
import {
  formatCurrency,
  formatCompactCurrency,
  formatInt,
  formatRoas,
  getRoiRoasStatus,
  kpiGlowStyle, CHART_TOOLTIP } from '../utils/formatters.js';
import { hasComparableReturn, ratio, sumBy } from '../utils/dashboardMetrics.js';

export default function ProfitabilityView({ cohorts }) {
  const [subView, setSubView] = useState('charts');
  const [rankMode, setRankMode] = useState('all');
  const [selectedCode, setSelectedCode] = useState(null); // 'all' | 'contrast' | 'top_green' | 'low_red'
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
    if (rankMode === 'all') {
      // Todas las ediciones con pauta e ingreso reportado: verdes primero, luego rojas
      rankingData = [...greens, ...reds];
    } else if (rankMode === 'top_green') {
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
      sinIngresoCount: cohorts.filter(c => c.gastoMeta > 0 && !hasComparableReturn(c)).length,
      scatterGreen: greens,
      scatterRed: reds,
      maxSpend: Math.max(0, ...withMeta.map(c => c.gastoMeta))
    };
  }, [cohorts, rankMode]);

  const portfolioRoiSt = getRoiRoasStatus(stats.roas);
  const rankedAll = [...stats.scatterGreen, ...stats.scatterRed].sort((a, b) => b.roas - a.roas);
  // Sin selección explícita se muestra la primera edición del ranking visible
  const selectedCohort =
    (selectedCode && rankedAll.find(c => c.codificacion === selectedCode)) ||
    rankedAll.find(c => c.codificacion === stats.rankingChart[0]?.cod) ||
    null;
  const activeCode = selectedCohort?.codificacion || null;
  const selectedRank = selectedCohort ? rankedAll.indexOf(selectedCohort) + 1 : null;
  const toggleSelect = code => setSelectedCode(code);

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
        <div className="seg shrink-0">
          <button
            type="button"
            onClick={() => setSubView('charts')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition ${
              subView === 'charts' ? 'seg-btn seg-btn-active' : 'seg-btn'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Vista Gráfica</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('table')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition ${
              subView === 'table' ? 'seg-btn seg-btn-active' : 'seg-btn'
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
              <div className={`text-[11px] font-medium truncate ${color ? portfolioRoiSt.text : 'text-[#94A3B8]'}`}>{card.title}</div>
              <div
                className={`mt-0.5 text-sm xl:text-base font-semibold font-mono-num whitespace-nowrap ${color ? portfolioRoiSt.text : 'text-white'}`}
              >
                {card.value === null ? '—' : card.format(card.value)}
              </div>
            </div>
          );
        })}
      </div>
      <p className="card-subtitle">
        Indicadores sobre {stats.greensCount + stats.redsCount} de {cohorts.length} ediciones con pauta e ingreso reportado. El ROI resta solo el gasto Meta.
      </p>

      {subView === 'charts' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Izquierda: Comparativo ROAS Rojo vs Verde */}
          <div className="lg:col-span-7 dashboard-card p-3.5 flex flex-col min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 shrink-0">
              <div>
                <h3 className="card-title">
                  Semáforo ROAS y ROI: Rentables (Verde) vs. Bajo Retorno (Rojo)
                </h3>
                <p className="card-subtitle">
                  {stats.rankingChart.length} ediciones · línea punteada en 10x (umbral verde/rojo)
                  {rankMode === 'all' && stats.sinIngresoCount > 0 ? ` · ${stats.sinIngresoCount} sin ingreso reportado no se grafican` : ''}
                  {' · clic en una barra para ver su detalle a la derecha'}
                </p>
              </div>
              <div className="seg text-[11px]">
                {[
                  { id: 'all', label: `Todos (${stats.greensCount + stats.redsCount})` },
                  { id: 'contrast', label: 'Contraste' },
                  { id: 'top_green', label: 'Top Verde' },
                  { id: 'low_red', label: 'Alerta Rojo' }
                ].map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setRankMode(m.id)}
                    className={`px-2.5 py-1 font-medium cursor-pointer ${
                      rankMode === m.id ? 'seg-btn seg-btn-active' : 'seg-btn'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={`flex-1 min-h-[180px] ${rankMode === 'all' ? 'overflow-y-auto pr-1' : ''}`}>
              <ResponsiveContainer
                width="100%"
                height={rankMode === 'all' ? Math.max(180, stats.rankingChart.length * 20 + 36) : '100%'}
              >
                <BarChart data={stats.rankingChart} layout="vertical" margin={{ top: 4, right: 36, left: 6, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.08)" horizontal={false} />
                  <XAxis type="number" tickFormatter={v => `${v}x`} tick={{ fontSize: 10, fill: '#7C8BA1' }} />
                  <YAxis
                    type="category"
                    dataKey="cod"
                    interval={0}
                    width={96}
                    tick={{ fontSize: 10, fill: '#CBD5E1', fontWeight: 500, cursor: 'pointer' }}
                    onClick={t => t?.value && toggleSelect(t.value)}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    formatter={(v, _n, item) => [
                      `ROAS ${Number(v).toFixed(2)}x (ROI ${item.payload.roi >= 0 ? '+' : ''}${Math.round(item.payload.roi)}%)`,
                      item.payload.cod
                    ]}
                    contentStyle={CHART_TOOLTIP.contentStyle}
                    itemStyle={CHART_TOOLTIP.itemStyle}
                    labelStyle={CHART_TOOLTIP.labelStyle}
                  />
                  <ReferenceLine x={10} stroke="#CBD5E1" strokeDasharray="3 3" />
                  <Bar
                    dataKey="roas"
                    name="ROAS"
                    radius={[0, 3, 3, 0]}
                    barSize={rankMode === 'all' ? 11 : 15}
                    isAnimationActive={false}
                    cursor="pointer"
                    onClick={entry => { const code = entry?.payload?.cod || entry?.cod; if (code) toggleSelect(code); }}
                  >
                    {stats.rankingChart.map((entry, idx) => (
                      <Cell
                        key={idx}
                        fill={getRoiRoasStatus(entry.roas).color}
                        fillOpacity={activeCode && activeCode !== entry.cod ? 0.35 : 1}
                      />
                    ))}
                    <LabelList
                      dataKey="roas"
                      position="right"
                      formatter={v => `${Number(v).toFixed(1)}x`}
                      style={{ fontSize: 9.5, fill: '#94A3B8' }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 dashboard-card p-3.5 flex flex-col min-h-[245px]">
            {selectedCohort ? (
              <ProductStatsPanel
                cohort={selectedCohort}
                rank={selectedRank}
                total={rankedAll.length}
                portfolioRoas={stats.roas}
              />
            ) : (
              <div className="flex-1 flex items-center justify-center text-[12px] text-[#94A3B8]">
                Sin ediciones con ingreso reportado para los filtros actuales.
              </div>
            )}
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
