import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  PieChart,
  Pie,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine
} from 'recharts';
import { BarChart3, Table2 } from 'lucide-react';
import DataTable from './DataTable.jsx';
import ThemeBadge from './ThemeBadge.jsx';
import { formatCurrency, formatCompactCurrency, formatPct, TEMATICAS_SHORT, getBudgetStatus, kpiGlowStyle } from '../utils/formatters.js';

const PIE_COLORS = ['#38BDF8', '#173A7A'];

import { budgetMetrics } from '../utils/dashboardMetrics.js';

export default function InvestmentControlView({ cohorts }) {
  const [subView, setSubView] = useState('charts');

  const control = useMemo(() => {
    const budgetedCohorts = cohorts.filter(c => c.tienePresupuestoExplicito || c.gastoMeta > 0);
    const budget = budgetMetrics(cohorts);
    const { total: totalAsignado, spent: utilizadoConTecho, execution: pctUtilizado } = budget;
    const totalUtilizado = utilizadoConTecho + budget.unbudgetedSpend;
    const saldoNeto = totalAsignado - utilizadoConTecho;

    const overBudgetList = budget.overBudget.sort((a, b) => a.saldoPresupuesto - b.saldoPresupuesto);

    // Termómetro % Ejecución ordenada de mayor % usado a menor (resaltando los >100% en Rojo)
    const executionChart = [...budgetedCohorts]
      .filter(c => c.tienePresupuestoExplicito)
      .sort((a, b) => b.pctPresupuestoUsado - a.pctPresupuestoUsado)
      .slice(0, 15)
      .map(c => ({
        cod: c.codificacion,
        pctUsado: c.pctPresupuestoUsado,
        presupuesto: c.presupuestoAsignado,
        utilizado: c.gastoMeta,
        sobregiro: c.saldoPresupuesto < 0 || c.pctPresupuestoUsado > 100,
        barColor: c.saldoPresupuesto < 0 || c.pctPresupuestoUsado > 100 ? '#DC2626' : '#38BDF8'
      }));

    const themeMap = new Map();
    for (const c of budgetedCohorts) {
      const tName = c.tematica || 'Otros';
      const cur = themeMap.get(tName) || {
        tematica: tName,
        shortLabel: TEMATICAS_SHORT[tName] || tName,
        color: c.tematicaColor || '#4B90EB',
        utilizado: 0,
        presupuesto: 0
      };
      cur.utilizado += c.gastoMeta;
      cur.presupuesto += c.presupuestoAsignado;
      themeMap.set(tName, cur);
    }
    const byTheme = Array.from(themeMap.values()).sort((a, b) => b.utilizado - a.utilizado);

    const pieData = [
      { name: 'Ejecutado con techo', value: Math.round(Math.min(utilizadoConTecho, totalAsignado)) },
      { name: 'Saldo Disponible', value: Math.max(0, Math.round(saldoNeto)) }
    ];

    return {
      budgetedCohorts,
      totalAsignado,
      totalUtilizado,
      saldoNeto,
      pctUtilizado,
      overBudgetList,
      excessAmount: budget.excess,
      withoutBudget: budget.withoutBudget.length,
      unbudgetedSpend: budget.unbudgetedSpend,
      executionChart,
      byTheme,
      pieData
    };
  }, [cohorts]);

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
      render: r => (
        <div className="max-w-[230px] truncate" title={r.programa}>
          {r.programa}
        </div>
      )
    },
    {
      key: 'presupuestoAsignado',
      header: 'Presupuesto',
      align: 'right',
      mono: true,
      render: r => (r.tienePresupuestoExplicito ? formatCurrency(r.presupuestoAsignado, 2) : 'No definido')
    },
    {
      key: 'gastoMeta',
      header: 'Importe Utilizado',
      align: 'right',
      mono: true,
      isMeta: true,
      render: r => {
        const st = getBudgetStatus(r.pctPresupuestoUsado, r.saldoPresupuesto);
        return (
          <strong className={st.over ? 'text-[#F87171]' : 'text-white'}>
            {formatCurrency(r.gastoMeta, 2)}
          </strong>
        );
      }
    },
    {
      key: 'saldoPresupuesto',
      header: 'Saldo con techo',
      exportValue: r => r.tienePresupuestoExplicito ? r.saldoPresupuesto : null,
      align: 'right',
      mono: true,
      render: r => {
        if (!r.tienePresupuestoExplicito) return <span className="text-slate-400">—</span>;
        return (
          <span className={r.saldoPresupuesto < 0 ? 'text-[#F87171] font-bold' : 'text-[#34D399] font-semibold'}>
            {formatCurrency(r.saldoPresupuesto, 2)}
          </span>
        );
      }
    },
    {
      key: 'pctPresupuestoUsado',
      header: '% Utilizado',
      exportValue: r => r.tienePresupuestoExplicito ? r.pctPresupuestoUsado : null,
      align: 'right',
      mono: true,
      render: r => {
        if (!r.tienePresupuestoExplicito) return <span className="text-slate-400">—</span>;
        const pct = r.pctPresupuestoUsado;
        const over = pct > 100 || r.saldoPresupuesto < 0;
        return (
          <div className="flex items-center justify-end gap-2">
            <div className="w-14 h-2 bg-[#121A36]/85 rounded-full overflow-hidden hidden sm:block">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.min(100, pct)}%`,
                  backgroundColor: over ? '#DC2626' : '#38BDF8'
                }}
              />
            </div>
            <span className={over ? 'text-[#F87171] font-bold' : ''}>{formatPct(pct, 1)}</span>
          </div>
        );
      }
    },
    {
      key: 'estadoPresupuesto',
      header: 'Estado',
      align: 'center',
      render: r => {
        const st = r.estadoPresupuesto;
        const cls =
          st === 'Sobregiro'
            ? 'bg-red-950/60 text-[#F87171] border border-red-500/40'
            : st === 'Ejecución Alta'
            ? 'bg-sky-950/60 text-[#22D3EE] border border-sky-500/30'
            : st === 'En Rango'
            ? 'bg-emerald-950/60 text-[#34D399] border border-emerald-500/30'
            : 'bg-slate-800 text-slate-300';
        return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cls}`}>{st}</span>;
      }
    }
  ];

  return (
    <div className="h-full flex flex-col gap-2 min-h-0">
      {/* Fila 1: Conmutador Vista Gráfica / Tabla */}
      <div className="shrink-0 flex items-center justify-between gap-2">
        <div className="text-[11px] text-slate-300 font-medium">
          Control Presupuestal: <strong className="text-[#22D3EE]">● En rango</strong> · <strong className="text-[#F87171]">● Sobrepasado (&gt;100% en Rojo)</strong>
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
            <span>Tabla Control ({control.budgetedCohorts.length})</span>
          </button>
        </div>
      </div>

      <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <div className="px-3 py-2.5" style={kpiGlowStyle('#38BDF8')}>
          <div className="text-[10px] font-semibold uppercase text-[#94A3B8] truncate">Presupuesto Asignado</div>
          <div className="mt-0.5 text-sm xl:text-base font-bold font-mono-num text-white whitespace-nowrap" style={{ textShadow: '0 0 16px rgba(255, 255, 255, 0.15)' }}>
            {formatCurrency(control.totalAsignado, 0)}
          </div>
        </div>
        <div className="px-3 py-2.5" style={kpiGlowStyle('#60A5FA')}>
          <div className="text-[10px] font-semibold uppercase text-[#93C5FD] truncate">Importe Utilizado</div>
          <div className="mt-0.5 text-sm xl:text-base font-bold font-mono-num text-white whitespace-nowrap" style={{ textShadow: '0 0 16px rgba(255, 255, 255, 0.15)' }}>
            {formatCurrency(control.totalUtilizado, 0)}
          </div>
        </div>
        <div className="px-3 py-2.5" style={kpiGlowStyle(control.saldoNeto < 0 ? '#F87171' : '#34D399')}>
          <div className="text-[10px] font-semibold uppercase text-[#94A3B8] truncate">Saldo con techo</div>
          <div className={`mt-0.5 text-sm xl:text-base font-bold font-mono-num whitespace-nowrap ${control.saldoNeto < 0 ? 'text-[#F87171]' : 'text-[#34D399]'}`}>
            {control.totalAsignado > 0 ? formatCurrency(control.saldoNeto, 0) : '—'}
          </div>
        </div>
        <div className="px-3 py-2.5" style={kpiGlowStyle('#818CF8')}>
          <div className="text-[10px] font-semibold uppercase text-[#94A3B8] truncate">% Ejecutado con techo</div>
          <div className="mt-0.5 text-sm xl:text-base font-bold font-mono-num text-white whitespace-nowrap">
            <span className={control.pctUtilizado > 100 ? 'text-[#F87171]' : ''}>
              {control.pctUtilizado === null ? '—' : formatPct(control.pctUtilizado, 1)}
            </span>
          </div>
        </div>
        <div className="px-3 py-2.5" style={kpiGlowStyle('#F87171')}>
          <div className="text-[10px] font-bold uppercase text-[#F87171] truncate">Sobregiros (Rojo)</div>
          <div className="mt-0.5 text-[13px] xl:text-sm font-bold font-mono-num text-[#F87171] whitespace-nowrap">
            {control.overBudgetList.length} ({formatCompactCurrency(control.excessAmount)})
          </div>
        </div>
        <div className="px-3 py-2.5" style={kpiGlowStyle('#2DD4BF')}>
          <div className="text-[10px] font-semibold uppercase text-[#94A3B8] truncate">Gasto sin presupuesto</div>
          <div className="mt-0.5 text-[13px] xl:text-sm font-bold font-mono-num text-white whitespace-nowrap">
            {control.withoutBudget} ed. · {formatCompactCurrency(control.unbudgetedSpend)}
          </div>
        </div>
      </div>

      {subView === 'charts' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-2 gap-2.5">
          {/* Arriba Izquierda: Termómetro % Ejecución con límite 100% */}
          <div className="lg:col-span-8 dashboard-card p-3 flex flex-col min-h-0">
            <div className="flex items-center justify-between gap-2 mb-1 shrink-0">
              <h3 className="text-xs font-bold text-white">
                Termómetro de Ejecución Presupuestal (% sobre Límite 100%)
              </h3>
              <div className="flex items-center gap-2.5 text-[10px] font-semibold">
                <span className="text-[#F87171]">■ Sobrepasado (&gt;100%)</span>
                <span className="text-[#22D3EE]">■ En presupuesto</span>
              </div>
            </div>
            <div className="flex-1 min-h-[130px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={control.executionChart} margin={{ top: 8, right: 8, left: 16, bottom: 22 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.10)" vertical={false} />
                  <XAxis dataKey="cod" tick={{ fontSize: 9, fill: '#CBD5E1' }} angle={-25} textAnchor="end" height={40} />
                  <YAxis tickFormatter={v => `${v}%`} tick={{ fontSize: 10, fill: '#CBD5E1' }} width={44} />
                  <Tooltip
                    formatter={(v, _n, item) => [
                      `${Number(v).toFixed(1)}% (${formatCurrency(item.payload.utilizado, 0)} / ${formatCurrency(item.payload.presupuesto, 0)})`,
                      item.payload.cod
                    ]}
                    contentStyle={{ backgroundColor: '#0B1124', borderColor: '#38BDF8', borderRadius: '8px', color: '#FFFFFF', fontSize: '11px' }}
                    itemStyle={{ color: '#FFFFFF', fontWeight: 700 }}
                    labelStyle={{ color: '#38BDF8', fontWeight: 700 }}
                  />
                  <ReferenceLine y={100} stroke="#DC2626" strokeDasharray="4 4" strokeWidth={1.5} />
                  <Bar dataKey="pctUsado" name="% Ejecutado" radius={[4, 4, 0, 0]} barSize={20} isAnimationActive={false}>
                    {control.executionChart.map((entry, idx) => (
                      <Cell key={idx} fill={entry.barColor} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Derecha completa: Donut + Sobregiros en Rojo */}
          <div className="lg:col-span-4 lg:row-span-2 dashboard-card p-3 flex flex-col justify-between min-h-0">
            <div className="shrink-0">
              <h3 className="text-xs font-bold text-white">Balance Global de Ejecución</h3>
              <p className="text-[11px] text-slate-300">Utilizado vs. Saldo disponible</p>
            </div>

            <div className="flex-1 min-h-[135px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={control.pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={42}
                    outerRadius={62}
                    paddingAngle={3}
                    dataKey="value"
                    isAnimationActive={false}
                  >
                    {control.pieData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={v => formatCurrency(v, 0)}
                    contentStyle={{ backgroundColor: '#0B1124', borderColor: '#38BDF8', borderRadius: '8px', color: '#FFFFFF', fontSize: '11px' }}
                    itemStyle={{ color: '#FFFFFF', fontWeight: 700 }}
                    labelStyle={{ color: '#38BDF8', fontWeight: 700 }}
                  />
                  <Legend wrapperStyle={{ fontSize: '10px', color: '#CBD5E1' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="border-t border-white/[0.06] pt-2 shrink-0">
              <div className="text-[11px] font-bold text-[#F87171] mb-1">
                Principales Sobregiros (Rojo):
              </div>
              <div className="space-y-1">
                {control.overBudgetList.length === 0 ? (
                  <p className="text-xs text-slate-400">Sin sobregiros.</p>
                ) : (
                  control.overBudgetList.slice(0, 5).map(item => (
                    <div key={item.codificacion} className="flex items-center justify-between gap-1.5 text-[10px] bg-[#121A36]/85 px-2 py-1 rounded-md border border-red-500/35">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <ThemeBadge tematica={item.tematica} color={item.tematicaColor} />
                        <span className="font-mono-num font-bold text-white truncate">{item.codificacion}</span>
                      </div>
                      <span className="font-mono-num text-[#F87171] font-bold shrink-0">
                        {formatCurrency(item.saldoPresupuesto, 0)} ({formatPct(item.pctPresupuestoUsado, 0)})
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Abajo Izquierda: Inversión por Temática */}
          <div className="lg:col-span-8 dashboard-card p-3 flex flex-col min-h-0">
            <h3 className="text-xs font-bold text-white shrink-0">
              Inversión Ejecutada por Temática de Producto
            </h3>
            <div className="flex-1 min-h-[130px] mt-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={control.byTheme} margin={{ top: 6, right: 8, left: 0, bottom: 26 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.10)" vertical={false} />
                  <XAxis dataKey="shortLabel" tick={{ fontSize: 9, fill: '#CBD5E1', fontWeight: 600 }} interval={0} angle={-18} textAnchor="end" height={42} />
                  <YAxis tickFormatter={v => formatCompactCurrency(v)} tick={{ fontSize: 10, fill: '#CBD5E1' }} width={52} />
                  <Tooltip
                    formatter={v => formatCurrency(v, 2)}
                    contentStyle={{ backgroundColor: '#0B1124', borderColor: '#38BDF8', borderRadius: '8px', color: '#FFFFFF', fontSize: '11px' }}
                    itemStyle={{ color: '#FFFFFF', fontWeight: 700 }}
                    labelStyle={{ color: '#38BDF8', fontWeight: 700 }}
                  />
                  <Bar dataKey="utilizado" name="Importe Utilizado (S/)" fill="#38BDF8" radius={[4, 4, 0, 0]} barSize={22} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      ) : (
        <DataTable
          title="Control Presupuestal Detallado por Programa"
          subtitle="Programas en sobregiro resaltados automáticamente en rojo"
          columns={columns}
          rows={control.budgetedCohorts}
          defaultSortKey="gastoMeta"
          exportFilename="control-inversion-meta-pucp"
          fillHeight
        />
      )}
    </div>
  );
}
