import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Table2,
  Search,
  RotateCcw,
  Wallet,
  DollarSign,
  ShieldCheck,
  Gauge,
  AlertTriangle,
  Layers,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Flame,
  TrendingUp
} from 'lucide-react';
import DataTable from './DataTable.jsx';
import ThemeBadge from './ThemeBadge.jsx';
import ContosoKpiCard from './ContosoKpiCard.jsx';
import {
  formatCurrency,
  formatCompactCurrency,
  formatPct,
  formatRoas,
  TEMATICAS_SHORT,
  TEMATICAS_COLORS,
  getBudgetStatus
} from '../utils/formatters.js';
import { budgetMetrics, hasComparableReturn } from '../utils/dashboardMetrics.js';

const SEM_PAGE_CAPACITY = 12;

function getPresupuestoBadge(c) {
  if (!c.tienePresupuestoExplicito) {
    return {
      key: 'without_budget',
      label: 'Sin techo',
      tableLabel: 'Sin techo',
      barColor: '#64748B',
      textColor: 'text-slate-300',
      pillCls: 'bg-slate-800/80 text-slate-300 border-white/10'
    };
  }
  if (c.estadoPresupuesto === 'Sobregiro' || c.saldoPresupuesto < 0 || c.pctPresupuestoUsado > 100) {
    return {
      key: 'over_budget',
      label: 'Excedido',
      tableLabel: 'Excedido',
      barColor: '#EF4444',
      textColor: 'text-[#F87171]',
      pillCls: 'bg-red-500/15 text-[#F87171] border-red-400/40'
    };
  }
  if (c.estadoPresupuesto === 'Ejecución Alta' || c.pctPresupuestoUsado >= 85) {
    return {
      key: 'high_exec',
      label: 'En límite',
      tableLabel: 'En límite',
      barColor: '#F59E0B',
      textColor: 'text-[#FBBF24]',
      pillCls: 'bg-amber-500/15 text-[#FBBF24] border-amber-400/40'
    };
  }
  return {
    key: 'in_range',
    label: 'En rango',
    tableLabel: 'Dentro del límite',
    barColor: '#10B981',
    textColor: 'text-[#34D399]',
    pillCls: 'bg-emerald-500/15 text-[#34D399] border-emerald-400/35'
  };
}

export default function InvestmentControlView({
  cohorts = [],
  allCohorts = [],
  catalogs = {},
  filters = {},
  setFilters,
  onResetFilters,
  onSelectProduct
}) {
  const [subView, setSubView] = useState('charts');
  const [semScope, setSemScope] = useState('all'); // 'all' | 'over_budget' | 'high_exec' | 'in_range' | 'without_budget'
  const [semPage, setSemPage] = useState(1);
  const [selectedTematica, setSelectedTematica] = useState('');

  const control = useMemo(() => {
    const budgetedCohorts = cohorts.filter(c => c.tienePresupuestoExplicito || c.gastoMeta > 0);
    const budget = budgetMetrics(cohorts);
    const { total: totalAsignado, spent: utilizadoConTecho, execution: pctUtilizado } = budget;
    const totalUtilizado = utilizadoConTecho + budget.unbudgetedSpend;
    const saldoNeto = totalAsignado - utilizadoConTecho;

    const overBudgetList = [...budget.overBudget].sort((a, b) => a.saldoPresupuesto - b.saldoPresupuesto);
    const assignedList = budgetedCohorts.filter(c => c.tienePresupuestoExplicito);
    const highExecList = assignedList.filter(c => c.saldoPresupuesto >= 0 && c.pctPresupuestoUsado >= 85);
    const inRangeList = assignedList.filter(c => c.saldoPresupuesto >= 0 && c.pctPresupuestoUsado < 85);
    const withoutBudgetList = budgetedCohorts.filter(c => !c.tienePresupuestoExplicito && c.gastoMeta > 0);

    const withinBudgetCount = assignedList.length - overBudgetList.length;
    const efficiencyPct = assignedList.length > 0 ? (withinBudgetCount / assignedList.length) * 100 : 100;

    // Agrupar por temática (usando todos los cohortes que cumplen los filtros superiores)
    const themeMap = new Map();
    for (const c of budgetedCohorts) {
      const tName = c.tematica || 'Otros';
      const cur = themeMap.get(tName) || {
        tematica: tName,
        shortLabel: TEMATICAS_SHORT[tName] || tName,
        color: c.tematicaColor || TEMATICAS_COLORS[tName] || '#4B90EB',
        utilizado: 0,
        presupuesto: 0,
        overCount: 0,
        items: []
      };
      cur.utilizado += c.gastoMeta;
      cur.presupuesto += c.presupuestoAsignado;
      if (c.tienePresupuestoExplicito && c.saldoPresupuesto < 0) cur.overCount += 1;
      cur.items.push(c);
      themeMap.set(tName, cur);
    }

    const byTheme = Array.from(themeMap.values())
      .map(t => ({
        ...t,
        items: [...t.items].sort((a, b) => {
          const aOver = a.tienePresupuestoExplicito && a.saldoPresupuesto < 0;
          const bOver = b.tienePresupuestoExplicito && b.saldoPresupuesto < 0;
          if (aOver !== bOver) return aOver ? -1 : 1;
          return b.gastoMeta - a.gastoMeta;
        })
      }))
      .sort((a, b) => b.utilizado - a.utilizado);

    // Semáforo ordenado: primero sobregiros (mayor exceso), luego en límite, luego en rango, luego sin techo
    const rankOrder = { over_budget: 0, high_exec: 1, in_range: 2, without_budget: 3 };
    const semaphoreAll = [...budgetedCohorts].sort((a, b) => {
      const ra = rankOrder[getPresupuestoBadge(a).key];
      const rb = rankOrder[getPresupuestoBadge(b).key];
      if (ra !== rb) return ra - rb;
      if (ra === 0) return a.saldoPresupuesto - b.saldoPresupuesto;
      return b.pctPresupuestoUsado - a.pctPresupuestoUsado || b.gastoMeta - a.gastoMeta;
    });

    // Oportunidades para escalar: ROAS >= 10x y presupuesto aún con margen (<85% usado)
    const sourceForAlerts = budgetedCohorts.length ? budgetedCohorts : allCohorts;
    const scaleOpportunities = sourceForAlerts
      .filter(
        c =>
          c.tienePresupuestoExplicito &&
          c.saldoPresupuesto > 0 &&
          c.pctPresupuestoUsado < 85 &&
          hasComparableReturn(c) &&
          c.roas >= 10
      )
      .sort((a, b) => b.roas - a.roas)
      .slice(0, 3);

    // Alertas críticas: primero sobregiros ordenados por mayor exceso, luego alto gasto con bajo retorno (<10x)
    const lowReturnHighSpend = sourceForAlerts
      .filter(c => c.gastoMeta > 0 && hasComparableReturn(c) && c.roas < 10 && !(c.tienePresupuestoExplicito && c.saldoPresupuesto < 0))
      .sort((a, b) => b.gastoMeta - a.gastoMeta);
    const criticalList = [...overBudgetList, ...lowReturnHighSpend].slice(0, 3);

    return {
      budgetedCohorts,
      totalAsignado,
      utilizadoConTecho,
      totalUtilizado,
      saldoNeto,
      pctUtilizado,
      withBudgetCount: assignedList.length,
      withinBudgetCount,
      efficiencyPct,
      overBudgetList,
      highExecList,
      inRangeList,
      withoutBudgetList,
      excessAmount: budget.excess,
      withoutBudget: budget.withoutBudget.length,
      unbudgetedSpend: budget.unbudgetedSpend,
      byTheme,
      semaphoreAll,
      criticalList,
      scaleOpportunities
    };
  }, [cohorts, allCohorts]);

  // Sincronizar temática seleccionada abajo
  useEffect(() => {
    if (!control.byTheme.length) {
      setSelectedTematica('');
      return;
    }
    const exists = control.byTheme.some(t => t.tematica === selectedTematica);
    if (!exists) {
      setSelectedTematica(control.byTheme[0].tematica);
    }
  }, [control.byTheme, selectedTematica]);

  const effectiveSemScope = filters.budgetScope && filters.budgetScope !== 'all' ? filters.budgetScope : semScope;

  const semItems = useMemo(() => {
    if (effectiveSemScope === 'all') return control.semaphoreAll;
    return control.semaphoreAll.filter(c => getPresupuestoBadge(c).key === effectiveSemScope);
  }, [control.semaphoreAll, effectiveSemScope]);

  const semTotalPages = Math.max(1, Math.ceil(semItems.length / SEM_PAGE_CAPACITY));
  const safeSemPage = Math.min(semPage, semTotalPages);
  const semPageItems = semItems.slice((safeSemPage - 1) * SEM_PAGE_CAPACITY, safeSemPage * SEM_PAGE_CAPACITY);

  const activeThemeObj =
    control.byTheme.find(t => t.tematica === selectedTematica) || control.byTheme[0] || null;

  const handleSemPill = nextKey => {
    setSemScope(nextKey);
    setSemPage(1);
    if (setFilters) {
      setFilters(prev => ({ ...prev, budgetScope: nextKey }));
    }
  };

  const hasActiveFilter =
    Boolean(filters.search?.trim()) ||
    (filters.tipo && filters.tipo !== 'ALL') ||
    (filters.ciclo && filters.ciclo !== 'ALL') ||
    (filters.budgetScope && filters.budgetScope !== 'all');

  const selectCls =
    'text-[11px] py-1 px-2 rounded-lg border border-white/[0.12] bg-[#0F1733]/90 text-[#F1F5F9] focus:outline-none focus:border-[#38BDF8] cursor-pointer min-w-0';

  const columns = [
    {
      key: 'codificacion',
      header: 'Código',
      mono: true,
      render: r => (
        <button
          type="button"
          onClick={() => onSelectProduct?.(r.codificacion)}
          className="font-bold text-sky-300 hover:underline cursor-pointer"
        >
          {r.codificacion}
        </button>
      )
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
      exportValue: r => (r.tienePresupuestoExplicito ? r.saldoPresupuesto : null),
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
      exportValue: r => (r.tienePresupuestoExplicito ? r.pctPresupuestoUsado : null),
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
        const badge = getPresupuestoBadge(r);
        return (
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.pillCls}`}>
            {badge.tableLabel}
          </span>
        );
      }
    }
  ];

  return (
    <div className="h-full flex flex-col gap-2 min-h-0 overflow-hidden">
      {/* 1. Barra horizontal superior de filtros (sin Temática) + conmutador Gráfica / Tabla */}
      <div className="shrink-0 dashboard-card px-2.5 py-1.5 flex flex-wrap xl:flex-nowrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 min-w-0 flex-1">
          <div className="relative w-[170px] shrink-0">
            <Search className="w-3 h-3 text-[#94A3B8] absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search || ''}
              onChange={e => {
                setFilters?.(prev => ({ ...prev, search: e.target.value }));
                setSemPage(1);
              }}
              placeholder="Buscar código o curso..."
              className="w-full pl-6 pr-2 py-1 text-[11px] bg-[#0F1733]/90 border border-white/[0.12] rounded-lg text-[#F1F5F9] placeholder:text-[#94A3B8]/70 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          <select
            value={filters.tipo || 'ALL'}
            onChange={e => {
              setFilters?.(prev => ({ ...prev, tipo: e.target.value }));
              setSemPage(1);
            }}
            className={`${selectCls} max-w-[140px]`}
            title="Filtrar por tipo de programa"
          >
            <option value="ALL">Todos los tipos</option>
            {(catalogs.tipos || []).map(t => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={filters.ciclo || 'ALL'}
            onChange={e => {
              setFilters?.(prev => ({ ...prev, ciclo: e.target.value }));
              setSemPage(1);
            }}
            className={`${selectCls} max-w-[125px]`}
            title="Filtrar por ciclo lectivo"
          >
            <option value="ALL">Todos los ciclos</option>
            {(catalogs.ciclos || []).map(c => (
              <option key={c} value={c}>
                Ciclo {c}
              </option>
            ))}
          </select>

          <select
            value={filters.budgetScope || 'all'}
            onChange={e => handleSemPill(e.target.value)}
            className={`${selectCls} max-w-[165px]`}
            title="Filtrar por estado presupuestal"
          >
            <option value="all">Todos los estados</option>
            <option value="over_budget">Sobregiro (&gt;100%)</option>
            <option value="high_exec">En límite (85–100%)</option>
            <option value="in_range">En rango (&lt;85%)</option>
            <option value="without_budget">Sin techo asignado</option>
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                onResetFilters?.();
                setSemScope('all');
                setSemPage(1);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#212C67] hover:btn-glow-primary text-[11px] font-semibold text-white transition cursor-pointer shrink-0"
              title="Restablecer filtros"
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
            <span>Gráfica</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('table')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
              subView === 'table' ? 'btn-glow-primary text-white' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Tabla ({control.budgetedCohorts.length})</span>
          </button>
        </div>
      </div>

      {/* 2. Fila de 6 Tarjetas KPI Glass/Neon */}
      <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <ContosoKpiCard
          title="Presupuesto"
          value={formatCurrency(control.totalAsignado, 0)}
          subLabel={`${control.withBudgetCount} ed. con techo`}
          subColor="#93C5FD"
          icon={Wallet}
          sparkColor="#38BDF8"
          accentBorderColor="#38BDF8"
        />

        <ContosoKpiCard
          title="Utilizado"
          value={formatCurrency(control.totalUtilizado, 0)}
          subLabel="Meta Ads acum."
          subColor="#93C5FD"
          icon={DollarSign}
          sparkColor="#60A5FA"
          accentBorderColor="#60A5FA"
        />

        <ContosoKpiCard
          title="Saldo Techo"
          value={control.totalAsignado > 0 ? formatCurrency(control.saldoNeto, 0) : '—'}
          subLabel={control.saldoNeto < 0 ? 'Saldo excedido' : 'Disponible neto'}
          subColor={control.saldoNeto < 0 ? '#F87171' : '#34D399'}
          icon={ShieldCheck}
          sparkColor={control.saldoNeto < 0 ? '#F87171' : '#34D399'}
          accentBorderColor={control.saldoNeto < 0 ? '#F87171' : '#34D399'}
        />

        <ContosoKpiCard
          title="% Ejecutado"
          value={control.pctUtilizado === null ? '—' : formatPct(control.pctUtilizado, 1)}
          subLabel="Sobre techo"
          subColor={control.pctUtilizado > 100 ? '#F87171' : '#CBD5E1'}
          icon={Gauge}
          sparkColor="#818CF8"
          accentBorderColor="#818CF8"
        />

        <ContosoKpiCard
          title="Sobregiros"
          value={`${control.overBudgetList.length} prog.`}
          subLabel={`-${formatCompactCurrency(control.excessAmount)} exc.`}
          subColor="#F87171"
          icon={AlertTriangle}
          sparkColor="#F87171"
          accentBorderColor="#F87171"
        />

        <ContosoKpiCard
          title="Sin Techo"
          value={`${control.withoutBudget} ed.`}
          subLabel={`${formatCompactCurrency(control.unbudgetedSpend)} gast.`}
          subColor="#5EEAD4"
          icon={Layers}
          sparkColor="#2DD4BF"
          accentBorderColor="#2DD4BF"
        />
      </div>

      {/* 3. Cuerpo Principal sin scroll */}
      {subView === 'charts' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
          {/* Columna Izquierda (8/12): Arriba Semáforo Presupuestal + Abajo Temática y sus Productos */}
          <div className="lg:col-span-8 flex flex-col gap-2 min-h-0 overflow-hidden">
            {/* Arriba: Semáforo Presupuestal con etiquetas, colores y clic → Detalle de Producto */}
            <div className="flex-[1.05] min-h-0 dashboard-card p-2.5 flex flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5 shrink-0">
                <div>
                  <h3 className="text-xs font-bold text-white">
                    Semáforo Presupuestal: {semItems.length} Productos
                  </h3>
                  <p className="text-[0.62rem] text-slate-400">
                    Clic en cualquier producto para abrir su detalle mensual y saldo presupuestal
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex rounded-lg border border-white/[0.08] p-0.5 bg-[#0F1733]/90 text-[0.62rem]">
                    {[
                      { id: 'all', label: `Todos (${control.semaphoreAll.length})` },
                      { id: 'over_budget', label: `Excedido (${control.overBudgetList.length})` },
                      { id: 'high_exec', label: `En límite (${control.highExecList.length})` },
                      { id: 'in_range', label: `En rango (${control.inRangeList.length})` },
                      { id: 'without_budget', label: `Sin techo (${control.withoutBudgetList.length})` }
                    ].map(pill => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => handleSemPill(pill.id)}
                        className={`px-2 py-0.5 rounded font-semibold cursor-pointer transition ${
                          effectiveSemScope === pill.id
                            ? 'btn-glow-primary text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  {semTotalPages > 1 && (
                    <div className="inline-flex items-center gap-1 bg-[#0F1733]/90 border border-white/[0.08] rounded-lg px-1.5 py-0.5 text-[0.65rem] font-semibold text-slate-200">
                      <button
                        type="button"
                        disabled={safeSemPage <= 1}
                        onClick={() => setSemPage(p => Math.max(1, p - 1))}
                        className="p-0.5 rounded hover:bg-white/10 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ChevronLeft className="w-3 h-3" />
                      </button>
                      <span className="font-mono-num">
                        {safeSemPage}/{semTotalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeSemPage >= semTotalPages}
                        onClick={() => setSemPage(p => Math.min(semTotalPages, p + 1))}
                        className="p-0.5 rounded hover:bg-white/10 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {semPageItems.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                  No hay productos en este estado presupuestal.
                </div>
              ) : (
                <div
                  className="flex-1 min-h-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-1.5 overflow-hidden"
                  style={{ gridTemplateRows: `repeat(${Math.max(4, Math.ceil(semPageItems.length / 3))}, minmax(0, 1fr))` }}
                >
                  {semPageItems.map(c => {
                    const badge = getPresupuestoBadge(c);
                    const deltaStr = !c.tienePresupuestoExplicito
                      ? formatCompactCurrency(c.gastoMeta)
                      : c.saldoPresupuesto < 0
                      ? `-${formatCompactCurrency(Math.abs(c.saldoPresupuesto))}`
                      : `+${formatCompactCurrency(c.saldoPresupuesto)}`;

                    return (
                      <button
                        key={c.codificacion}
                        type="button"
                        onClick={() => onSelectProduct?.(c.codificacion)}
                        title={`${c.codificacion} · ${c.programa} · Gastado: ${formatCurrency(c.gastoMeta, 0)} · ${badge.tableLabel}`}
                        className="px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-[#0F1733]/85 hover:bg-[#172855] hover:border-[#38BDF8]/60 text-left transition cursor-pointer flex flex-col justify-center gap-1 group min-w-0"
                      >
                        <div className="flex items-center justify-between gap-1 min-w-0 w-full">
                          <div className="flex items-center gap-1 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: c.tematicaColor || '#4DA8EC' }}
                            />
                            <span className="font-mono-num text-[0.68rem] font-bold text-white truncate group-hover:text-sky-300">
                              {c.codificacion}
                            </span>
                          </div>
                          <span className={`font-mono-num text-[0.62rem] font-bold shrink-0 ${badge.textColor}`}>
                            {c.tienePresupuestoExplicito ? `${Math.round(c.pctPresupuestoUsado)}%` : 's/t'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[0.6rem] font-mono-num w-full">
                          <span className={`font-extrabold px-1.5 py-0.5 rounded border shrink-0 leading-none ${badge.pillCls}`}>
                            {badge.label}
                          </span>
                          <span className={`font-bold whitespace-nowrap ${badge.textColor}`}>{deltaStr}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Abajo Izquierda (misma posición de la imagen): Filtro por Temática y sus Productos */}
            <div className="flex-1 min-h-0 dashboard-card p-2.5 flex flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 shrink-0">
                <div>
                  <h3 className="text-xs font-bold text-white">
                    Filtro por Temática y sus Productos
                  </h3>
                  <p className="text-[0.62rem] text-slate-400">
                    Selecciona una temática para ver sus productos y haz clic en cualquiera para abrir su detalle
                  </p>
                </div>
                {activeThemeObj && (
                  <div className="text-[0.65rem] font-mono-num px-2 py-0.5 rounded-md bg-[#0F1733]/90 border border-white/[0.08] text-slate-200">
                    <span className="font-bold text-white">{activeThemeObj.shortLabel}:</span>{' '}
                    {formatCompactCurrency(activeThemeObj.utilizado)} / {formatCompactCurrency(activeThemeObj.presupuesto)}
                    {activeThemeObj.overCount > 0 && (
                      <span className="text-[#F87171] font-bold ml-1.5">· {activeThemeObj.overCount} excedidos</span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex-1 min-h-0 grid grid-cols-12 gap-2">
                {/* Lista de Temáticas */}
                <div className="col-span-4 lg:col-span-4 flex flex-col justify-start gap-1 overflow-y-auto pr-1 border-r border-white/[0.06]">
                  {control.byTheme.map(t => {
                    const active = activeThemeObj?.tematica === t.tematica;
                    return (
                      <button
                        key={t.tematica}
                        type="button"
                        onClick={() => setSelectedTematica(t.tematica)}
                        className={`w-full px-1.5 py-[2px] rounded-md text-left text-[0.62rem] font-semibold flex items-center justify-between gap-1 transition cursor-pointer ${
                          active
                            ? 'btn-glow-primary text-white'
                            : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                          <span className="truncate">{t.shortLabel}</span>
                        </span>
                        {t.overCount > 0 && (
                          <span className="font-mono-num text-[0.54rem] font-extrabold px-1 rounded-full bg-red-500/20 text-[#F87171] border border-red-400/30 shrink-0">
                            {t.overCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Tabla de Productos de la Temática */}
                <div className="col-span-8 lg:col-span-8 flex flex-col min-h-0 overflow-hidden">
                  <div className="grid grid-cols-[5.8rem_3.7rem_1fr] gap-1 items-center text-[0.56rem] font-bold uppercase text-slate-400 border-b border-white/[0.06] pb-1 mb-0.5 px-1 shrink-0">
                    <span>Producto ({activeThemeObj?.items.length || 0})</span>
                    <span className="text-right">Inversión</span>
                    <span>Estado Presupuesto</span>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-0.5 space-y-0.5">
                    {(activeThemeObj?.items || []).map(c => {
                      const badge = getPresupuestoBadge(c);
                      const pct = c.tienePresupuestoExplicito ? Math.min(100, Math.max(4, c.pctPresupuestoUsado)) : 100;
                      return (
                        <button
                          key={c.codificacion}
                          type="button"
                          onClick={() => onSelectProduct?.(c.codificacion)}
                          title={`${c.codificacion} · ${c.programa} · Clic para ver detalle`}
                          className="w-full grid grid-cols-[5.8rem_3.7rem_1fr] gap-1 items-center px-1 py-0.5 rounded-lg hover:bg-white/[0.05] border border-transparent hover:border-white/[0.08] text-left transition cursor-pointer group"
                        >
                          <div className="min-w-0 flex items-center gap-0.5">
                            <span className="font-mono-num text-[0.65rem] font-bold text-sky-300 group-hover:underline truncate">
                              {c.codificacion}
                            </span>
                          </div>

                          <div className="text-right font-mono-num text-[0.65rem] font-bold text-white whitespace-nowrap">
                            {formatCurrency(c.gastoMeta, 0)}
                          </div>

                          <div className="flex items-center gap-1 min-w-0">
                            <span className={`text-[0.58rem] font-bold w-[3.6rem] shrink-0 truncate ${badge.textColor}`}>
                              {badge.label}
                            </span>
                            <div className="flex-1 h-1.5 bg-[#1E2946] rounded-full overflow-hidden min-w-[1.5rem]">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: badge.barColor
                                }}
                              />
                            </div>
                            <span className="font-mono-num text-[0.58rem] text-slate-300 shrink-0 w-[4.2rem] text-right whitespace-nowrap">
                              {c.tienePresupuestoExplicito
                                ? `${formatCompactCurrency(c.gastoMeta).replace('S/ ', '')}/${formatCompactCurrency(c.presupuestoAsignado).replace('S/ ', '')}`
                                : `${formatCompactCurrency(c.gastoMeta)}`}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Columna Derecha (4/12): Análisis de Inversión (¿Cómo vamos?) */}
          <div className="lg:col-span-4 dashboard-card p-2.5 flex flex-col gap-2 min-h-0 overflow-hidden">
            <div className="shrink-0">
              <h3 className="text-xs font-bold text-white">Análisis de Inversión (¿Cómo vamos?)</h3>
              <p className="text-[0.62rem] text-slate-400">
                Eficiencia presupuestal, alertas críticas y oportunidades de escalamiento
              </p>
            </div>

            {/* Bloque 1: Eficiencia Presupuestal Global */}
            <div
              className="shrink-0 rounded-xl px-3 py-2 flex flex-col gap-1.5"
              style={{
                background: 'radial-gradient(circle at top left, rgba(52, 211, 153, 0.14), rgba(15, 23, 51, 0.92) 72%)',
                border: '1px solid rgba(52, 211, 153, 0.35)'
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[0.65rem] font-medium text-slate-300">Eficiencia Presupuestal</div>
                  <div className="text-lg font-extrabold font-mono-num text-[#34D399] leading-tight">
                    {formatPct(control.efficiencyPct, 0)} En Rango
                  </div>
                </div>
                <div className="text-right text-[10px] font-mono-num text-slate-300">
                  <div>{control.withinBudgetCount} de {control.withBudgetCount}</div>
                  <div className="text-[#94A3B8]">con techo</div>
                </div>
              </div>
              <div className="w-full h-2 bg-[#1E2946] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, control.pctUtilizado || 0)}%`,
                    background: control.pctUtilizado > 100 ? '#EF4444' : 'linear-gradient(90deg, #3B82F6 0%, #22D3EE 100%)'
                  }}
                />
              </div>
              <div className="flex justify-between text-[9.5px] font-mono-num text-slate-300">
                <span>Ejecutado: {formatCompactCurrency(control.utilizadoConTecho)}</span>
                <span className={control.saldoNeto < 0 ? 'text-[#F87171]' : 'text-[#34D399]'}>
                  Saldo: {formatCompactCurrency(control.saldoNeto)}
                </span>
              </div>
            </div>

            {/* Bloque 2: Sobregiros / Invertido sin Retorno (Revisar) */}
            <div
              className="flex-1 min-h-0 rounded-xl p-2.5 flex flex-col overflow-hidden"
              style={{
                background: 'radial-gradient(circle at top left, rgba(248, 113, 113, 0.14), rgba(15, 23, 51, 0.92) 75%)',
                border: '1px solid rgba(248, 113, 113, 0.35)'
              }}
            >
              <div className="shrink-0 mb-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#FCA5A5]">
                  <Flame className="w-3.5 h-3.5 text-[#F87171]" />
                  <span>Sobregiros y Bajo Retorno (Revisar)</span>
                </div>
                <p className="text-[9px] text-slate-300">
                  Productos con presupuesto excedido o alto gasto y ROAS &lt;10x
                </p>
              </div>

              <div className="flex-1 min-h-0 space-y-1 overflow-y-auto pr-0.5">
                {control.criticalList.length === 0 ? (
                  <div className="text-[11px] text-slate-400 py-2">Sin alertas críticas de sobregiro.</div>
                ) : (
                  control.criticalList.map(item => {
                    const isOver = item.tienePresupuestoExplicito && item.saldoPresupuesto < 0;
                    const comp = hasComparableReturn(item);
                    return (
                      <button
                        key={item.codificacion}
                        type="button"
                        onClick={() => onSelectProduct?.(item.codificacion)}
                        className="w-full px-2 py-1.5 rounded-lg bg-[#0B1124]/80 hover:bg-[#162040] border border-red-400/25 text-left transition cursor-pointer flex items-center justify-between gap-1.5 group"
                      >
                        <div className="min-w-0">
                          <div className="font-mono-num text-[10.5px] font-bold text-white group-hover:text-sky-300 truncate">
                            {item.codificacion}
                          </div>
                          <div className="text-[9px] text-slate-400 truncate">
                            Gasto: {formatCompactCurrency(item.gastoMeta)}
                            {comp ? ` · ROAS ${formatRoas(item.roas)}` : ''}
                          </div>
                        </div>
                        <div className="text-right font-mono-num shrink-0">
                          <div className="text-[10.5px] font-extrabold text-[#F87171]">
                            {isOver ? `-${formatCompactCurrency(Math.abs(item.saldoPresupuesto))}` : formatPct(item.pctPresupuestoUsado, 0)}
                          </div>
                          <div className="text-[9px] text-[#FCA5A5]">
                            {isOver ? `${Math.round(item.pctPresupuestoUsado)}% usado` : 'Revisar ROAS'}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Bloque 3: Oportunidades para Escalar (Inversión Eficiente) */}
            <div
              className="flex-1 min-h-0 rounded-xl p-2.5 flex flex-col overflow-hidden"
              style={{
                background: 'radial-gradient(circle at top left, rgba(52, 211, 153, 0.14), rgba(15, 23, 51, 0.92) 75%)',
                border: '1px solid rgba(52, 211, 153, 0.35)'
              }}
            >
              <div className="shrink-0 mb-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#6EE7B7]">
                  <TrendingUp className="w-3.5 h-3.5 text-[#34D399]" />
                  <span>Oportunidades para Escalar</span>
                </div>
                <p className="text-[9px] text-slate-300">
                  Muy rentables (ROAS ≥10x) con saldo presupuestal disponible (&lt;85%)
                </p>
              </div>

              <div className="flex-1 min-h-0 space-y-1 overflow-y-auto pr-0.5">
                {control.scaleOpportunities.length === 0 ? (
                  <div className="text-[11px] text-slate-400 py-2">Sin oportunidades disponibles en el filtro.</div>
                ) : (
                  control.scaleOpportunities.map(item => (
                    <button
                      key={item.codificacion}
                      type="button"
                      onClick={() => onSelectProduct?.(item.codificacion)}
                      className="w-full px-2 py-1.5 rounded-lg bg-[#0B1124]/80 hover:bg-[#162040] border border-emerald-400/25 text-left transition cursor-pointer flex items-center justify-between gap-1.5 group"
                    >
                      <div className="min-w-0">
                        <div className="font-mono-num text-[10.5px] font-bold text-white group-hover:text-sky-300 truncate">
                          {item.codificacion}
                        </div>
                        <div className="text-[9px] text-slate-400 truncate">
                          Usado {Math.round(item.pctPresupuestoUsado)}% · Saldo +{formatCompactCurrency(item.saldoPresupuesto)}
                        </div>
                      </div>
                      <div className="text-right font-mono-num shrink-0">
                        <div className="text-[10.5px] font-extrabold text-[#34D399]">
                          {formatRoas(item.roas)}
                        </div>
                        <div className="text-[9px] text-[#6EE7B7]">Escalar</div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <DataTable
          title="Control presupuestal por edición"
          subtitle="Comparativo entre presupuesto asignado, gasto ejecutado en Meta Ads y saldo disponible."
          columns={columns}
          rows={control.budgetedCohorts}
          defaultSortKey="pctPresupuestoUsado"
          exportFilename="control-inversion-pucp"
          fillHeight
        />
      )}
    </div>
  );
}
