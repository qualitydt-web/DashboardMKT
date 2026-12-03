import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LabelList
} from 'recharts';
import {
  BarChart3,
  Table2,
  Search,
  RotateCcw,
  DollarSign,
  Wallet,
  GraduationCap,
  TrendingUp,
  Target,
  Calendar,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import DataTable from './DataTable.jsx';
import ThemeBadge from './ThemeBadge.jsx';
import ContosoKpiCard from './ContosoKpiCard.jsx';
import useViewportScale from '../utils/useViewportScale.js';
import {
  formatCurrency,
  formatCompactCurrency,
  formatInt,
  formatPct,
  formatRoas,
  TEMATICAS_SHORT,
  getMatriculadosStatus,
  getRoiRoasStatus
} from '../utils/formatters.js';
import { groupProgramCuts, hasComparableReturn, ratio, sumBy } from '../utils/dashboardMetrics.js';

const PAGE_CAPACITY = 36;
const SHORT_MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

function formatShortDate(isoDate) {
  if (!isoDate) return null;
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(isoDate);
  const monthIdx = Number.parseInt(m[2], 10) - 1;
  const day = Number.parseInt(m[3], 10);
  const monthName = SHORT_MONTHS[monthIdx]?.toLowerCase() || m[2];
  return `${day} ${monthName}. ${m[1]}`;
}

function getMonthLabelFromDate(isoDate) {
  if (!isoDate) return null;
  const m = String(isoDate).match(/^(\d{4})-(\d{2})/);
  if (!m) return null;
  const idx = Number.parseInt(m[2], 10) - 1;
  return SHORT_MONTHS[idx] || null;
}

function sortForProfitabilityGrid(list) {
  return [...list].sort((a, b) => {
    const aComp = hasComparableReturn(a);
    const bComp = hasComparableReturn(b);
    if (aComp !== bComp) return aComp ? -1 : 1;
    if (aComp && bComp) {
      const aGreen = a.roas >= 10;
      const bGreen = b.roas >= 10;
      if (aGreen !== bGreen) return aGreen ? -1 : 1;
      if (aGreen) return b.roas - a.roas;
      if ((a.roas > 0) !== (b.roas > 0)) return a.roas > 0 ? -1 : 1;
      if (a.roas > 0 && b.roas > 0) return b.roas - a.roas;
      return b.gastoMeta - a.gastoMeta;
    }
    return b.gastoMeta - a.gastoMeta;
  });
}

export default function ProfitabilityView({
  cohorts = [],
  allCohorts = [],
  monthlySnapshots = [],
  catalogs = {},
  filters = {},
  setFilters,
  onResetFilters
}) {
  const [subView, setSubView] = useState('charts');
  const [gridScope, setGridScope] = useState('comparable'); // 'comparable' | 'green' | 'red' | 'all_editions'
  const [selectedCode, setSelectedCode] = useState('');
  const [chartMetric, setChartMetric] = useState('spend'); // 'spend' | 'enrollments'
  const [page, setPage] = useState(1);

  const stats = useMemo(() => {
    const withMeta = cohorts.filter(hasComparableReturn);
    const totalGastado = sumBy(withMeta, 'gastoMeta');
    const totalIngresoReal = sumBy(withMeta, 'ingresoReal');
    const aporte = withMeta.length ? totalIngresoReal - totalGastado : null;
    const withEnrollments = withMeta.filter(c => c.matriculaRegistrada !== false);
    const totalMat = sumBy(withEnrollments, 'matriculados');
    const ticket = ratio(sumBy(withEnrollments, 'ingresoReal'), totalMat);
    const roas = ratio(totalIngresoReal, totalGastado);
    const roi = totalGastado > 0 && aporte !== null ? (aporte / totalGastado) * 100 : null;

    const greens = withMeta
      .filter(c => c.gastoMeta > 0 && c.roas >= 10)
      .sort((a, b) => b.roas - a.roas);

    const reds = withMeta
      .filter(c => c.gastoMeta > 0 && c.roas < 10)
      .sort((a, b) => {
        if ((a.roas > 0) !== (b.roas > 0)) return a.roas > 0 ? -1 : 1;
        if (a.roas > 0 && b.roas > 0) return b.roas - a.roas;
        return b.gastoMeta - a.gastoMeta;
      });

    const comparableOrdered = [...greens, ...reds];
    const allOrdered = sortForProfitabilityGrid(cohorts);

    const globalPool = (allCohorts.length ? allCohorts : cohorts)
      .filter(hasComparableReturn)
      .sort((a, b) => b.roas - a.roas);
    const globalTotalSpend = sumBy(globalPool, 'gastoMeta');
    const globalTotalRev = sumBy(globalPool, 'ingresoReal');
    const portfolioRoas = ratio(globalTotalRev, globalTotalSpend) ?? roas ?? 0;

    return {
      totalIngresoReal: withMeta.length ? totalIngresoReal : null,
      aporte,
      ticket,
      totalMat,
      roas,
      roi,
      comparableCount: withMeta.length,
      greens,
      reds,
      greensCount: greens.length,
      redsCount: reds.length,
      comparableOrdered,
      allOrdered,
      globalComparableRanked: globalPool,
      portfolioRoas
    };
  }, [cohorts, allCohorts]);

  // Si se filtra por Temática, Tipo, Ciclo o Búsqueda, mostrar TODOS los cursos del grupo filtrado
  const hasNarrowingFilter =
    (filters.tematica && filters.tematica !== 'ALL') ||
    (filters.tipo && filters.tipo !== 'ALL') ||
    (filters.ciclo && filters.ciclo !== 'ALL') ||
    Boolean(filters.search?.trim());

  const effectiveScope = useMemo(() => {
    if (filters.roiScope === 'roi_green') return 'green';
    if (filters.roiScope === 'roi_red') return 'red';
    if (filters.roiScope === 'comparable') return 'comparable';
    if (hasNarrowingFilter && gridScope === 'comparable') return 'all_editions';
    return gridScope;
  }, [filters.roiScope, hasNarrowingFilter, gridScope]);

  const gridItems = useMemo(() => {
    if (effectiveScope === 'green') return stats.greens;
    if (effectiveScope === 'red') return stats.reds;
    if (effectiveScope === 'all_editions') return stats.allOrdered;
    return stats.comparableOrdered;
  }, [effectiveScope, stats]);

  // Mantener seleccionado un producto válido dentro de la lista visible
  useEffect(() => {
    if (!gridItems.length) {
      setSelectedCode('');
      setPage(1);
      return;
    }
    const idx = gridItems.findIndex(c => c.codificacion === selectedCode);
    if (idx === -1) {
      setSelectedCode(gridItems[0].codificacion);
      setPage(1);
    }
  }, [gridItems, selectedCode]);

  const totalPages = Math.max(1, Math.ceil(gridItems.length / PAGE_CAPACITY));
  const safePage = Math.min(page, totalPages);
  const pageItems = gridItems.slice((safePage - 1) * PAGE_CAPACITY, safePage * PAGE_CAPACITY);

  const selectedProduct = useMemo(
    () => gridItems.find(c => c.codificacion === selectedCode) || gridItems[0] || null,
    [gridItems, selectedCode]
  );

  // Serie mensual real del producto seleccionado (solo meses con datos reales)
  const productMonths = useMemo(() => {
    if (!selectedProduct) return [];
    const code = selectedProduct.codificacion;
    const cuts =
      groupProgramCuts(monthlySnapshots.filter(ms => ms.codigoBase === code)).get(code) || [];

    let prevSpend = 0;
    let prevMat = 0;
    const series = [];

    for (const snap of cuts) {
      const hasSpend = snap.gastoRegistrado && Number(snap.gasto) > 0;
      const gastoAcum = hasSpend ? Number(snap.gasto) : prevSpend;
      const gastoMensual = hasSpend
        ? (snap.gastoEsMensual ? Math.round(Number(snap.gasto)) : Math.max(0, Math.round(gastoAcum - prevSpend)))
        : 0;
      if (hasSpend) prevSpend = Math.max(prevSpend, gastoAcum);

      const hasMat = snap.matriculados !== null && snap.matriculados !== undefined;
      const matAcumulada = hasMat ? Number(snap.matriculados) : prevMat;
      const matNuevas = hasMat ? Math.max(0, matAcumulada - prevMat) : 0;
      if (hasMat) prevMat = Math.max(prevMat, matAcumulada);

      const leads = snap.leadsRegistrados ? Number(snap.leads) || 0 : 0;
      const hasRealData = gastoMensual > 0 || matNuevas > 0 || (series.length === 0 && (hasMat || leads > 0));

      if (hasRealData) {
        series.push({
          mesKey: snap.mesKey,
          mes: snap.mesLabel,
          gastoMensual,
          matNuevas,
          matAcumulada,
          leads,
          barColor: getMatriculadosStatus(matAcumulada).color
        });
      }
    }

    // Si el producto no aparece en el libro mensual, mostrar su único registro consolidado en su mes de inicio
    if (series.length === 0 && (selectedProduct.gastoMeta > 0 || selectedProduct.matriculados > 0)) {
      const startMonth = getMonthLabelFromDate(selectedProduct.fechaInicio) || '2026';
      series.push({
        mesKey: 'consolidado',
        mes: startMonth,
        gastoMensual: Math.round(selectedProduct.gastoMeta || 0),
        matNuevas: selectedProduct.matriculados || 0,
        matAcumulada: selectedProduct.matriculados || 0,
        leads: selectedProduct.leadsEfectivos || 0,
        barColor: getMatriculadosStatus(selectedProduct.matriculados).color
      });
    }

    return series;
  }, [selectedProduct, monthlySnapshots]);

  const handleSelectProductCode = code => {
    setSelectedCode(code);
    const idx = gridItems.findIndex(c => c.codificacion === code);
    if (idx !== -1) {
      setPage(Math.floor(idx / PAGE_CAPACITY) + 1);
    }
  };

  const handleScopePill = nextScope => {
    setGridScope(nextScope);
    setPage(1);
    if (!setFilters) return;
    if (nextScope === 'green') setFilters(prev => ({ ...prev, roiScope: 'roi_green' }));
    else if (nextScope === 'red') setFilters(prev => ({ ...prev, roiScope: 'roi_red' }));
    else setFilters(prev => ({ ...prev, roiScope: 'all' }));
  };

  const hasActiveFilter =
    Boolean(filters.search?.trim()) ||
    (filters.tematica && filters.tematica !== 'ALL') ||
    (filters.tipo && filters.tipo !== 'ALL') ||
    (filters.ciclo && filters.ciclo !== 'ALL') ||
    (filters.roiScope && filters.roiScope !== 'all');

  const portfolioRoiSt = getRoiRoasStatus(stats.roas);

  const selectedRank = selectedProduct
    ? stats.globalComparableRanked.findIndex(c => c.codificacion === selectedProduct.codificacion) + 1
    : 0;
  const selectedVsPortfolioPct =
    selectedProduct && hasComparableReturn(selectedProduct) && stats.portfolioRoas > 0
      ? ((selectedProduct.roas - stats.portfolioRoas) / stats.portfolioRoas) * 100
      : null;

  const selComparable = selectedProduct ? hasComparableReturn(selectedProduct) : false;
  const selRoiSt = selectedProduct ? getRoiRoasStatus(selectedProduct.roas) : null;
  const selMatSt = selectedProduct ? getMatriculadosStatus(selectedProduct.matriculados) : null;

  const selectCls =
    'text-[0.71rem] py-1 px-2 rounded-lg border border-white/[0.12] bg-[#0F1733]/90 text-[#F1F5F9] focus:outline-none focus:border-[#38BDF8] cursor-pointer min-w-0';
  const vp = useViewportScale();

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
      render: r =>
        r.ingresoRealRegistrado === false ? '—' : <strong className="text-sky-200">{formatCurrency(r.ingresoReal, 0)}</strong>,
      exportValue: r => (r.ingresoRealRegistrado === false ? null : r.ingresoReal)
    },
    {
      key: 'margenNetoPublicitario',
      header: 'Ingreso menos pauta',
      align: 'right',
      mono: true,
      render: r => (hasComparableReturn(r) ? formatCurrency(r.margenNetoPublicitario, 0) : '—'),
      exportValue: r => (hasComparableReturn(r) ? r.margenNetoPublicitario : null)
    },
    {
      key: 'roas',
      header: 'ROAS ref.',
      exportValue: r => (hasComparableReturn(r) ? r.roas : null),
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
      exportValue: r => (hasComparableReturn(r) ? r.roi : null),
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
    <div className="h-full flex flex-col gap-2 min-h-0 overflow-hidden">
      {/* 1. Barra horizontal superior en una fila + conmutador Vista Gráfica / Tabla */}
      <div className="shrink-0 dashboard-card px-2.5 py-1.5 flex flex-wrap xl:flex-nowrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 min-w-0 flex-1">
          <div className="relative w-[135px] shrink-0">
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
            onChange={e => {
              const val = e.target.value;
              setFilters?.(prev => ({ ...prev, tematica: val }));
              setPage(1);
            }}
            className={`${selectCls} max-w-[9rem]`}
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
            value={selectedProduct?.codificacion || ''}
            onChange={e => handleSelectProductCode(e.target.value)}
            className={`${selectCls} max-w-[10rem] border-[#38BDF8]/40 text-sky-100 font-semibold`}
            title="Producto inspeccionado a la derecha"
          >
            {gridItems.length === 0 ? (
              <option value="">Sin productos</option>
            ) : (
              gridItems.map(c => (
                <option key={c.codificacion} value={c.codificacion}>
                  {c.codificacion} · {hasComparableReturn(c) ? formatRoas(c.roas) : 'Sin cierre'}
                </option>
              ))
            )}
          </select>

          <select
            value={filters.tipo || 'ALL'}
            onChange={e => setFilters?.(prev => ({ ...prev, tipo: e.target.value }))}
            className={`${selectCls} max-w-[7.5rem]`}
            title="Filtrar por tipo de programa"
          >
            <option value="ALL">Todos tipos</option>
            {(catalogs.tipos || []).map(t => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={filters.ciclo || 'ALL'}
            onChange={e => setFilters?.(prev => ({ ...prev, ciclo: e.target.value }))}
            className={`${selectCls} max-w-[7rem]`}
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
            value={filters.roiScope || 'all'}
            onChange={e => setFilters?.(prev => ({ ...prev, roiScope: e.target.value }))}
            className={`${selectCls} max-w-[8.5rem]`}
            title="Filtrar por semáforo ROAS"
          >
            <option value="all">Todos retornos</option>
            <option value="roi_green">Verde (≥ 10x)</option>
            <option value="roi_red">Rojo (&lt; 10x)</option>
            <option value="comparable">Con cierre ROAS</option>
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                onResetFilters?.();
                setGridScope('comparable');
                setPage(1);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#212C67] hover:btn-glow-primary text-[0.71rem] font-semibold text-white transition cursor-pointer shrink-0"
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
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.71rem] font-semibold cursor-pointer transition ${
              subView === 'charts' ? 'btn-glow-primary text-white' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Gráfica</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('table')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.71rem] font-semibold cursor-pointer transition ${
              subView === 'table' ? 'btn-glow-primary text-white' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Tabla ({cohorts.length})</span>
          </button>
        </div>
      </div>

      {/* 2. Fila de 5 Tarjetas KPI agrandadas estilo Glass/Neon */}
      <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <ContosoKpiCard
          title="Ingreso c/ Pauta"
          value={stats.totalIngresoReal === null ? '—' : formatCompactCurrency(stats.totalIngresoReal)}
          subLabel={`${stats.comparableCount} de ${cohorts.length} con cierre`}
          subColor="#93C5FD"
          icon={DollarSign}
          sparkColor="#38BDF8"
          accentBorderColor="#38BDF8"
        />

        <ContosoKpiCard
          title="Ingreso Neto Pauta"
          value={stats.aporte === null ? '—' : formatCompactCurrency(stats.aporte)}
          subLabel="Margen tras Meta Ads"
          subColor="#93C5FD"
          icon={Wallet}
          sparkColor="#60A5FA"
          accentBorderColor="#60A5FA"
        />

        <ContosoKpiCard
          title="Ticket Promedio"
          value={stats.ticket === null ? '—' : formatCurrency(stats.ticket, 2)}
          subLabel={`${formatInt(stats.totalMat)} matrículas`}
          subColor="#CBD5E1"
          icon={GraduationCap}
          sparkColor="#818CF8"
          accentBorderColor="#818CF8"
        />

        <ContosoKpiCard
          title="ROAS Referencial"
          value={stats.roas === null ? '—' : formatRoas(stats.roas)}
          subLabel={`● ${stats.greensCount} ≥10x · ● ${stats.redsCount} <10x`}
          subColor={portfolioRoiSt.level === 'green' ? '#4ADE80' : '#F87171'}
          icon={TrendingUp}
          sparkColor={portfolioRoiSt.level === 'green' ? '#34D399' : '#F87171'}
          accentBorderColor={portfolioRoiSt.level === 'green' ? '#34D399' : '#F87171'}
        />

        <ContosoKpiCard
          title="ROI Publicitario"
          value={stats.roi === null ? '—' : `${stats.roi >= 0 ? '+' : ''}${formatInt(stats.roi)}%`}
          subLabel="Meta: ≥10x (900%)"
          subColor={portfolioRoiSt.level === 'green' ? '#4ADE80' : '#F87171'}
          icon={Target}
          sparkColor={portfolioRoiSt.level === 'green' ? '#2DD4BF' : '#F87171'}
          accentBorderColor={portfolioRoiSt.level === 'green' ? '#2DD4BF' : '#F87171'}
        />
      </div>

      {/* 3. Cuerpo Principal sin scroll */}
      {subView === 'charts' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
          {/* Izquierda: Cuadrícula Completa de Productos con ROAS Verde/Rojo */}
          <div className="lg:col-span-7 dashboard-card p-3 flex flex-col min-h-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 shrink-0">
              <div>
                <h3 className="text-xs font-bold text-white">
                  Semáforo ROAS y ROI: {gridItems.length} Productos
                </h3>
                <p className="text-[0.65rem] text-slate-400">
                  Clic en un curso para sincronizar el filtro y ver su evolución mensual a la derecha
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex rounded-lg border border-white/[0.08] p-0.5 bg-[#0F1733]/90 text-[0.65rem]">
                  {[
                    { id: 'comparable', label: `Con ROAS (${stats.comparableCount})` },
                    { id: 'green', label: `Verde (${stats.greensCount})` },
                    { id: 'red', label: `Rojo (${stats.redsCount})` },
                    { id: 'all_editions', label: `Todos (${cohorts.length})` }
                  ].map(pill => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => handleScopePill(pill.id)}
                      className={`px-2 py-0.5 rounded font-semibold cursor-pointer transition ${
                        effectiveScope === pill.id
                          ? 'btn-glow-primary text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                {totalPages > 1 && (
                  <div className="inline-flex items-center gap-1 bg-[#0F1733]/90 border border-white/[0.08] rounded-lg px-1.5 py-0.5 text-[0.65rem] font-semibold text-slate-200">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage(p => Math.max(1, p - 1))}
                      className="p-0.5 rounded hover:bg-white/10 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-3 h-3" />
                    </button>
                    <span className="font-mono-num">
                      {safePage}/{totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                      className="p-0.5 rounded hover:bg-white/10 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {pageItems.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                No hay productos para los filtros seleccionados.
              </div>
            ) : (
              <div
                className="flex-1 min-h-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5 overflow-hidden"
                style={{ gridTemplateRows: `repeat(${Math.max(5, Math.ceil(pageItems.length / 4))}, minmax(0, 1fr))` }}
              >
                {pageItems.map(c => {
                  const comp = hasComparableReturn(c);
                  const isGreen = comp && c.roas >= 10;
                  const isSelected = selectedProduct?.codificacion === c.codificacion;
                  const roasCompact = comp
                    ? `${c.roas >= 100 ? c.roas.toFixed(0) : c.roas >= 10 ? c.roas.toFixed(1) : c.roas.toFixed(2)}x`
                    : 'Pend.';
                  const roiCompact = comp
                    ? `${c.roi >= 0 ? '+' : ''}${formatInt(c.roi)}%`
                    : 'Sin cierre';

                  return (
                    <button
                      key={c.codificacion}
                      type="button"
                      onClick={() => handleSelectProductCode(c.codificacion)}
                      title={`${c.codificacion} · ${c.programa} · ${c.tematica} · ROAS: ${comp ? formatRoas(c.roas) : 'Sin cierre'} · ROI: ${roiCompact}`}
                      className={`px-2 py-1 rounded-lg border text-left transition cursor-pointer flex flex-col justify-center gap-0.5 min-w-0 overflow-hidden ${
                        isSelected
                          ? 'bg-[#172855] border-[#38BDF8] shadow-[0_0_12px_rgba(56,189,248,0.28)]'
                          : 'bg-[#0F1733]/85 border-white/[0.07] hover:bg-[#162248] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: c.tematicaColor || '#4DA8EC' }}
                          />
                          <span className="font-mono-num text-[0.68rem] font-bold text-white truncate">
                            {c.codificacion}
                          </span>
                        </div>
                        <span
                          className={`font-mono-num text-[0.62rem] font-extrabold px-1 py-0.5 rounded shrink-0 border leading-none ${
                            !comp
                              ? 'bg-slate-800/80 text-slate-400 border-white/10'
                              : isGreen
                              ? 'bg-emerald-500/15 text-[#4ADE80] border-emerald-400/35'
                              : 'bg-red-500/15 text-[#F87171] border-red-400/35'
                          }`}
                        >
                          {roasCompact}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 min-w-0 leading-none">
                        <span className="text-[0.58rem] text-slate-400 truncate">
                          {TEMATICAS_SHORT[c.tematica] || c.tematica}
                        </span>
                        <span
                          className={`font-mono-num text-[0.62rem] font-bold shrink-0 ${
                            !comp ? 'text-slate-500' : isGreen ? 'text-[#34D399]' : 'text-[#F87171]'
                          }`}
                        >
                          {comp ? `ROI ${roiCompact}` : 'Sin cierre'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Derecha: Ficha Detallada del Producto Seleccionado + Barras de Progreso + Evolución Mensual */}
          <div className="lg:col-span-5 dashboard-card p-2.5 flex flex-col gap-1.5 min-h-0 overflow-hidden">
            {!selectedProduct ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                Selecciona un producto para inspeccionar su rentabilidad.
              </div>
            ) : (
              <>
                {/* Cabecera del producto */}
                <div className="shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="font-mono-num text-sm font-extrabold text-white">
                        {selectedProduct.codificacion}
                      </span>
                      <ThemeBadge tematica={selectedProduct.tematica} color={selectedProduct.tematicaColor} />
                    </div>
                    {selectedProduct.fechaInicio && (
                      <span className="inline-flex items-center gap-1 text-[0.65rem] text-slate-400 shrink-0">
                        <Calendar className="w-3 h-3 text-[#38BDF8]" />
                        Inicio {formatShortDate(selectedProduct.fechaInicio)}
                      </span>
                    )}
                  </div>
                  <p className="text-[0.71rem] font-semibold text-slate-200 truncate mt-0.5" title={selectedProduct.programa}>
                    {selectedProduct.programa}
                  </p>
                  <p className="text-[0.62rem] text-slate-400">
                    {selectedProduct.tipo} · Ciclo {selectedProduct.ciclo}
                    {selectedProduct.sesion ? ` · ${selectedProduct.sesion}` : ''}
                  </p>
                </div>

                {/* Bloque destacado ROAS + ROI + Ranking */}
                <div
                  className="shrink-0 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2"
                  style={{
                    background: !selComparable
                      ? 'rgba(15, 23, 51, 0.85)'
                      : selRoiSt.level === 'green'
                      ? 'radial-gradient(circle at top left, rgba(52, 211, 153, 0.16), rgba(15, 23, 51, 0.92) 72%)'
                      : 'radial-gradient(circle at top left, rgba(248, 113, 113, 0.16), rgba(15, 23, 51, 0.92) 72%)',
                    border: `1px solid ${
                      !selComparable
                        ? 'rgba(148, 163, 184, 0.18)'
                        : selRoiSt.level === 'green'
                        ? 'rgba(52, 211, 153, 0.38)'
                        : 'rgba(248, 113, 113, 0.38)'
                    }`
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div>
                      <div className="text-[0.62rem] font-medium text-slate-300">ROAS referencial</div>
                      <div
                        className={`font-mono-num text-lg font-extrabold leading-tight ${
                          !selComparable ? 'text-slate-300' : selRoiSt.text
                        }`}
                      >
                        {selComparable ? formatRoas(selectedProduct.roas) : 'Sin cierre'}
                      </div>
                      <div className="text-[0.6rem] text-slate-300">
                        {selComparable
                          ? `${selectedProduct.roas >= 10 ? 'Sobre' : 'Bajo'} umbral 10x`
                          : 'Aún sin ingreso real'}
                      </div>
                    </div>

                    <div className="border-l border-white/10 pl-3">
                      <div className="text-[0.62rem] font-medium text-slate-300">ROI publicitario</div>
                      <div
                        className={`font-mono-num text-lg font-extrabold leading-tight ${
                          !selComparable ? 'text-slate-300' : selRoiSt.text
                        }`}
                      >
                        {selComparable
                          ? `${selectedProduct.roi >= 0 ? '+' : ''}${formatInt(selectedProduct.roi)}%`
                          : '—'}
                      </div>
                      <div className="text-[0.6rem] text-slate-300">
                        {selComparable ? 'Meta ≥ +900%' : 'Sin cierre'}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[0.71rem] font-bold text-white">
                      {selectedRank > 0
                        ? `Puesto ${selectedRank} de ${stats.globalComparableRanked.length}`
                        : 'Sin ranking'}
                    </div>
                    <div
                      className={`font-mono-num text-[0.65rem] font-semibold ${
                        selectedVsPortfolioPct === null
                          ? 'text-slate-400'
                          : selectedVsPortfolioPct >= 0
                          ? 'text-[#34D399]'
                          : 'text-[#F87171]'
                      }`}
                    >
                      {selectedVsPortfolioPct === null
                        ? `Cartera (${formatRoas(stats.portfolioRoas)})`
                        : `${selectedVsPortfolioPct >= 0 ? '+' : ''}${formatInt(selectedVsPortfolioPct)}% vs. cartera (${formatRoas(stats.portfolioRoas)})`}
                    </div>
                  </div>
                </div>

                {/* Grid 3x2 de métricas del producto */}
                <div className="shrink-0 grid grid-cols-3 gap-1.5">
                  {[
                    {
                      label: 'Inversión Meta',
                      val: formatCurrency(selectedProduct.gastoMeta, 0),
                      sub: `${selectedProduct.cantidadVuelosMeta || 1} campaña(s)`
                    },
                    {
                      label: 'Ingreso real',
                      val: selectedProduct.ingresoRealRegistrado === false ? 'Sin cierre' : formatCompactCurrency(selectedProduct.ingresoReal),
                      sub: `Proy. ${formatCompactCurrency(selectedProduct.ingresoProyectado)}`
                    },
                    {
                      label: 'Margen pauta',
                      val: selComparable ? formatCompactCurrency(selectedProduct.margenNetoPublicitario) : '—',
                      sub: 'Ingreso − Meta'
                    },
                    {
                      label: 'Leads Meta',
                      val: formatInt(selectedProduct.leadsEfectivos),
                      sub: `CPL ${formatCurrency(selectedProduct.cpl, 2)}`
                    },
                    {
                      label: 'Matriculados',
                      val: selectedProduct.matriculaRegistrada === false ? 'Sin dato' : formatInt(selectedProduct.matriculados),
                      sub: `Conv. ${formatPct(selectedProduct.tasaConversion, 1)}`
                    },
                    {
                      label: 'Costo / matríc.',
                      val: selectedProduct.matriculados > 0 ? formatCurrency(selectedProduct.costoPorMatricula, 0) : '—',
                      sub:
                        selectedProduct.matriculados > 0 && selectedProduct.ingresoReal > 0
                          ? `Ticket ${formatCurrency(selectedProduct.ingresoReal / selectedProduct.matriculados, 0)}`
                          : 'Sin ticket'
                    }
                  ].map(item => (
                    <div
                      key={item.label}
                      className="rounded-lg bg-[#0B1229]/85 border border-white/[0.07] px-2 py-1 min-w-0"
                    >
                      <div className="text-[0.58rem] text-slate-400 truncate">{item.label}</div>
                      <div className="font-mono-num text-[0.74rem] font-extrabold text-white truncate">{item.val}</div>
                      <div className="text-[0.56rem] text-slate-400 truncate">{item.sub}</div>
                    </div>
                  ))}
                </div>

                {/* 3 Barras de progreso con colores institucionales */}
                <div className="shrink-0 rounded-xl bg-[#0B1229]/85 border border-white/[0.07] px-2.5 py-1.5 space-y-1.5">
                  {/* Meta de matrícula: usa el color de semáforo de matriculados */}
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[0.62rem] mb-0.5">
                      <span className="font-semibold text-slate-200">Meta de matrícula</span>
                      <span className="font-mono-num text-slate-400 truncate">
                        {selectedProduct.matriculaRegistrada === false ? 'Sin dato' : formatInt(selectedProduct.matriculados)}/{formatInt(selectedProduct.metaMatriculados)} ·{' '}
                        <strong className="text-white">{formatPct(selectedProduct.cumplimientoMetaPct, 0)}</strong>
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#1E2946] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, Math.max(2, selectedProduct.cumplimientoMetaPct || 0))}%`,
                          backgroundColor: selMatSt.color
                        }}
                      />
                    </div>
                  </div>

                  {/* Ingreso vs proyectado */}
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[0.62rem] mb-0.5">
                      <span className="font-semibold text-slate-200">Ingreso vs. proyectado</span>
                      <span className="font-mono-num text-slate-400 truncate">
                        {selectedProduct.ingresoRealRegistrado === false ? 'Sin cierre' : formatCompactCurrency(selectedProduct.ingresoReal)} /{' '}
                        {formatCompactCurrency(selectedProduct.ingresoProyectado)} ·{' '}
                        <strong className="text-white">{formatPct(selectedProduct.cumplimientoProyectadoPct, 0)}</strong>
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#1E2946] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, Math.max(2, selectedProduct.cumplimientoProyectadoPct || 0))}%`,
                          background:
                            selectedProduct.cumplimientoProyectadoPct >= 100
                              ? '#0D9E56'
                              : 'linear-gradient(90deg, #3B82F6 0%, #22D3EE 100%)'
                        }}
                      />
                    </div>
                  </div>

                  {/* Presupuesto Meta utilizado */}
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[0.62rem] mb-0.5">
                      <span className="font-semibold text-slate-200">Presupuesto Meta utilizado</span>
                      <span className="font-mono-num text-slate-400 truncate">
                        {formatCurrency(selectedProduct.gastoMeta, 0)} /{' '}
                        {selectedProduct.tienePresupuestoExplicito ? formatCurrency(selectedProduct.presupuestoAsignado, 0) : 'Sin techo'} ·{' '}
                        <strong className="text-white">
                          {selectedProduct.tienePresupuestoExplicito ? formatPct(selectedProduct.pctPresupuestoUsado, 0) : '—'}
                        </strong>
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#1E2946] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, Math.max(2, selectedProduct.pctPresupuestoUsado || 0))}%`,
                          backgroundColor:
                            selectedProduct.estadoPresupuesto === 'Sobregiro'
                              ? '#EF4444'
                              : selectedProduct.estadoPresupuesto === 'Ejecución Alta'
                              ? '#F59E0B'
                              : '#6366F1'
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Gráfico de barras mensual del producto (solo meses con datos reales) */}
                <div className="flex-1 min-h-[7.5rem] rounded-xl bg-[#0B1229]/85 border border-white/[0.07] px-2.5 py-2 flex flex-col">
                  <div className="flex items-center justify-between gap-2 mb-0.5 shrink-0">
                    <div className="min-w-0">
                      <h4 className="text-[0.71rem] font-bold text-white truncate">
                        {chartMetric === 'spend' ? 'Inversión por Mes' : 'Matrículas por Mes'} ·{' '}
                        <span className="text-[#38BDF8] font-normal">
                          {productMonths.length} {productMonths.length === 1 ? 'mes activo' : 'meses activos'}
                        </span>
                      </h4>
                    </div>
                    <div className="inline-flex rounded-lg border border-white/[0.08] p-0.5 bg-[#121A36] text-[0.62rem] shrink-0">
                      <button
                        type="button"
                        onClick={() => setChartMetric('spend')}
                        className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                          chartMetric === 'spend' ? 'btn-glow-primary text-white' : 'text-slate-300'
                        }`}
                      >
                        Inversión (S/)
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartMetric('enrollments')}
                        className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                          chartMetric === 'enrollments' ? 'btn-glow-primary text-white' : 'text-slate-300'
                        }`}
                      >
                        Matrículas
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 min-h-[5.5rem]">
                    {productMonths.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-[0.71rem] text-slate-400">
                        Sin cortes mensuales registrados para este producto.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={productMonths} margin={{ top: 20, right: 8, left: -10, bottom: 0 }}>
                          <defs>
                            <linearGradient id="prodMonthSpendGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.95" />
                              <stop offset="50%" stopColor="#3B82F6" stopOpacity="0.88" />
                              <stop offset="100%" stopColor="#6366F1" stopOpacity="0.72" />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.10)" vertical={false} />
                          <XAxis
                            dataKey="mes"
                            tick={{ fontSize: vp.tickFont, fill: '#CBD5E1', fontWeight: 600 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            tickFormatter={v =>
                              chartMetric === 'spend'
                                ? v === 0
                                  ? '0'
                                  : v >= 1000
                                  ? `${(v / 1000).toFixed(0)}k`
                                  : String(v)
                                : String(v)
                            }
                            allowDecimals={chartMetric === 'spend'}
                            tick={{ fontSize: vp.smallFont, fill: '#94A3B8' }}
                            axisLine={false}
                            tickLine={false}
                            width={vp.yAxisRightWidth}
                          />
                          <Tooltip
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const row = payload[0].payload;
                              return (
                                <div className="rounded-lg bg-[#0B1124]/95 border border-[#38BDF8]/40 px-2.5 py-1.5 text-[0.71rem] text-white shadow-xl space-y-0.5">
                                  <div className="font-bold text-[#38BDF8]">{row.mes} 2026</div>
                                  <div>
                                    Inversión mes: <span className="font-mono-num font-bold">{formatCurrency(row.gastoMensual, 0)}</span>
                                  </div>
                                  <div>
                                    Matrículas acum.: <span className="font-mono-num font-bold text-[#4ADE80]">{formatInt(row.matAcumulada)}</span>{' '}
                                    <span className="text-slate-300">(+{formatInt(row.matNuevas)} nuevas)</span>
                                  </div>
                                  <div>
                                    Leads corte: <span className="font-mono-num font-semibold">{formatInt(row.leads)}</span>
                                  </div>
                                </div>
                              );
                            }}
                          />
                          <Bar
                            dataKey={chartMetric === 'spend' ? 'gastoMensual' : 'matAcumulada'}
                            radius={[4, 4, 0, 0]}
                            barSize={Math.max(20, Math.round(26 * vp.scale))}
                            isAnimationActive={false}
                          >
                            {productMonths.map((entry, idx) => (
                              <Cell
                                key={idx}
                                fill={chartMetric === 'spend' ? 'url(#prodMonthSpendGrad)' : entry.barColor}
                              />
                            ))}
                            <LabelList
                              dataKey={chartMetric === 'spend' ? 'gastoMensual' : 'matAcumulada'}
                              position="top"
                              formatter={v => (chartMetric === 'spend' ? formatCompactCurrency(v) : formatInt(v))}
                              fill="#E2E8F0"
                              fontSize={vp.smallFont}
                              fontWeight={700}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </>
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
