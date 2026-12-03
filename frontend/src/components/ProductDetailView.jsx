import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  LabelList
} from 'recharts';
import {
  ArrowLeft,
  DollarSign,
  Target,
  GraduationCap,
  Wallet
} from 'lucide-react';
import ContosoKpiCard from './ContosoKpiCard.jsx';
import ThemeBadge from './ThemeBadge.jsx';
import useViewportScale from '../utils/useViewportScale.js';
import {
  formatCurrency,
  formatCompactCurrency,
  formatInt,
  formatPct,
  getMatriculadosStatus,
  getTematicaTextColorOnDark
} from '../utils/formatters.js';
import { groupProgramCuts, ratio } from '../utils/dashboardMetrics.js';

export default function ProductDetailView({
  productCode,
  selectedMes,
  onSelectMes,
  onSelectProduct,
  onBack,
  backLabel = 'Semáforo',
  cohorts,
  monthlySnapshots
}) {
  const vp = useViewportScale();
  const detail = useMemo(() => {
    const cohort = (cohorts || []).find(c => c.codificacion === productCode) || null;

    const snapshots = groupProgramCuts(monthlySnapshots.filter(ms => ms.codigoBase === productCode)).get(productCode) || [];
    let previousEnrollment = null;
    let previousSpend = null;
    const activeMonths = snapshots.map(snap => {
      const gastoNum = snap.gastoRegistrado ? snap.gasto : null;
      const gastoMensual = gastoNum === null
        ? null
        : snap.gastoEsMensual
        ? Math.round(gastoNum * 100) / 100
        : Math.max(0, Math.round((gastoNum - (previousSpend ?? 0)) * 100) / 100);
      if (gastoNum !== null) previousSpend = gastoNum;
      const matNuevas = snap.matriculados === null
        ? null
        : previousEnrollment
        ? Math.max(0, snap.matriculados - previousEnrollment.matriculados)
        : snap.matriculados;
      const delta = snap.matriculados !== null && previousEnrollment
        ? snap.matriculados - previousEnrollment.matriculados
        : null;
      const previousLabel = previousEnrollment?.mesLabel;
      if (snap.matriculados !== null) previousEnrollment = snap;
      return {
        mesKey: snap.mesKey,
        mes: snap.mesLabel,
        anio: snap.anio,
        matAcumulada: snap.matriculados,
        matNuevas,
        gastoNum,
        gastoMensual,
        leads: snap.leadsRegistrados ? snap.leads : null,
        cpl: gastoNum === null ? null : ratio(gastoNum, snap.leads),
        delta,
        previousLabel,
        barColor: snap.matriculados === null ? '#959EA9' : getMatriculadosStatus(snap.matriculados).color
      };
    });

    const selectedCut = activeMonths.find(m => m.mesKey === selectedMes);
    const latest = activeMonths.at(-1);
    const showConsolidated = !selectedCut && Boolean(cohort);
    const cut = selectedCut || latest;
    const effectiveMes = selectedCut?.mesKey || (showConsolidated ? 'ACUMULADO' : latest?.mesKey);
    const gastoActual = showConsolidated ? cohort.gastoMeta : cut?.gastoNum ?? null;
    const leadsActual = showConsolidated ? cohort.leadsMeta : cut?.leads ?? null;
    const cplActual = gastoActual === null ? null : ratio(gastoActual, leadsActual);
    const matAcumuladaActual = showConsolidated
      ? (cohort.matriculaRegistrada === false ? null : cohort.matriculados)
      : cut?.matAcumulada ?? null;
    const comparison = showConsolidated ? previousEnrollment?.matriculados : null;
    const deltaActual = showConsolidated
      ? (matAcumuladaActual !== null && comparison != null ? matAcumuladaActual - comparison : null)
      : cut?.delta ?? null;
    const previousLabel = showConsolidated ? previousEnrollment?.mesLabel : cut?.previousLabel;
    const cutLabel = showConsolidated ? 'Acumulado 2026' : cut ? `Corte de ${cut.mes} ${cut.anio}` : 'Sin corte';
    const barSeries = activeMonths.length ? activeMonths : cohort ? [{
      mes: 'Acumulado',
      matAcumulada: matAcumuladaActual,
      matNuevas: matAcumuladaActual,
      gastoNum: cohort.gastoMeta,
      gastoMensual: cohort.gastoMeta,
      cpl: cplActual,
      barColor: getMatriculadosStatus(cohort.matriculados).color
    }] : [];

    const presupuestoAnual = cohort?.presupuestoAsignado || 0;
    const anySnap = snapshots[0] || {};

    return {
      codigo: productCode,
      programa: cohort?.programa || anySnap.programa || productCode,
      tematica: cohort?.tematica || anySnap.tematica || 'Otros',
      tematicaColor: cohort?.tematicaColor || anySnap.tematicaColor || '#4B90EB',
      tipo: cohort?.tipo || anySnap.tipo || 'CURSO',
      ciclo: cohort?.ciclo || anySnap.ciclo || '2620',
      hasConsolidated: Boolean(cohort),
      effectiveMes,
      cutLabel,
      gastoActual,
      leadsActual,
      cplActual,
      matAcumuladaActual,
      deltaActual,
      previousLabel,
      presupuestoAnual,
      becados: Number(cohort?.becados || 0),
      retirados: Number(cohort?.retirados || 0),
      fuenteMatriculas: cohort?.fuenteMatriculas || null,
      barSeries,
      activeMonths
    };
  }, [productCode, selectedMes, cohorts, monthlySnapshots]);

  // Dona de Presupuesto (Normal vs. Invertida cuando excede presupuesto)
  const budgetDonut = useMemo(() => {
    const presup = detail.presupuestoAnual;
    const gastado = detail.gastoActual;
    if (gastado === null) {
      return { hasBudget: false, exceeded: false, slices: [], centerMain: '—', centerSub: 'Sin gasto informado' };
    }

    const saldo = presup - gastado;

    if (presup <= 0) {
      return {
        hasBudget: false,
        exceeded: false,
        saldo: 0,
        pctUsado: 0,
        pctSaldo: 0,
        slices: [{ name: 'Importe Gastado', value: gastado, color: '#38BDF8' }],
        centerMain: formatCompactCurrency(gastado),
        centerSub: 'Sin techo anual'
      };
    }

    if (gastado <= presup) {
      const pctUsado = (gastado / presup) * 100;
      const pctRestante = 100 - pctUsado;
      return {
        hasBudget: true,
        exceeded: false,
        saldo,
        pctUsado,
        pctSaldo: pctRestante,
        slices: [
          { name: `Importe Gastado (${detail.cutLabel})`, value: gastado, color: '#38BDF8' },
          { name: 'Saldo de Presupuesto', value: Math.max(0, saldo), color: '#7C3AED' }
        ],
        centerMain: `${pctUsado.toFixed(1)}%`,
        centerSub: 'Ejecutado'
      };
    }

    const exceso = gastado - presup;
    const pctExceso = (exceso / presup) * 100;
    const pctUsado = (gastado / presup) * 100;

    return {
      hasBudget: true,
      exceeded: true,
      saldo,
      exceso,
      pctUsado,
      pctSaldo: -pctExceso,
      slices: [
        { name: 'Exceso sobre Presupuesto', value: exceso, color: '#EF4444' },
        { name: 'Presupuesto Asignado', value: presup, color: '#6D28D9' }
      ],
      centerMain: `+${pctExceso.toFixed(1)}%`,
      centerSub: 'EXCEDIDO'
    };
  }, [detail]);

  const allProductCodes = useMemo(() => {
    const set = new Set([
      ...(cohorts || []).map(c => c.codificacion),
      ...(monthlySnapshots || []).map(m => m.codigoBase)
    ]);
    return Array.from(set).filter(Boolean).sort();
  }, [cohorts, monthlySnapshots]);

  const matSt = getMatriculadosStatus(detail.matAcumuladaActual);
  const codeTextColor = getTematicaTextColorOnDark(detail.tematicaColor);

  return (
    <div className="h-full flex flex-col gap-2.5 min-h-0">
      {/* Cabecera: Volver al Semáforo + Identidad + Meses activos del producto */}
      <div className="shrink-0 dashboard-card px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#212C67] hover:btn-glow-primary text-white text-xs font-bold transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="font-mono-num text-sm font-extrabold"
                style={{ color: codeTextColor }}
              >
                {detail.codigo}
              </span>
              <ThemeBadge tematica={detail.tematica} color={detail.tematicaColor} />
              <span className="px-2 py-0.5 rounded bg-[#212C67] text-sky-200 text-[0.65rem] font-semibold">
                {detail.tipo} · Ciclo {detail.ciclo}
              </span>
              <span
                className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-400/30 text-[0.65rem] font-semibold"
                title="Alumnos becados registrados en Programación"
              >
                Becados: {detail.becados}
              </span>
              <span
                className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-200 border border-rose-400/30 text-[0.65rem] font-semibold"
                title="Alumnos retirados registrados en Programación"
              >
                Retirados: {detail.retirados}
              </span>
              {detail.fuenteMatriculas && (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-200 border border-emerald-400/30 text-[0.65rem] font-semibold">
                  {detail.fuenteMatriculas}
                </span>
              )}
              <select
                value={detail.codigo}
                onChange={e => onSelectProduct(e.target.value, 'ACUMULADO')}
                className="text-[11px] py-0.5 px-2 rounded border border-[#364792] bg-[#0F1733]/90 text-white font-semibold focus:outline-none cursor-pointer"
                title="Cambiar a otro producto"
              >
                {allProductCodes.map(cod => (
                  <option key={cod} value={cod}>
                    Ir a: {cod}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-slate-200 font-medium truncate max-w-[330px] xl:max-w-[460px]" title={detail.programa}>
              {detail.programa}
            </p>
          </div>
        </div>

        {/* Selector dinámico: Acumulado + meses donde existe este curso */}
        <div className="inline-flex items-center gap-1 bg-[#0F1733]/90 border border-white/[0.06] rounded-full px-1.5 py-0.5 overflow-x-auto">
          {detail.hasConsolidated && <button
            type="button"
            onClick={() => onSelectMes('ACUMULADO')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
              detail.effectiveMes === 'ACUMULADO' ? 'btn-glow-primary text-white' : 'text-slate-200 hover:text-white'
            }`}
          >
            Acumulado
          </button>}
          {detail.activeMonths.map(m => (
            <button
              key={m.mesKey}
              type="button"
              onClick={() => onSelectMes(m.mesKey)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                detail.effectiveMes === m.mesKey
                  ? 'btn-glow-primary text-white'
                  : 'text-white hover:bg-white/10'
              }`}
              title={`Corte de ${m.mes} ${m.anio}`}
            >
              {m.mes}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Tarjetas Contoso */}
      <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <ContosoKpiCard
          title="Importe Gastado"
          value={(detail.gastoActual === null ? '—' : formatCurrency(detail.gastoActual, 0))}
          subLabel={detail.cutLabel}
          subColor={budgetDonut.exceeded ? '#FF6B6B' : '#38BDF8'}
          icon={DollarSign}
          sparkColor={budgetDonut.exceeded ? '#EF4444' : '#38BDF8'}
          sparkValues={detail.barSeries.map(s => s.gastoNum)}
          accentBorderColor={budgetDonut.exceeded ? '#EF4444' : '#38BDF8'}
        />

        <ContosoKpiCard
          title="CPL (Costo por Lead)"
          value={detail.cplActual === null ? '—' : formatCurrency(detail.cplActual, 2)}
          subLabel={detail.leadsActual === null ? 'Sin datos' : `${formatInt(detail.leadsActual)} leads`}
          subColor="#22C55E"
          icon={Target}
          sparkColor="#38BDF8"
          sparkValues={detail.barSeries.map(s => s.cpl)}
          accentBorderColor="#38BDF8"
        />

        <ContosoKpiCard
          title="Matrículas al corte"
          value={detail.matAcumuladaActual === null ? 'Sin dato' : formatInt(detail.matAcumuladaActual)}
          subLabel={
            detail.deltaActual !== null
              ? `${detail.deltaActual > 0 ? "+" : ""}${detail.deltaActual} vs. ${detail.previousLabel}`
              : detail.cutLabel
          }
          subColor={detail.matAcumuladaActual === null ? '#959EA9' : matSt.level === 'green' ? '#22C55E' : matSt.level === 'orange' ? '#FF8A4C' : '#FF6B6B'}
          icon={GraduationCap}
          sparkColor={matSt.color}
          sparkValues={detail.activeMonths.map(s => s.matAcumulada)}
          accentBorderColor={detail.matAcumuladaActual === null ? '#959EA9' : matSt.color}
        />

        <ContosoKpiCard
          title="Total de Presupuesto"
          value={detail.presupuestoAnual > 0 ? formatCurrency(detail.presupuestoAnual, 0) : 'Sin techo'}
          subLabel={
            detail.presupuestoAnual <= 0
              ? 'No asignado en Excel'
              : detail.gastoActual === null
              ? 'Sin gasto informado en el corte'
              : budgetDonut.exceeded
              ? `Excedido: -${formatCurrency(Math.abs(budgetDonut.saldo), 0)}`
              : `Saldo: +${formatCurrency(budgetDonut.saldo, 0)}`
          }
          subColor={budgetDonut.exceeded ? '#FF6B6B' : '#22C55E'}
          icon={Wallet}
          sparkColor="#A78BFA"
          accentBorderColor="#7C3AED"
        />
      </div>

      {/* Cuerpo Inferior sin Scroll */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
        {/* Izquierda: Dona Invertible + Bloque Grande Importe Gastado vs Saldo Verde/Rojo */}
        <div
          className={`lg:col-span-5 bg-[#0F1733]/90 rounded-xl border p-3 flex flex-col justify-between min-h-0 ${
            budgetDonut.exceeded ? 'border-red-500/60' : 'border-white/[0.06]'
          }`}
        >
          <div className="flex items-start justify-between gap-2 shrink-0">
            <div>
              <h3 className="text-xs font-bold text-white">
                Importe Gastado vs. Presupuesto Anual (2026)
              </h3>
              <p className="text-[11px] text-slate-200">
                {budgetDonut.exceeded
                  ? `Presupuesto superado (${detail.cutLabel})`
                  : `Ejecución presupuestal (${detail.cutLabel})`}
              </p>
            </div>
            {budgetDonut.exceeded && (
              <span className="px-2 py-0.5 rounded-full bg-red-500/25 border border-red-400/60 text-white text-[10px] font-extrabold shrink-0">
                EXCEDIDO
              </span>
            )}
          </div>

          <div className="flex-1 min-h-[120px] relative flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={[{ value: 100 }]}
                  dataKey="value"
                  cx="50%"
                  cy="50%"
                  innerRadius="54%"
                  outerRadius="82%"
                  fill="#1D275E"
                  stroke="none"
                  isAnimationActive={false}
                />
                <Pie
                  data={budgetDonut.slices}
                  dataKey="value"
                  cx="50%"
                  cy="50%"
                  startAngle={90}
                  endAngle={-270}
                  innerRadius="58%"
                  outerRadius="78%"
                  paddingAngle={budgetDonut.slices.length > 1 ? 2 : 0}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {budgetDonut.slices.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v, name) => [formatCurrency(v, 2), name]}
                  contentStyle={{
                    backgroundColor: '#0B1238',
                    borderColor: '#38BDF8',
                    borderRadius: '8px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 700
                  }}
                  itemStyle={{ color: '#FFFFFF', fontWeight: 700 }}
                  labelStyle={{ color: '#38BDF8', fontWeight: 700 }}
                />
              </PieChart>
            </ResponsiveContainer>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span
                className={`font-mono-num text-lg font-extrabold leading-none ${
                  budgetDonut.exceeded ? 'text-[#FF6B6B]' : 'text-white'
                }`}
              >
                {budgetDonut.centerMain}
              </span>
              <span className="text-[10px] font-bold text-white mt-0.5">
                {budgetDonut.centerSub}
              </span>
            </div>
          </div>

          {/* Parte baja AGRANDADA: Importe Gastado vs Saldo (Verde si >= 0, Rojo si < 0) */}
          <div className="space-y-2 pt-2 border-t border-[#253470] shrink-0">
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0F1733]/90 border border-[#253470]">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3 h-6 rounded-xs shrink-0"
                  style={{ backgroundColor: budgetDonut.exceeded ? '#EF4444' : '#38BDF8' }}
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">Importe Gastado</div>
                  <div className="text-[10px] text-slate-300 truncate">{detail.cutLabel}</div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono-num text-sm xl:text-base font-extrabold text-white">
                  {(detail.gastoActual === null ? '—' : formatCurrency(detail.gastoActual, 2))}
                </div>
                {budgetDonut.hasBudget && (
                  <div className="font-mono-num text-[11px] font-bold text-sky-300">
                    {formatPct(budgetDonut.pctUsado, 1)} del presup.
                  </div>
                )}
              </div>
            </div>

            <div
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border ${
                !budgetDonut.hasBudget
                  ? 'bg-[#0F1733]/90 border-[#253470]'
                  : budgetDonut.saldo >= 0
                  ? 'bg-emerald-950/55 border-emerald-500/50'
                  : 'bg-red-950/60 border-red-500/60'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3 h-6 rounded-xs shrink-0"
                  style={{
                    backgroundColor: !budgetDonut.hasBudget
                      ? '#6D28D9'
                      : budgetDonut.saldo >= 0
                      ? '#22C55E'
                      : '#EF4444'
                  }}
                />
                <div className="min-w-0">
                  <div
                    className={`text-xs font-extrabold truncate ${
                      !budgetDonut.hasBudget
                        ? 'text-white'
                        : budgetDonut.saldo >= 0
                        ? 'text-[#4ADE80]'
                        : 'text-[#FF6B6B]'
                    }`}
                  >
                    {budgetDonut.saldo < 0 ? 'Saldo Excedido (Sobregiro)' : 'Saldo de Presupuesto'}
                  </div>
                  <div className="text-[10px] text-white/85 truncate">
                    {budgetDonut.hasBudget
                      ? `Base anual: ${formatCurrency(detail.presupuestoAnual, 0)}`
                      : detail.presupuestoAnual > 0 ? 'Sin gasto informado en el corte' : 'Sin presupuesto anual en Excel'}
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div
                  className={`font-mono-num text-sm xl:text-base font-extrabold ${
                    !budgetDonut.hasBudget
                      ? 'text-slate-300'
                      : budgetDonut.saldo >= 0
                      ? 'text-[#22C55E]'
                      : 'text-[#FF6B6B]'
                  }`}
                >
                  {!budgetDonut.hasBudget
                    ? 'No definido'
                    : budgetDonut.saldo >= 0
                    ? `+${formatCurrency(budgetDonut.saldo, 2)}`
                    : `-${formatCurrency(Math.abs(budgetDonut.saldo), 2)}`}
                </div>
                {budgetDonut.hasBudget && (
                  <div
                    className={`font-mono-num text-[11px] font-bold ${
                      budgetDonut.saldo >= 0 ? 'text-[#4ADE80]' : 'text-[#FCA5A5]'
                    }`}
                  >
                    {budgetDonut.saldo >= 0
                      ? `${formatPct(budgetDonut.pctSaldo, 1)} disponible`
                      : `${formatPct(Math.abs(budgetDonut.pctSaldo), 1)} excedido`}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Derecha: Evolución por corte */}
        <div className="lg:col-span-7 dashboard-card p-3.5 flex flex-col min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 shrink-0">
            <div>
              <h3 className="text-xs font-bold text-white">
                Matrículas nuevas y gasto por mes
              </h3>
              <p className="text-[11px] text-slate-300">
                Barras = matrículas ganadas en el mes · Línea celeste = gasto invertido en ese mes
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-[155px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={detail.barSeries} margin={{ top: 18, right: 12, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#23316E" vertical={false} />
                <XAxis
                  dataKey="mes"
                  tick={{ fontSize: vp.tickFont, fill: '#FFFFFF', fontWeight: 700 }}
                />
                <YAxis
                  yAxisId="left"
                  tickFormatter={v => formatCompactCurrency(v)}
                  tick={{ fontSize: vp.smallFont, fill: '#38BDF8', fontWeight: 600 }}
                  width={Math.round(54 * vp.scale)}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  allowDecimals={false}
                  domain={[0, dataMax => Math.max(4, Math.ceil(dataMax || 0))]}
                  tick={{ fontSize: vp.tickFont, fill: '#FFFFFF', fontWeight: 700 }}
                  width={vp.yAxisRightWidth}
                />
                <Tooltip
                  formatter={(v, nm) => {
                    if (String(nm).includes('Gasto')) {
                      return [formatCurrency(v, 2), nm];
                    }
                    return [formatInt(v), nm];
                  }}
                  contentStyle={{
                    backgroundColor: '#0B1238',
                    borderColor: '#38BDF8',
                    borderRadius: '8px',
                    color: '#FFFFFF',
                    fontSize: `${vp.tickFont}px`,
                    fontWeight: 700
                  }}
                  itemStyle={{ color: '#FFFFFF', fontWeight: 700 }}
                  labelStyle={{ color: '#38BDF8', fontWeight: 800, marginBottom: '2px' }}
                />
                <Bar
                  yAxisId="right"
                  dataKey="matNuevas"
                  name="Matrículas nuevas del mes"
                  barSize={Math.max(22, Math.round(32 * vp.scale))}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                >
                  {detail.barSeries.map((entry, idx) => (
                    <Cell key={idx} fill={entry.barColor} />
                  ))}
                  <LabelList
                    dataKey="matNuevas"
                    position="top"
                    fill="#FFFFFF"
                    fontSize={vp.legendFont}
                    fontWeight={800}
                  />
                </Bar>
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="gastoMensual"
                  name="Gasto del mes (S/)"
                  stroke="#38BDF8"
                  strokeWidth={2.5}
                  dot={{ r: 4 * vp.scale, fill: '#38BDF8', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="pt-2 mt-1 border-t border-white/[0.06] flex items-center gap-2 overflow-x-auto shrink-0">
            {detail.activeMonths.map(step => (
              <button
                key={step.mesKey}
                type="button"
                onClick={() => onSelectMes(step.mesKey)}
                className={`px-2.5 py-1 rounded-lg border text-left shrink-0 transition cursor-pointer ${
                  detail.effectiveMes === step.mesKey
                    ? 'bg-[#162040]/90 border-[#38BDF8]'
                    : 'bg-[#0F1733]/90 border-white/[0.08] hover:border-[#38BDF8]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-extrabold text-white">{step.mes}</span>
                  <span className="font-mono-num text-[#38BDF8] font-semibold">
                    {step.gastoMensual === null ? '—' : formatCurrency(step.gastoMensual, 0)}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-0.5 font-mono-num text-[10px]">
                  <span className="text-[#4ADE80] font-bold">
                    {step.matNuevas === null ? "—" : `+${formatInt(step.matNuevas)} nuevas`}
                  </span>
                  <span className="text-slate-400">
                    {step.matAcumulada === null ? "" : `Acum: ${formatInt(step.matAcumulada)}`}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
