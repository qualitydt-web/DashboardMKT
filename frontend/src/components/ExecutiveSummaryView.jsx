import React, { useMemo, useState } from 'react';
import {
  Megaphone,
  Users,
  DollarSign,
  GraduationCap,
  TrendingUp,
  ArrowRight,
  ArrowUpRight,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Gauge,
  Wallet,
  X
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import ThemeBadge from './ThemeBadge.jsx';
import ContosoKpiCard from './ContosoKpiCard.jsx';
import {
  formatCurrency,
  formatCompactCurrency,
  formatInt,
  formatPct,
  formatRoas,
  TEMATICAS_COLORS,
  TEMATICAS_SHORT,
  getRoiRoasStatus
} from '../utils/formatters.js';

export default function ExecutiveSummaryView({
  cohorts = [],
  monthlySnapshots = [],
  onNavigate,
  activeTematica = 'ALL',
  onToggleTematica
}) {
  const [themeSort, setThemeSort] = useState({ key: 'ingresoReal', dir: 'desc' });
  const [pinnedMonth, setPinnedMonth] = useState(null);

  const handleSortTheme = key => {
    setThemeSort(prev =>
      prev.key === key
        ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: 'desc' }
    );
  };
  const summary = useMemo(() => {
    const totalLeadsCohortes = cohorts.reduce((acc, c) => acc + c.leadsEfectivos, 0);
    const totalLeadsMetaPuro = cohorts.reduce((acc, c) => acc + c.leadsMeta, 0);
    const totalGastoMeta = cohorts.reduce((acc, c) => acc + c.gastoMeta, 0);
    const totalPresupuesto = cohorts.reduce((acc, c) => acc + c.presupuestoAsignado, 0);
    const totalMatriculados = cohorts.reduce((acc, c) => acc + c.matriculados, 0);
    const totalIngresoReal = cohorts.reduce((acc, c) => acc + c.ingresoReal, 0);
    const totalProyectado = cohorts.reduce((acc, c) => acc + c.ingresoProyectado, 0);

    const effectiveLeads = totalLeadsMetaPuro > 0 ? totalLeadsMetaPuro : totalLeadsCohortes;
    const roas = totalGastoMeta > 0 ? totalIngresoReal / totalGastoMeta : 0;
    const roi = totalGastoMeta > 0 ? ((totalIngresoReal - totalGastoMeta) / totalGastoMeta) * 100 : 0;
    const cpl = effectiveLeads > 0 ? totalGastoMeta / effectiveLeads : 0;
    const cpa = totalMatriculados > 0 ? totalGastoMeta / totalMatriculados : 0;
    const convRate = effectiveLeads > 0 ? (totalMatriculados / effectiveLeads) * 100 : 0;
    const cumpProyectado = totalProyectado > 0 ? (totalIngresoReal / totalProyectado) * 100 : 0;
    const pctPresupUsado = totalPresupuesto > 0 ? (totalGastoMeta / totalPresupuesto) * 100 : 0;

    const themeMap = new Map();
    for (const c of cohorts) {
      const tName = c.tematica || 'Otros';
      const cur = themeMap.get(tName) || {
        tematica: tName,
        shortLabel: TEMATICAS_SHORT[tName] || tName,
        color: c.tematicaColor || TEMATICAS_COLORS[tName] || '#4DA8EC',
        programas: 0,
        leads: 0,
        matriculados: 0,
        gasto: 0,
        ingresoReal: 0
      };
      cur.programas += 1;
      cur.leads += c.leadsEfectivos;
      cur.matriculados += c.matriculados;
      cur.gasto += c.gastoMeta;
      cur.ingresoReal += c.ingresoReal;
      themeMap.set(tName, cur);
    }

    const byTheme = Array.from(themeMap.values())
      .map(t => ({
        ...t,
        roas: t.gasto > 0 ? t.ingresoReal / t.gasto : 0
      }))
      .sort((a, b) => b.ingresoReal - a.ingresoReal);
    const maxThemeIngreso = Math.max(1, ...byTheme.map(t => t.ingresoReal));

    // Serie mensual ejecutiva incremental (los cortes del Excel son acumulados al mes)
    const byProd = new Map();
    for (const m of monthlySnapshots) {
      const prodKey = m.codigoBase || m.nombreCampana;
      const key = m.mesKey || m.mesLabel;
      if (!prodKey || !key) continue;
      if (!byProd.has(prodKey)) byProd.set(prodKey, new Map());
      const prodMonths = byProd.get(prodKey);
      const existing = prodMonths.get(key) || {
        mesKey: key,
        mes: m.mesLabel ? m.mesLabel.slice(0, 3) : key.slice(0, 3),
        mesOrden: m.mesOrden ?? 99,
        leads: 0,
        gasto: 0,
        matriculados: 0
      };
      existing.leads += Number(m.leads) || 0;
      existing.gasto += Number(m.gasto) || 0;
      existing.matriculados += Number(m.matriculados) || 0;
      prodMonths.set(key, existing);
    }

    const monthMap = new Map();
    for (const prodMonths of byProd.values()) {
      const ordered = Array.from(prodMonths.values()).sort((a, b) => a.mesOrden - b.mesOrden);
      let prevLeads = 0;
      let prevGasto = 0;
      let prevMat = 0;
      for (const curSnap of ordered) {
        const dLeads = Math.max(0, curSnap.leads - prevLeads);
        const dGasto = Math.max(0, curSnap.gasto - prevGasto);
        const dMat = Math.max(0, curSnap.matriculados - prevMat);
        prevLeads = Math.max(prevLeads, curSnap.leads);
        prevGasto = Math.max(prevGasto, curSnap.gasto);
        prevMat = Math.max(prevMat, curSnap.matriculados);

        const agg = monthMap.get(curSnap.mesKey) || {
          mesKey: curSnap.mesKey,
          mes: curSnap.mes,
          mesOrden: curSnap.mesOrden,
          leads: 0,
          gasto: 0,
          matriculados: 0
        };
        agg.leads += dLeads;
        agg.gasto += dGasto;
        agg.matriculados += dMat;
        monthMap.set(curSnap.mesKey, agg);
      }
    }
    const monthlyTrend = Array.from(monthMap.values())
      .sort((a, b) => a.mesOrden - b.mesOrden)
      .map(m => ({
        ...m,
        cpl: m.leads > 0 ? Math.round((m.gasto / m.leads) * 100) / 100 : 0,
        gasto: Math.round(m.gasto)
      }));

    // Indicadores de salud de cartera (Router hacia los módulos especialistas)
    const totalPrograms = cohorts.length;
    const matGreenCount = cohorts.filter(c => c.matriculados >= 16).length;
    const matRiskCount = cohorts.filter(c => c.matriculados < 10).length;
    const matGreenPct = totalPrograms > 0 ? (matGreenCount / totalPrograms) * 100 : 0;

    const overBudgetList = cohorts.filter(c => c.estadoPresupuesto === 'Sobregiro');
    const overBudgetExcess = overBudgetList.reduce((acc, c) => acc + Math.abs(c.saldoPresupuesto || 0), 0);

    const activeRoasCohorts = cohorts.filter(c => c.gastoMeta > 0);
    const profitableCount = activeRoasCohorts.filter(c => c.roas >= 10).length;
    const profitablePct = activeRoasCohorts.length > 0 ? (profitableCount / activeRoasCohorts.length) * 100 : 0;

    return {
      effectiveLeads,
      totalGastoMeta,
      totalMatriculados,
      totalIngresoReal,
      roas,
      roi,
      cpl,
      cpa,
      convRate,
      cumpProyectado,
      pctPresupUsado,
      byTheme,
      maxThemeIngreso,
      monthlyTrend,
      totalPrograms,
      matGreenCount,
      matRiskCount,
      matGreenPct,
      overBudgetCount: overBudgetList.length,
      overBudgetExcess,
      profitableCount,
      activeRoasCount: activeRoasCohorts.length,
      profitablePct
    };
  }, [cohorts, monthlySnapshots]);

  const roiStatus = getRoiRoasStatus(summary.roas);

  const sortedThemes = useMemo(() => {
    const mult = themeSort.dir === 'asc' ? 1 : -1;
    return [...summary.byTheme].sort((a, b) => ((a[themeSort.key] || 0) - (b[themeSort.key] || 0)) * mult);
  }, [summary.byTheme, themeSort]);

  const maxThemeMetric = useMemo(() => {
    const key = themeSort.key;
    return Math.max(1e-6, ...sortedThemes.map(t => Number(t[key]) || 0));
  }, [sortedThemes, themeSort.key]);

  const activePinnedMonth = useMemo(() => {
    if (!pinnedMonth) return null;
    return summary.monthlyTrend.find(m => m.mesKey === pinnedMonth.mesKey) || null;
  }, [pinnedMonth, summary.monthlyTrend]);

  const renderSortIcon = key => {
    if (themeSort.key !== key) return <ArrowUpDown className="w-2.5 h-2.5 opacity-45" />;
    return themeSort.dir === 'desc' ? (
      <ArrowDown className="w-2.5 h-2.5 text-[#38BDF8]" />
    ) : (
      <ArrowUp className="w-2.5 h-2.5 text-[#38BDF8]" />
    );
  };

  const barMetricLabels = {
    ingresoReal: 'Ingreso',
    leads: 'Leads',
    matriculados: 'Matrículas',
    gasto: 'Inversión',
    roas: 'ROAS'
  };

  return (
    <div className="h-full flex flex-col gap-2.5 min-h-0">
      {/* Fila 1: 5 KPIs Norte Ejecutivos con drill-down */}
      <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <ContosoKpiCard
          title="Inversión Meta"
          value={formatCompactCurrency(summary.totalGastoMeta)}
          subLabel={`${formatPct(summary.pctPresupUsado, 1)} presup.`}
          subColor={summary.pctPresupUsado > 100 ? '#F87171' : '#4ADE80'}
          icon={Megaphone}
          sparkColor="#38BDF8"
          accentBorderColor="#38BDF8"
          sparkValues={summary.monthlyTrend.map(m => m.gasto)}
          onClick={() => onNavigate('investment')}
          actionHint="Ver detalle en Control de Inversión"
        />

        <ContosoKpiCard
          title="Leads Meta (2026)"
          value={formatInt(summary.effectiveLeads)}
          subLabel={`CPL ${formatCurrency(summary.cpl, 2)}`}
          subColor="#4ADE80"
          icon={Users}
          sparkColor="#60A5FA"
          accentBorderColor="#60A5FA"
          sparkValues={summary.monthlyTrend.map(m => m.leads)}
          onClick={() => onNavigate('acquisition')}
          actionHint="Ver detalle en Campañas"
        />

        <ContosoKpiCard
          title="Matrículas"
          value={formatInt(summary.totalMatriculados)}
          subLabel={`Conv: ${formatPct(summary.convRate, 2)}`}
          extraSubLabel={`CAC: ${formatCurrency(summary.cpa, 0)}`}
          subColor="#4ADE80"
          icon={GraduationCap}
          sparkColor="#818CF8"
          accentBorderColor="#818CF8"
          sparkValues={summary.monthlyTrend.map(m => m.matriculados)}
          onClick={() => onNavigate('semaforo')}
          actionHint="Ver seguimiento en Semáforo"
        />

        <ContosoKpiCard
          title="Ingreso Real"
          value={formatCompactCurrency(summary.totalIngresoReal)}
          subLabel={`${formatPct(summary.cumpProyectado, 1)} vs. proy.`}
          subColor="#93C5FD"
          icon={DollarSign}
          sparkColor="#2DD4BF"
          accentBorderColor="#2DD4BF"
          onClick={() => onNavigate('performance')}
          actionHint="Ver detalle en Productos e Histórico"
        />

        <ContosoKpiCard
          title="ROAS / ROI"
          value={formatRoas(summary.roas)}
          subLabel={`${summary.roi >= 0 ? `+${formatInt(summary.roi)}%` : `${formatInt(summary.roi)}%`} ROI`}
          subColor={roiStatus.level === 'green' ? '#4ADE80' : '#F87171'}
          icon={TrendingUp}
          sparkColor={roiStatus.level === 'green' ? '#34D399' : '#F87171'}
          accentBorderColor={roiStatus.level === 'green' ? '#34D399' : '#F87171'}
          onClick={() => onNavigate('profitability')}
          actionHint="Ver detalle en Rentabilidad (ROI/ROAS)"
        />
      </div>

      {/* Fila 2: Tendencia Mensual + Desempeño por Temática (Izq/Der) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
        {/* Columna Izquierda: Tendencia Mensual Ejecutiva + 3 Tarjetas de Salud de Cartera */}
        <div className="lg:col-span-5 flex flex-col gap-2.5 min-h-0">
          <div className="flex-1 min-h-0 dashboard-card p-3.5 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
              <div>
                <h3 className="card-title">
                  Tendencia Mensual: Inversión vs. Matrículas
                </h3>
                <p className="card-subtitle">
                  Haz clic en un mes para fijar detalle o abrir su Semáforo
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('acquisition')}
                className="text-[11px] font-semibold text-[#4DA8EC] hover:text-[#7DD3FC] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0 transition"
              >
                Campañas <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {activePinnedMonth && (
              <div className="mb-1.5 px-2.5 py-1 rounded-lg bg-[#0C1528] border border-[#38BDF8]/35 flex items-center justify-between gap-2 text-[10.5px] shrink-0">
                <div className="flex items-center gap-2 min-w-0 truncate">
                  <span className="font-bold text-[#38BDF8]">{activePinnedMonth.mes} 2026</span>
                  <span className="text-[#CBD5E1] font-mono-num">
                    {formatCurrency(activePinnedMonth.gasto, 0)} · {formatInt(activePinnedMonth.matriculados)} mat. · {formatInt(activePinnedMonth.leads)} leads
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate('semaforo', activePinnedMonth.mesKey)}
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 text-[#7DD3FC] font-semibold cursor-pointer transition"
                  >
                    Semáforo <ArrowUpRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinnedMonth(null)}
                    className="p-0.5 rounded text-[#94A3B8] hover:text-white hover:bg-white/10 cursor-pointer"
                    title="Quitar selección de mes"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 min-h-[170px]">
              {summary.monthlyTrend.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[#94A3B8]">
                  Sin datos mensuales para el filtro seleccionado.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={summary.monthlyTrend}
                    margin={{ top: 8, right: 6, left: -8, bottom: 0 }}
                    onClick={state => {
                      const row = state?.activePayload?.[0]?.payload;
                      if (row?.mesKey) {
                        setPinnedMonth(prev => (prev?.mesKey === row.mesKey ? null : row));
                      }
                    }}
                    className="cursor-pointer"
                  >
                    <defs>
                      <linearGradient id="spendBarGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.9" />
                        <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.55" />
                      </linearGradient>
                      <linearGradient id="matAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.18" />
                        <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.0" />
                      </linearGradient>
                      <filter id="cyanNeonGlow" x="-20%" y="-20%" width="140%" height="140%">
                        <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor="#22D3EE" floodOpacity="0.75" />
                      </filter>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.08)" vertical={false} />
                    <XAxis dataKey="mes" tick={{ fontSize: 10, fill: '#7C8BA1' }} axisLine={false} tickLine={false} />
                    <YAxis
                      yAxisId="left"
                      tickFormatter={v => (v === 0 ? '0' : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                      tick={{ fontSize: 10, fill: '#7C8BA1' }}
                      axisLine={false}
                      tickLine={false}
                      width={38}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      allowDecimals={false}
                      tick={{ fontSize: 10, fill: '#38BDF8' }}
                      axisLine={false}
                      tickLine={false}
                      width={32}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(56, 189, 248, 0.09)' }}
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload;
                        return (
                          <div className="chart-tooltip px-3 py-2 text-[11px] text-[#E6EBF2] space-y-0.5">
                            <div className="font-semibold text-[#94A3B8]">{label} 2026</div>
                            <div>Inversión: <span className="font-mono-num font-bold">{formatCurrency(row?.gasto || 0, 0)}</span></div>
                            <div>Matrículas: <span className="font-mono-num font-bold text-[#22D3EE]">{formatInt(row?.matriculados || 0)}</span></div>
                            <div>Leads: <span className="font-mono-num font-semibold text-[#CBD5E1]">{formatInt(row?.leads || 0)}</span> · CPL: <span className="font-mono-num font-bold text-[#4ADE80]">{formatCurrency(row?.cpl || 0, 2)}</span></div>
                            <div className="pt-0.5 text-[9.5px] text-[#94A3B8]">Clic para fijar mes e ir a Semáforo</div>
                          </div>
                        );
                      }}
                    />
                    <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: '11px', color: '#94A3B8', paddingTop: 4 }} />
                    <Bar
                      yAxisId="left"
                      dataKey="gasto"
                      name="Inversión (S/)"
                      fill="url(#spendBarGrad)"
                      radius={[4, 4, 0, 0]}
                      barSize={18}
                      isAnimationActive={false}
                    />
                    <Area
                      yAxisId="right"
                      type="monotone"
                      dataKey="matriculados"
                      name="Matrículas"
                      stroke="#22D3EE"
                      strokeWidth={2.5}
                      fill="url(#matAreaGrad)"
                      dot={{ r: 3, fill: '#22D3EE', stroke: '#101A2E', strokeWidth: 1.5 }}
                      activeDot={{ r: 5.5, fill: '#38BDF8', stroke: '#FFFFFF', strokeWidth: 2 }}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* 3 Tarjetas de Salud de Cartera */}
          <div className="shrink-0 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onNavigate('semaforo')}
              className="rounded-[10px] p-2.5 text-left transition-colors duration-150 hover:!bg-[var(--bg-card-hover)] cursor-pointer group flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-card)',
                boxShadow: 'inset 0 2px 0 rgba(52, 211, 153, 0.7)'
              }}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-[#CBD5E1] w-full">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Gauge className="w-3 h-3 text-[#34D399] shrink-0" />
                  <span>Salud Acad.</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#34D399] opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition shrink-0" />
              </div>
              <div className="mt-1 text-base font-semibold font-mono-num text-white">
                {summary.matGreenCount} / {summary.totalPrograms}
              </div>
              <div className="text-[9.5px] text-[#34D399] font-medium whitespace-nowrap">
                {formatPct(summary.matGreenPct, 0)} · {summary.matRiskCount} riesgo
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('investment')}
              className="rounded-[10px] p-2.5 text-left transition-colors duration-150 hover:!bg-[var(--bg-card-hover)] cursor-pointer group flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F87171]"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-card)',
                boxShadow: 'inset 0 2px 0 rgba(248, 113, 113, 0.7)'
              }}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-[#FCA5A5] w-full">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Wallet className="w-3 h-3 text-[#F87171] shrink-0" />
                  <span>Sobregiros</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#F87171] opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition shrink-0" />
              </div>
              <div className="mt-1 text-base font-semibold font-mono-num text-white">
                {summary.overBudgetCount} prog.
              </div>
              <div className="text-[9.5px] text-[#FCA5A5] font-medium whitespace-nowrap">
                {summary.overBudgetExcess > 0 ? `-${formatCompactCurrency(summary.overBudgetExcess)} exc.` : 'Sin sobregiros'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('profitability')}
              className="rounded-[10px] p-2.5 text-left transition-colors duration-150 hover:!bg-[var(--bg-card-hover)] cursor-pointer group flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-card)',
                boxShadow: 'inset 0 2px 0 rgba(45, 212, 191, 0.7)'
              }}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-[#99F6E4] w-full">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <TrendingUp className="w-3 h-3 text-[#2DD4BF] shrink-0" />
                  <span>ROAS ≥10x</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#2DD4BF] opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition shrink-0" />
              </div>
              <div className="mt-1 text-base font-semibold font-mono-num text-white">
                {summary.profitableCount} / {summary.activeRoasCount}
              </div>
              <div className="text-[9.5px] text-[#5EEAD4] font-medium whitespace-nowrap">
                {formatPct(summary.profitablePct, 0)} cartera activa
              </div>
            </button>
          </div>
        </div>

        {/* Columna Derecha: Desempeño por Temática de Producto */}
        <div className="lg:col-span-7 flex flex-col min-h-0">
          <div className="flex-1 min-h-0 dashboard-card p-3.5 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
              <div className="min-w-0">
                <h3 className="card-title">
                  Desempeño por Temática de Producto
                </h3>
                <p className="card-subtitle truncate">
                  Clic en una fila para filtrar todo el dashboard · Clic en columnas para ordenar
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {activeTematica !== 'ALL' && onToggleTematica && (
                  <button
                    type="button"
                    onClick={() => onToggleTematica(activeTematica)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#7DD3FC] hover:bg-[#38BDF8]/25 text-[10px] font-semibold cursor-pointer transition"
                    title="Quitar filtro de temática"
                  >
                    <span>{activeTematica}</span>
                    <X className="w-3 h-3" />
                  </button>
                )}
                <span className="text-[10px] font-semibold text-[#94A3B8]">
                  {sortedThemes.length} temáticas
                </span>
              </div>
            </div>

            <div className="grid grid-cols-[106px_minmax(40px,1fr)_44px_38px_54px_58px_46px] gap-1.5 items-center text-[9px] font-bold uppercase text-[#94A3B8] border-b border-white/[0.06] pb-1.5 mb-1 shrink-0 px-1">
              <span>Temática</span>
              <span className="text-[#7DD3FC]">Barra ({barMetricLabels[themeSort.key]})</span>
              <button
                type="button"
                onClick={() => handleSortTheme('leads')}
                className="inline-flex items-center justify-end gap-0.5 hover:text-white cursor-pointer transition"
                title="Ordenar por Leads"
              >
                <span>Leads</span>
                {renderSortIcon('leads')}
              </button>
              <button
                type="button"
                onClick={() => handleSortTheme('matriculados')}
                className="inline-flex items-center justify-end gap-0.5 hover:text-white cursor-pointer transition"
                title="Ordenar por Matrículas"
              >
                <span>Mat.</span>
                {renderSortIcon('matriculados')}
              </button>
              <button
                type="button"
                onClick={() => handleSortTheme('gasto')}
                className="inline-flex items-center justify-end gap-0.5 hover:text-white cursor-pointer transition"
                title="Ordenar por Inversión"
              >
                <span>Inv.</span>
                {renderSortIcon('gasto')}
              </button>
              <button
                type="button"
                onClick={() => handleSortTheme('ingresoReal')}
                className="inline-flex items-center justify-end gap-0.5 hover:text-white cursor-pointer transition"
                title="Ordenar por Ingreso Real"
              >
                <span>Ingr.</span>
                {renderSortIcon('ingresoReal')}
              </button>
              <button
                type="button"
                onClick={() => handleSortTheme('roas')}
                className="inline-flex items-center justify-end gap-0.5 hover:text-white cursor-pointer transition"
                title="Ordenar por ROAS"
              >
                <span>ROAS</span>
                {renderSortIcon('roas')}
              </button>
            </div>

            <div className="flex-1 min-h-0 flex flex-col justify-between overflow-y-auto pr-0.5">
              {sortedThemes.map((t, idx) => {
                const activeVal = Number(t[themeSort.key]) || 0;
                const barPct = activeVal > 0 ? Math.max(4, (activeVal / maxThemeMetric) * 100) : 2;
                const roasSt = getRoiRoasStatus(t.roas);
                const isLeader = idx === 0 && themeSort.dir === 'desc';
                const isSelected = activeTematica === t.tematica;
                return (
                  <button
                    key={t.tematica}
                    type="button"
                    onClick={() => onToggleTematica && onToggleTematica(t.tematica)}
                    className={`w-full text-left grid grid-cols-[106px_minmax(40px,1fr)_44px_38px_54px_58px_46px] gap-1.5 items-center px-1.5 py-1.5 rounded-lg border-b border-slate-400/[0.08] last:border-b-0 text-[10px] transition-all duration-150 cursor-pointer group ${
                      isSelected
                        ? 'bg-[#38BDF8]/15 ring-1 ring-[#38BDF8]/45'
                        : 'hover:bg-white/[0.05]'
                    }`}
                    title={`${t.tematica} (${t.programas} prog.) · Clic para ${isSelected ? 'quitar filtro' : 'filtrar por esta temática'}`}
                  >
                    <div className="min-w-0">
                      <ThemeBadge tematica={t.tematica} color={t.color} />
                    </div>
                    <div className="w-full h-2 bg-[#1E2946] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${barPct}%`,
                          background: isSelected
                            ? '#60A5FA'
                            : '#3B82F6'
                        }}
                      />
                    </div>
                    <span className="font-mono-num text-right text-[#94A3B8] group-hover:text-slate-200 font-medium">
                      {formatInt(t.leads)}
                    </span>
                    <span className="font-mono-num text-right font-bold text-[#F1F5F9]">
                      {formatInt(t.matriculados)}
                    </span>
                    <span className="font-mono-num text-right text-[#94A3B8] group-hover:text-slate-200">
                      {formatCompactCurrency(t.gasto)}
                    </span>
                    <span className={`font-mono-num text-right font-bold ${isLeader ? 'text-[#4DA8EC]' : 'text-[#F1F5F9]'}`}>
                      {formatCompactCurrency(t.ingresoReal)}
                    </span>
                    <span
                      className="font-mono-num text-right font-bold"
                      style={{ color: roasSt.level === 'green' ? '#4ADE80' : '#F87171' }}
                    >
                      {formatRoas(t.roas)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
