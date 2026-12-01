import React, { useMemo, useState } from 'react';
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
import { BarChart3, Table2 } from 'lucide-react';
import DataTable from './DataTable.jsx';
import ThemeBadge from './ThemeBadge.jsx';
import {
  formatCurrency,
  formatCompactCurrency,
  formatInt,
  formatPct,
  kpiGlowStyle, CHART_TOOLTIP } from '../utils/formatters.js';
import { ratio, sumBy } from '../utils/dashboardMetrics.js';

export default function ProgramPerformanceView({ filteredHistory }) {
  const [subView, setSubView] = useState('charts');

  const analytics = useMemo(() => {
    const cancelled = filteredHistory.filter(r => r.estado === 'CANCELADO');
    const recorded = filteredHistory.filter(r => r.estado !== 'CANCELADO' && r.estado !== 'SIN DATO');
    const withNet = recorded.filter(r => r.ingresoNetoRegistrado !== false);
    const comparable = withNet.filter(r => r.ingresoProyectado > 0);
    const satRows = recorded.filter(r => r.satisfaccion > 0);
    const cycleMap = new Map();
    const typeMap = new Map();
    for (const r of recorded) {
      const key = `${r.anio}-${r.ciclo}`;
      const cycle = cycleMap.get(key) || {
        cicloLabel: `${r.ciclo} (${r.anio})`, matriculados: 0, ingresoNeto: null, proyectado: null
      };
      cycle.matriculados += r.matriculados;
      if (r.ingresoNetoRegistrado !== false && r.ingresoProyectado > 0) {
        cycle.ingresoNeto = (cycle.ingresoNeto ?? 0) + r.ingresoNeto;
        cycle.proyectado = (cycle.proyectado ?? 0) + r.ingresoProyectado;
      }
      cycleMap.set(key, cycle);
      const type = r.tipo || 'Sin tipo';
      const row = typeMap.get(type) || { tipo: type, matriculados: 0, ediciones: 0 };
      row.matriculados += r.matriculados;
      row.ediciones++;
      typeMap.set(type, row);
    }

    return {
      totalMat: sumBy(recorded, 'matriculados'),
      totalNeto: withNet.length ? sumBy(withNet, 'ingresoNeto') : null,
      totalNetoComparable: sumBy(comparable, 'ingresoNeto'),
      totalProyectado: sumBy(comparable, 'ingresoProyectado'),
      comparableCount: comparable.length,
      avgSat: ratio(sumBy(satRows, 'satisfaccion'), satRows.length),
      satCount: satRows.length,
      cancelledCount: cancelled.length,
      resolvedCount: cancelled.length + recorded.length,
      pendingCount: filteredHistory.length - cancelled.length - recorded.length,
      byCycle: [...cycleMap].sort(([a], [b]) => a.localeCompare(b)).map(([, row]) => row),
      byType: [...typeMap.values()].map(r => ({ ...r, promPorEdicion: r.matriculados / r.ediciones }))
        .sort((a, b) => b.promPorEdicion - a.promPorEdicion),
      edicionesCount: recorded.length
    };
  }, [filteredHistory]);
  const cancelRate = ratio(analytics.cancelledCount * 100, analytics.resolvedCount);
  const incomeGoal = ratio(analytics.totalNetoComparable * 100, analytics.totalProyectado);

  const columns = [
    { key: 'anio', header: 'Año', mono: true, align: 'center' },
    { key: 'ciclo', header: 'Ciclo', mono: true, align: 'center' },
    { key: 'sesion', header: 'Sesión', mono: true, align: 'center' },
    {
      key: 'codificacion',
      header: 'Codificación',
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
      render: r => (
        <div className="max-w-[230px] truncate" title={r.programa}>
          {r.programa}
        </div>
      )
    },
    {
      key: 'matriculados',
      header: 'Matriculados',
      align: 'right',
      mono: true,
      render: r => {
        if (r.estado === 'CANCELADO') {
          return <span className="px-1.5 py-0.5 rounded bg-red-950/60 text-[#F87171] border border-red-500/40 text-[10px] font-bold">CANCELADO</span>;
        }
        return r.estado === 'SIN DATO' ? '—' : formatInt(r.matriculados);
      },
      exportValue: r => r.estado === 'CANCELADO' ? 'Cancelado' : r.estado === 'SIN DATO' ? null : r.matriculados
    },
    {
      key: 'ingresoNeto',
      header: 'Ingreso Neto',
      align: 'right',
      mono: true,
      render: r => r.ingresoNetoRegistrado !== false ? formatCurrency(r.ingresoNeto, 0) : '—',
      exportValue: r => r.ingresoNetoRegistrado !== false ? r.ingresoNeto : null
    },
    {
      key: 'ingresoProyectado',
      header: 'Proyectado',
      align: 'right',
      mono: true,
      render: r => formatCurrency(r.ingresoProyectado, 0)
    },
    {
      key: 'satisfaccion',
      header: 'Satisfacción',
      align: 'right',
      mono: true,
      render: r => (r.satisfaccion ? formatPct(r.satisfaccion, 1) : '—')
    }
  ];

  return (
    <div className="h-full flex flex-col gap-2 min-h-0">
      {/* Barra 1: Conmutador Vista Gráfica / Tabla */}
      <div className="shrink-0 flex items-center justify-between gap-2">
        <div className="text-[11px] text-slate-300 font-medium">
          {analytics.pendingCount} ediciones sin matrícula registrada ni cancelación informada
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
            <span>Tabla Histórica ({filteredHistory.length})</span>
          </button>
        </div>
      </div>

      <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {[
          { label: 'Matrículas históricas', value: formatInt(analytics.totalMat), note: `${analytics.edicionesCount} ed. con matrícula registrada`, accentColor: '#38BDF8' },
          { label: 'Tasa de cancelación', value: cancelRate === null ? '—' : formatPct(cancelRate),
            note: `${analytics.cancelledCount} de ${analytics.resolvedCount} ed. con estado conocido`, accentColor: '#60A5FA' },
          { label: 'Ingreso neto histórico', value: analytics.totalNeto === null ? '—' : formatCompactCurrency(analytics.totalNeto), accentColor: '#818CF8' },
          { label: 'Avance vs. proyectado', value: incomeGoal === null ? '—' : formatPct(incomeGoal),
            note: incomeGoal === null ? 'Sin datos comparables' : `${formatCompactCurrency(analytics.totalNetoComparable)} / ${formatCompactCurrency(analytics.totalProyectado)} · ${analytics.comparableCount} ed.`, accentColor: '#2DD4BF' },
          { label: 'Satisfacción promedio', value: analytics.avgSat === null ? '—' : formatPct(analytics.avgSat),
            note: `${analytics.satCount} ed. con dato`, accent: true, accentColor: '#34D399' }
        ].map(card => (
          <div key={card.label} className="px-3 py-2.5" style={kpiGlowStyle(card.accentColor)}>
            <div className="text-[11px] font-medium text-[#94A3B8] truncate">{card.label}</div>
            <div
              className={`mt-0.5 text-base font-semibold font-mono-num ${card.accent ? 'text-[#34D399]' : 'text-white'}`}
            >
              {card.value}
            </div>
            {card.note && <div className="text-[10px] text-[#94A3B8] truncate">{card.note}</div>}
          </div>
        ))}
      </div>

      {subView === 'charts' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-7 dashboard-card p-3.5 flex flex-col min-h-0">
            <h3 className="card-title shrink-0">
              Resultados por ciclo lectivo y año
            </h3>
            <p className="text-[11px] text-slate-300 mb-2 shrink-0">
              Ingreso neto y proyectado de las mismas ediciones con ambos datos.
            </p>
            <div className="flex-1 min-h-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={analytics.byCycle} margin={{ top: 6, right: 10, left: 0, bottom: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.08)" vertical={false} />
                  <XAxis dataKey="cicloLabel" tick={{ fontSize: 9, fill: '#7C8BA1' }} angle={-22} textAnchor="end" height={44} />
                  <YAxis yAxisId="left" tickFormatter={v => formatCompactCurrency(v)} tick={{ fontSize: 10, fill: '#22D3EE' }} width={56} />
                  <YAxis yAxisId="right" orientation="right" allowDecimals={false} tick={{ fontSize: 10, fill: '#7C8BA1' }} width={38} />
                  <Tooltip
                    formatter={(v, nm) => (String(nm).includes('Matriculados') ? [formatInt(v), nm] : [formatCurrency(v, 0), nm])}
                    contentStyle={CHART_TOOLTIP.contentStyle}
                    itemStyle={CHART_TOOLTIP.itemStyle}
                    labelStyle={CHART_TOOLTIP.labelStyle}
                  />
                  <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: '11px', color: '#94A3B8', paddingTop: 4 }} />
                  <Bar yAxisId="left" dataKey="proyectado" name="Ingreso Proyectado" fill="#1F4488" radius={[4, 4, 0, 0]} barSize={16} isAnimationActive={false} />
                  <Bar yAxisId="left" dataKey="ingresoNeto" name="Ingreso neto" fill="#3B82F6" radius={[4, 4, 0, 0]} barSize={16} isAnimationActive={false} />
                  <Line yAxisId="right" type="monotone" dataKey="matriculados" name="Matriculados" stroke="#22D3EE" strokeWidth={2.2} dot={{ r: 3 }} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 dashboard-card p-3.5 flex flex-col min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-1 mb-1 shrink-0">
              <h3 className="card-title">Matrículas promedio por tipo de programa</h3>
            </div>
            <p className="text-[11px] text-slate-300 mb-2 shrink-0">Promedio por edición con matrícula registrada.</p>
            <div className="flex-1 min-h-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.byType} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.08)" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 10, fill: '#7C8BA1' }} />
                  <YAxis type="category" dataKey="tipo" interval={0} width={105} tick={{ fontSize: 10, fill: '#CBD5E1', fontWeight: 500 }} />
                  <Tooltip
                    formatter={(v, _nm, item) => [
                      `Prom. ${Number(v).toFixed(1)}/edición (${formatInt(item.payload.matriculados)} en ${item.payload.ediciones} ed.)`,
                      item.payload.tipo
                    ]}
                    contentStyle={CHART_TOOLTIP.contentStyle}
                    itemStyle={CHART_TOOLTIP.itemStyle}
                    labelStyle={CHART_TOOLTIP.labelStyle}
                  />
                  <Bar dataKey="promPorEdicion" name="Matriculados por edición" fill="#3B82F6" radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      ) : (
        <DataTable
          title="Historial Consolidado por Programa, Ciclo Lectivo, Año y Sesión"
          subtitle="Fuente FOR. Incluye cancelaciones y ediciones sin matrícula registrada."
          columns={columns}
          rows={filteredHistory}
          defaultSortKey="anio"
          exportFilename="desempeno-historico-programas-pucp"
          fillHeight
        />
      )}
    </div>
  );
}
