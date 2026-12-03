import React, { useMemo } from 'react';
import {
  Megaphone,
  Users,
  DollarSign,
  GraduationCap,
  TrendingUp,
  ArrowRight,
  ArrowUpRight,
  Gauge,
  Wallet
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
import useViewportScale from '../utils/useViewportScale.js';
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

export default function ExecutiveSummaryView({ cohorts = [], monthlySnapshots = [], onNavigate, onSelectTheme }) {
  const vp = useViewportScale();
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

  return (
    <div className="h-full flex flex-col gap-2.5 min-h-0">
      {/* Fila 1: 5 KPIs Norte Ejecutivos */}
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
        />

        <ContosoKpiCard
          title="Ingreso Real"
          value={formatCompactCurrency(summary.totalIngresoReal)}
          subLabel={`${formatPct(summary.cumpProyectado, 1)} vs. proy.`}
          subColor="#93C5FD"
          icon={DollarSign}
          sparkColor="#2DD4BF"
          accentBorderColor="#2DD4BF"
        />

        <ContosoKpiCard
          title="ROAS / ROI"
          value={formatRoas(summary.roas)}
          subLabel={`${summary.roi >= 0 ? `+${formatInt(summary.roi)}%` : `${formatInt(summary.roi)}%`} ROI`}
          subColor={roiStatus.level === 'green' ? '#4ADE80' : '#F87171'}
          icon={TrendingUp}
          sparkColor={roiStatus.level === 'green' ? '#34D399' : '#F87171'}
          accentBorderColor={roiStatus.level === 'green' ? '#34D399' : '#F87171'}
        />
      </div>

      {/* Fila 2: Tendencia Mensual + Desempeño por Temática (Izq/Der) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
        {/* Columna Izquierda: Tendencia Mensual Ejecutiva + 3 Tarjetas de Salud de Cartera */}
        <div className="lg:col-span-5 flex flex-col gap-2.5 min-h-0">
          <div className="flex-1 min-h-0 dashboard-card p-3 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-[#F1F5F9]">
                  Tendencia Mensual: Inversión vs. Matrículas
                </h3>
                <p className="text-[0.62rem] text-[#94A3B8] truncate" title="Inversión Meta (cortes Mar–Nov · Jun acumula May–Jun) vs. Matrículas mensuales (Ene–Dic)">
                  Inversión Meta (cortes Mar–Nov · Jun acumula May–Jun) vs. Matrículas (Ene–Dic)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('acquisition')}
                className="text-[0.71rem] font-semibold text-[#4DA8EC] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                Campañas <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="flex-1 min-h-[11rem]">
              {summary.monthlyTrend.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[#94A3B8]">
                  Sin datos mensuales para el filtro seleccionado.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={summary.monthlyTrend} margin={{ top: 8, right: 6, left: -8, bottom: 0 }}>
                    <defs>
                      <linearGradient id="spendBarGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.95" />
                        <stop offset="50%" stopColor="#3B82F6" stopOpacity="0.85" />
                        <stop offset="100%" stopColor="#6366F1" stopOpacity="0.65" />
                      </linearGradient>
                      <linearGradient id="matAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.18" />
                        <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.0" />
                      </linearGradient>
                      <filter id="cyanNeonGlow" x="-20%" y="-20%" width="140%" height="140%">
                        <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor="#22D3EE" floodOpacity="0.75" />
                      </filter>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.10)" vertical={false} />
                    <XAxis dataKey="mes" tick={{ fontSize: vp.tickFont, fill: '#CBD5E1' }} axisLine={false} tickLine={false} />
                    <YAxis
                      yAxisId="left"
                      tickFormatter={v => (v === 0 ? '0' : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                      tick={{ fontSize: vp.tickFont, fill: '#CBD5E1' }}
                      axisLine={false}
                      tickLine={false}
                      width={vp.yAxisWidth}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      allowDecimals={false}
                      tick={{ fontSize: vp.tickFont, fill: '#38BDF8' }}
                      axisLine={false}
                      tickLine={false}
                      width={vp.yAxisRightWidth}
                    />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload;
                        const hasSpendCut = (row?.gasto || 0) > 0;
                        return (
                          <div className="rounded-lg bg-[#0B1124]/95 border border-[#38BDF8]/40 px-3 py-2 text-[0.71rem] text-[#F1F5F9] shadow-xl space-y-0.5 backdrop-blur-md">
                            <div className="font-bold text-[#38BDF8]">{label} 2026</div>
                            <div>
                              Inversión:{' '}
                              <span className="font-mono-num font-bold">
                                {hasSpendCut ? formatCurrency(row.gasto, 0) : 'Sin corte mensual en Excel'}
                              </span>
                            </div>
                            <div>
                              Matrículas:{' '}
                              <span className="font-mono-num font-bold text-[#22D3EE]">
                                {formatInt(row?.matriculados || 0)}
                              </span>
                            </div>
                            <div>
                              Leads: <span className="font-mono-num font-semibold text-[#CBD5E1]">{formatInt(row?.leads || 0)}</span>
                              {hasSpendCut ? (
                                <>
                                  {' '}· CPL: <span className="font-mono-num font-bold text-[#4ADE80]">{formatCurrency(row?.cpl || 0, 2)}</span>
                                </>
                              ) : null}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: `${vp.legendFont}px`, color: '#CBD5E1' }} />
                    <Bar
                      yAxisId="left"
                      dataKey="gasto"
                      name="Inversión (S/)"
                      fill="url(#spendBarGrad)"
                      radius={[4, 4, 0, 0]}
                      barSize={Math.max(14, Math.round(18 * vp.scale))}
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
                      style={{ filter: 'drop-shadow(0 0 6px rgba(34, 211, 238, 0.8))' }}
                      dot={{ r: 3.5 * vp.scale, fill: '#22D3EE', stroke: '#0D1428', strokeWidth: 1.5 }}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* 3 Tarjetas de Salud de Cartera con acabado luminoso */}
          <div className="shrink-0 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onNavigate('semaforo')}
              className="rounded-xl p-2.5 text-left transition cursor-pointer group flex flex-col justify-between"
              style={{
                background: 'radial-gradient(circle at top left, rgba(52, 211, 153, 0.16), #162038 75%)',
                border: '1px solid rgba(52, 211, 153, 0.45)',
                boxShadow: '0 0 14px rgba(52, 211, 153, 0.12)'
              }}
            >
              <div className="flex items-center justify-between gap-1 text-[0.65rem] font-semibold text-[#CBD5E1] w-full">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Gauge className="w-3 h-3 text-[#34D399] shrink-0" />
                  <span>Salud Acad.</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#34D399] opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition shrink-0" />
              </div>
              <div className="mt-1 text-base font-extrabold font-mono-num text-white">
                {summary.matGreenCount} / {summary.totalPrograms}
              </div>
              <div className="text-[0.62rem] text-[#34D399] font-medium whitespace-nowrap">
                {formatPct(summary.matGreenPct, 0)} · {summary.matRiskCount} riesgo
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('investment')}
              className="rounded-xl p-2.5 text-left transition cursor-pointer group flex flex-col justify-between"
              style={{
                background: 'radial-gradient(circle at top left, rgba(248, 113, 113, 0.16), #162038 75%)',
                border: '1px solid rgba(248, 113, 113, 0.45)',
                boxShadow: '0 0 14px rgba(248, 113, 113, 0.12)'
              }}
            >
              <div className="flex items-center justify-between gap-1 text-[0.65rem] font-semibold text-[#FCA5A5] w-full">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Wallet className="w-3 h-3 text-[#F87171] shrink-0" />
                  <span>Sobregiros</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#F87171] opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition shrink-0" />
              </div>
              <div className="mt-1 text-base font-extrabold font-mono-num text-white">
                {summary.overBudgetCount} prog.
              </div>
              <div className="text-[0.62rem] text-[#FCA5A5] font-medium whitespace-nowrap">
                {summary.overBudgetExcess > 0 ? `-${formatCompactCurrency(summary.overBudgetExcess)} exc.` : 'Sin sobregiros'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('profitability')}
              className="rounded-xl p-2.5 text-left transition cursor-pointer group flex flex-col justify-between"
              style={{
                background: 'radial-gradient(circle at top left, rgba(45, 212, 191, 0.16), #162038 75%)',
                border: '1px solid rgba(45, 212, 191, 0.45)',
                boxShadow: '0 0 14px rgba(45, 212, 191, 0.12)'
              }}
            >
              <div className="flex items-center justify-between gap-1 text-[0.65rem] font-semibold text-[#99F6E4] w-full">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <TrendingUp className="w-3 h-3 text-[#2DD4BF] shrink-0" />
                  <span>ROAS ≥10x</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#2DD4BF] opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition shrink-0" />
              </div>
              <div className="mt-1 text-base font-extrabold font-mono-num text-white">
                {summary.profitableCount} / {summary.activeRoasCount}
              </div>
              <div className="text-[0.62rem] text-[#5EEAD4] font-medium whitespace-nowrap">
                {formatPct(summary.profitablePct, 0)} cartera activa
              </div>
            </button>
          </div>
        </div>

        {/* Columna Derecha: Desempeño por Temática de Producto */}
        <div className="lg:col-span-7 flex flex-col min-h-0">
          <div className="flex-1 min-h-0 dashboard-card p-3 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
              <div>
                <h3 className="text-xs font-bold text-[#F1F5F9]">
                  Desempeño por Temática de Producto
                </h3>
                <p className="text-[0.65rem] text-[#94A3B8]">
                  Visión consolidada por línea de negocio: Leads, Matrículas, Inversión, Ingreso Real y ROAS
                </p>
              </div>
              <span className="text-[0.65rem] font-semibold text-[#94A3B8] shrink-0">
                {summary.byTheme.length} temáticas
              </span>
            </div>

            <div className="grid grid-cols-[7.2rem_minmax(2.5rem,1fr)_2.6rem_2.1rem_3.4rem_3.7rem_2.9rem] gap-1.5 items-center text-[0.58rem] font-bold uppercase text-[#94A3B8] border-b border-white/[0.06] pb-1.5 mb-1 shrink-0 px-1">
              <span>Temática</span>
              <span>Ingreso</span>
              <span className="text-right">Leads</span>
              <span className="text-right">Mat.</span>
              <span className="text-right">Invers.</span>
              <span className="text-right">Ingreso</span>
              <span className="text-right">ROAS</span>
            </div>

            <div className="flex-1 min-h-0 flex flex-col justify-between overflow-y-auto pr-0.5">
              {summary.byTheme.map((t, idx) => {
                const barPct = t.ingresoReal > 0 ? Math.max(4, (t.ingresoReal / summary.maxThemeIngreso) * 100) : 2;
                const roasSt = getRoiRoasStatus(t.roas);
                const isLeader = idx === 0;
                return (
                  <div
                    key={t.tematica}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectTheme?.(t.tematica)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectTheme?.(t.tematica);
                      }
                    }}
                    className="flex-1 grid grid-cols-[7.2rem_minmax(2.5rem,1fr)_2.6rem_2.1rem_3.4rem_3.7rem_2.9rem] gap-1.5 items-center px-1 py-1 border-b border-slate-400/[0.08] last:border-b-0 hover:bg-white/[0.06] rounded cursor-pointer text-[0.65rem] transition-colors"
                    title={`${t.tematica} (${t.programas} prog.) · Leads: ${formatInt(t.leads)} · Matrículas: ${formatInt(t.matriculados)} · Inversión: ${formatCurrency(t.gasto, 0)} · Ingreso: ${formatCurrency(t.ingresoReal, 0)} · ROAS: ${formatRoas(t.roas)} · Clic para ver cursos en Semáforo`}
                  >
                    <div className="min-w-0">
                      <ThemeBadge tematica={t.tematica} color={t.color} />
                    </div>
                    <div className="w-full h-2 bg-[#1E2946] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${barPct}%`,
                          background: 'linear-gradient(90deg, #3B82F6 0%, #22D3EE 100%)',
                          boxShadow: '0 0 10px rgba(34, 211, 238, 0.35)'
                        }}
                      />
                    </div>
                    <span className="font-mono-num text-right text-[#94A3B8] font-medium">
                      {formatInt(t.leads)}
                    </span>
                    <span className="font-mono-num text-right font-bold text-[#F1F5F9]">
                      {formatInt(t.matriculados)}
                    </span>
                    <span className="font-mono-num text-right text-[#94A3B8]">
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
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
