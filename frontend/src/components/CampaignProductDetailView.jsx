import React, { useEffect, useMemo, useState } from 'react';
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
  LabelList
} from 'recharts';
import {
  ArrowLeft,
  Users,
  UserCheck,
  GraduationCap,
  Target,
  Percent,
  MessageCircle
} from 'lucide-react';
import ContosoKpiCard from './ContosoKpiCard.jsx';
import ThemeBadge from './ThemeBadge.jsx';
import useViewportScale from '../utils/useViewportScale.js';
import {
  formatCurrency,
  formatInt,
  formatPct,
  getTematicaTextColorOnDark
} from '../utils/formatters.js';
import { groupProgramCuts, ratio } from '../utils/dashboardMetrics.js';

export default function CampaignProductDetailView({
  productCode,
  cohorts = [],
  campaigns = [],
  monthlySnapshots = [],
  onSelectProduct,
  onBack
}) {
  const [selectedMes, setSelectedMes] = useState('GENERAL');
  const vp = useViewportScale();

  useEffect(() => {
    setSelectedMes('GENERAL');
  }, [productCode]);

  const detail = useMemo(() => {
    const cohort = (cohorts || []).find(c => c.codificacion === productCode) || null;
    const prodCampaigns = (campaigns || []).filter(c => c.codigoBase === productCode);

    const leadsForm = cohort
      ? cohort.leadsMetaDirecto || 0
      : prodCampaigns
          .filter(c => c.canalMeta !== 'WhatsApp Meta Ads')
          .reduce((acc, c) => acc + (c.resultadosLeads || 0), 0);
    const leadsWsp = cohort
      ? cohort.leadsMetaWhatsapp || 0
      : prodCampaigns
          .filter(c => c.canalMeta === 'WhatsApp Meta Ads')
          .reduce((acc, c) => acc + (c.resultadosLeads || 0), 0);
    const gastoForm = cohort
      ? cohort.gastoMetaDirecto || 0
      : prodCampaigns
          .filter(c => c.canalMeta !== 'WhatsApp Meta Ads')
          .reduce((acc, c) => acc + (c.importeGastado || 0), 0);
    const gastoWsp = cohort
      ? cohort.gastoMetaWhatsapp || 0
      : prodCampaigns
          .filter(c => c.canalMeta === 'WhatsApp Meta Ads')
          .reduce((acc, c) => acc + (c.importeGastado || 0), 0);

    const totalLeadsGeneral = cohort ? cohort.leadsEfectivos : leadsForm + leadsWsp;
    const totalGastoGeneral = cohort ? cohort.gastoMeta : gastoForm + gastoWsp;
    const totalMatGeneral = cohort
      ? cohort.matriculaRegistrada === false
        ? null
        : cohort.matriculados
      : null;
    const metaMat = cohort?.metaMatriculados || 20;

    // Cortes mensuales incrementales del producto
    const rawCuts =
      groupProgramCuts((monthlySnapshots || []).filter(ms => ms.codigoBase === productCode)).get(productCode) || [];

    let prevLeads = 0;
    let prevGasto = 0;
    let prevMat = 0;
    let prevInsc = 0;

    const activeMonths = [];
    for (const snap of rawCuts) {
      const leadsAcum = snap.leadsRegistrados ? Number(snap.leads) || 0 : prevLeads;
      const leadsMes = snap.leadsRegistrados ? Math.max(0, leadsAcum - prevLeads) : 0;
      if (snap.leadsRegistrados) prevLeads = Math.max(prevLeads, leadsAcum);

      const gastoAcum = snap.gastoRegistrado ? Number(snap.gasto) || 0 : prevGasto;
      const gastoMes = snap.gastoRegistrado ? Math.max(0, gastoAcum - prevGasto) : 0;
      if (snap.gastoRegistrado) prevGasto = Math.max(prevGasto, gastoAcum);

      const hasMat = snap.matriculados !== null && snap.matriculados !== undefined;
      const matAcum = hasMat ? Number(snap.matriculados) : prevMat;
      const matMes = hasMat ? Math.max(0, matAcum - prevMat) : 0;
      if (hasMat) prevMat = Math.max(prevMat, matAcum);

      const inscAcum = Number(snap.inscripciones) || 0;
      const inscMes = Math.max(0, inscAcum - prevInsc);
      prevInsc = Math.max(prevInsc, inscAcum);

      const hasData = leadsMes > 0 || gastoMes > 0 || matMes > 0 || activeMonths.length === 0;
      if (!hasData) continue;

      const cplMes = leadsMes > 0 && gastoMes > 0 ? gastoMes / leadsMes : snap.cpl > 0 ? snap.cpl : null;
      const tcMes = leadsMes > 0 ? (matMes / leadsMes) * 100 : null;

      activeMonths.push({
        mesKey: snap.mesKey,
        mes: snap.mesLabel,
        anio: snap.anio,
        leads: leadsMes || leadsAcum,
        leadsAcum,
        gasto: gastoMes || gastoAcum,
        inscripciones: inscMes,
        inscripcionesAcum: inscAcum,
        matriculados: hasMat ? matMes : 0,
        matriculadosAcum: matAcum,
        cpl: cplMes,
        tc: tcMes !== null ? Math.round(tcMes * 100) / 100 : 0
      });
    }

    const totalInscGeneral = activeMonths.length
      ? Math.max(...activeMonths.map(m => m.inscripcionesAcum || 0))
      : 0;

    // CPL promedio general y extremos (máx / mín por mes)
    const cplAverage = ratio(totalGastoGeneral, leadsForm + leadsWsp || totalLeadsGeneral);
    const monthsWithCpl = activeMonths.filter(m => m.cpl !== null && m.cpl > 0);
    const maxCplMonth = monthsWithCpl.length
      ? monthsWithCpl.reduce((best, m) => (m.cpl > best.cpl ? m : best), monthsWithCpl[0])
      : null;
    const minCplMonth = monthsWithCpl.length
      ? monthsWithCpl.reduce((best, m) => (m.cpl < best.cpl ? m : best), monthsWithCpl[0])
      : null;

    const anySnap = rawCuts[0] || {};
    const anyCamp = prodCampaigns[0] || {};

    return {
      codigo: productCode,
      programa: cohort?.programa || anyCamp.programaNombre || anySnap.programa || productCode,
      tematica: cohort?.tematica || anyCamp.tematica || anySnap.tematica || 'Otros',
      tematicaColor: cohort?.tematicaColor || anyCamp.tematicaColor || anySnap.tematicaColor || '#4B90EB',
      tipo: cohort?.tipo || anyCamp.tipoPrograma || anySnap.tipo || 'CURSO',
      ciclo: cohort?.ciclo || anyCamp.cicloDetectado || anySnap.ciclo || '2620',
      leadsForm,
      leadsWsp,
      totalLeadsGeneral,
      totalGastoGeneral,
      totalInscGeneral,
      totalMatGeneral,
      metaMat,
      cplAverage,
      maxCplMonth,
      minCplMonth,
      activeMonths
    };
  }, [productCode, cohorts, campaigns, monthlySnapshots]);

  const allProductCodes = useMemo(() => {
    const set = new Set([
      ...(cohorts || []).map(c => c.codificacion),
      ...(campaigns || []).map(c => c.codigoBase)
    ]);
    return Array.from(set).filter(Boolean).sort();
  }, [cohorts, campaigns]);

  const activeMonthObj =
    selectedMes === 'GENERAL' ? null : detail.activeMonths.find(m => m.mesKey === selectedMes) || null;

  // Datos mostrados según vista General o Mes específico
  const displayLeads = activeMonthObj ? activeMonthObj.leads : detail.totalLeadsGeneral;
  const displayInscripciones = activeMonthObj ? activeMonthObj.inscripciones : detail.totalInscGeneral;
  const displayMatriculados = activeMonthObj ? activeMonthObj.matriculados : detail.totalMatGeneral ?? 0;
  const displayGasto = activeMonthObj ? activeMonthObj.gasto : detail.totalGastoGeneral;
  const displayCpl = activeMonthObj ? activeMonthObj.cpl : detail.cplAverage;
  const displayConv = displayLeads > 0 ? (displayMatriculados / displayLeads) * 100 : null;

  // Dona de embudo: 3 variables si hay inscritos (>0), 2 variables si no hay inscritos (0)
  const funnelData = useMemo(() => {
    const mat = Math.max(0, displayMatriculados);
    const insc = Math.max(0, displayInscripciones);
    const leads = Math.max(0, displayLeads);
    const pending = Math.max(0, leads - mat - insc);

    const slices = [
      {
        name: 'Leads sin Conversión / Pendientes',
        short: 'Pendientes',
        value: pending,
        color: '#475569',
        desc: `${formatInt(pending)} leads`
      }
    ];

    if (insc > 0) {
      slices.push({
        name: 'Inscritos (Sin Pago)',
        short: 'Inscritos',
        value: insc,
        color: '#F59E0B',
        desc: `${formatInt(insc)} registrados sin pago`
      });
    }

    slices.push({
      name: 'Matriculados',
      short: 'Matriculados',
      value: mat,
      color: '#10B981',
      desc: `${formatInt(mat)} matrículas`
    });

    const total = slices.reduce((acc, s) => acc + s.value, 0) || 1;
    return {
      hasInscripciones: insc > 0,
      slices: slices.map(s => ({ ...s, pct: (s.value / total) * 100 }))
    };
  }, [displayLeads, displayInscripciones, displayMatriculados]);

  const codeTextColor = getTematicaTextColorOnDark(detail.tematicaColor);
  const wspSharePct =
    detail.totalLeadsGeneral > 0 ? (detail.leadsWsp / detail.totalLeadsGeneral) * 100 : 0;

  return (
    <div className="h-full flex flex-col gap-2 min-h-0 overflow-hidden">
      {/* 1. Cabecera: Volver a Campañas + Producto + Filtros por Mes */}
      <div className="shrink-0 dashboard-card px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#212C67] hover:btn-glow-primary text-white text-xs font-bold transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver a Campañas</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono-num text-sm font-extrabold" style={{ color: codeTextColor }}>
                {detail.codigo}
              </span>
              <ThemeBadge tematica={detail.tematica} color={detail.tematicaColor} />
              <span className="px-2 py-0.5 rounded bg-[#212C67] text-sky-200 text-[10px] font-semibold">
                {detail.tipo} · Ciclo {detail.ciclo}
              </span>
              <select
                value={detail.codigo}
                onChange={e => onSelectProduct?.(e.target.value)}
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
            <p className="text-xs text-slate-200 font-medium truncate max-w-[360px] xl:max-w-[520px]" title={detail.programa}>
              {detail.programa}
            </p>
          </div>
        </div>

        {/* Selector de Meses Activos del Producto */}
        <div className="inline-flex items-center gap-1 bg-[#0F1733]/90 border border-white/[0.06] rounded-full px-1.5 py-0.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setSelectedMes('GENERAL')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
              selectedMes === 'GENERAL' ? 'btn-glow-primary text-white' : 'text-slate-200 hover:text-white'
            }`}
          >
            General
          </button>
          {detail.activeMonths.map(m => (
            <button
              key={m.mesKey}
              type="button"
              onClick={() => setSelectedMes(prev => (prev === m.mesKey ? 'GENERAL' : m.mesKey))}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                selectedMes === m.mesKey ? 'btn-glow-primary text-white' : 'text-white hover:bg-white/10'
              }`}
              title={`Ver solo ${m.mes} ${m.anio}`}
            >
              {m.mes}
            </button>
          ))}
        </div>
      </div>

      {/* 2. 5 Tarjetas KPI del Producto (General o Mes seleccionado) */}
      <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <ContosoKpiCard
          title={activeMonthObj ? `Leads · ${activeMonthObj.mes}` : 'Leads Totales'}
          value={formatInt(displayLeads)}
          subLabel={
            activeMonthObj
              ? `Acumulado al corte: ${formatInt(activeMonthObj.leadsAcum)}`
              : detail.leadsWsp > 0
              ? `Form: ${formatInt(detail.leadsForm)} · WSP: ${formatInt(detail.leadsWsp)}`
              : '100% Formulario Meta Ads'
          }
          subColor={detail.leadsWsp > 0 && !activeMonthObj ? '#34D399' : '#93C5FD'}
          icon={Users}
          sparkColor="#38BDF8"
          accentBorderColor="#38BDF8"
          sparkValues={detail.activeMonths.map(m => m.leads)}
        />

        <ContosoKpiCard
          title="Inscritos"
          value={formatInt(displayInscripciones)}
          subLabel={displayInscripciones > 0 ? 'Sin pago aún' : 'Sin inscritos reg.'}
          subColor={displayInscripciones > 0 ? '#FBBF24' : '#94A3B8'}
          icon={UserCheck}
          sparkColor="#F59E0B"
          accentBorderColor="#F59E0B"
        />

        <ContosoKpiCard
          title={activeMonthObj ? `Matriculados · ${activeMonthObj.mes}` : 'Matriculados'}
          value={displayMatriculados === null ? 'Sin dato' : formatInt(displayMatriculados)}
          subLabel={
            activeMonthObj
              ? `Acum. corte: ${formatInt(activeMonthObj.matriculadosAcum)} (Meta ${detail.metaMat})`
              : `Meta: ${formatInt(detail.metaMat)} alumnos`
          }
          subColor="#34D399"
          icon={GraduationCap}
          sparkColor="#34D399"
          accentBorderColor="#34D399"
          sparkValues={detail.activeMonths.map(m => m.matriculados)}
        />

        <ContosoKpiCard
          title={activeMonthObj ? `CPL · ${activeMonthObj.mes}` : 'CPL Promedio'}
          value={displayCpl === null ? '—' : formatCurrency(displayCpl, 2)}
          subLabel={
            activeMonthObj
              ? `Gasto mes: ${formatCurrency(displayGasto, 0)}`
              : detail.maxCplMonth
              ? `Máx: ${formatCurrency(detail.maxCplMonth.cpl, 2)} (${detail.maxCplMonth.mes})`
              : `Gasto: ${formatCurrency(displayGasto, 0)}`
          }
          extraSubLabel={
            !activeMonthObj && detail.minCplMonth
              ? `Mín: ${formatCurrency(detail.minCplMonth.cpl, 2)} (${detail.minCplMonth.mes})`
              : undefined
          }
          subColor="#93C5FD"
          icon={Target}
          sparkColor="#60A5FA"
          accentBorderColor="#60A5FA"
          sparkValues={detail.activeMonths.map(m => m.cpl)}
        />

        <ContosoKpiCard
          title={activeMonthObj ? `Conversión · ${activeMonthObj.mes}` : 'Tasa Conversión'}
          value={displayConv === null ? '—' : formatPct(displayConv, 2)}
          subLabel="Matriculados / Leads"
          subColor="#2DD4BF"
          icon={Percent}
          sparkColor="#2DD4BF"
          accentBorderColor="#2DD4BF"
          sparkValues={detail.activeMonths.map(m => m.tc)}
        />
      </div>

      {/* 3. Cuerpo Inferior: Dona Centrada + Leyenda Abajo (Izquierda) + Evolución Mensual estilo ref (Derecha) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
        {/* Izquierda: Distribución del Embudo centrada, más grande y leyenda debajo */}
        <div className="lg:col-span-5 dashboard-card p-3 flex flex-col justify-between min-h-0">
          <div className="shrink-0 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-white">
                Distribución del Embudo {activeMonthObj ? `(${activeMonthObj.mes})` : '(Histórico)'}
              </h3>
              <p className="text-[10px] text-slate-400">
                {funnelData.hasInscripciones
                  ? '3 etapas: Pendientes, Inscritos sin pago y Matriculados'
                  : '2 etapas: Pendientes y Matriculados (sin inscritos registrados)'}
              </p>
            </div>
            {detail.leadsWsp > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[#34D399] text-[10px] font-bold shrink-0">
                <MessageCircle className="w-3 h-3" />
                WSP: {formatInt(detail.leadsWsp)} ({formatPct(wspSharePct, 1)})
              </span>
            )}
          </div>

          {/* Torta centrada y grande */}
          <div className="flex-1 min-h-[210px] w-full relative flex items-center justify-center my-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={funnelData.slices}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius="55%"
                  outerRadius="88%"
                  paddingAngle={2}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {funnelData.slices.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v, name) => [formatInt(v), name]}
                  contentStyle={{
                    backgroundColor: '#0B1124',
                    borderColor: '#38BDF8',
                    borderRadius: '8px',
                    color: '#FFFFFF',
                    fontSize: '11px'
                  }}
                  itemStyle={{ color: '#FFFFFF', fontWeight: 700 }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono-num text-xl font-extrabold text-white">
                {formatInt(displayLeads)}
              </span>
              <span className="text-[10px] text-slate-400 font-semibold">Leads</span>
            </div>
          </div>

          {/* Leyenda debajo de la torta */}
          <div className={`shrink-0 grid gap-1.5 ${funnelData.hasInscripciones ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {funnelData.slices.map(s => (
              <div
                key={s.name}
                className="rounded-lg bg-[#0B1229]/85 border border-white/[0.06] px-2.5 py-1.5 flex items-start gap-2 min-w-0"
              >
                <span className="w-2.5 h-2.5 rounded-xs mt-0.5 shrink-0" style={{ backgroundColor: s.color }} />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-white truncate">{s.short}</div>
                  <div className="font-mono-num text-[11px] font-extrabold text-sky-300 truncate">
                    {formatPct(s.pct, 1)} · {formatInt(s.value)}
                  </div>
                  <div className="text-[8.5px] text-slate-400 truncate">{s.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Derecha: Evolución Mensual estilo 2da imagen + Leyenda abajo */}
        <div className="lg:col-span-7 dashboard-card p-3 flex flex-col min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1 shrink-0">
            <div>
              <h3 className="text-xs font-bold text-white">
                Evolución Mensual: Leads vs. Matriculados
              </h3>
              <p className="text-[10px] text-slate-400 uppercase tracking-wide">
                Tasa de conversión por mes (%) · Clic en cualquier mes para filtrar
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-[180px]">
            {detail.activeMonths.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Este producto no tiene cortes mensuales en el Excel de Leads activos (solo consolidado total).
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={detail.activeMonths}
                  margin={{ top: 26, right: 16, left: 10, bottom: 2 }}
                  onClick={state => {
                    const mesKey = state?.activePayload?.[0]?.payload?.mesKey;
                    if (mesKey) {
                      setSelectedMes(prev => (prev === mesKey ? 'GENERAL' : mesKey));
                    }
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.08)" vertical={false} />
                  <XAxis
                    dataKey="mes"
                    tick={{ fontSize: vp.tickFont, fill: '#CBD5E1', fontWeight: 700 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    hide
                    domain={[0, dataMax => Math.max(10, Math.ceil((dataMax || 10) * 1.35))]}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    hide
                    domain={[0, dataMax => Math.max(1, (dataMax || 1) * 1.2)]}
                    padding={{ top: 12, bottom: Math.round(95 * vp.scale) }}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload;
                      return (
                        <div className="rounded-lg bg-[#0B1124]/95 border border-[#38BDF8]/40 px-2.5 py-1.5 text-[0.71rem] text-white shadow-xl space-y-0.5">
                          <div className="font-bold text-[#38BDF8]">{row.mes} {row.anio}</div>
                          <div>Leads: <span className="font-mono-num font-bold text-[#22D3EE]">{formatInt(row.leads)}</span></div>
                          <div>Matriculados: <span className="font-mono-num font-bold text-[#34D399]">{formatInt(row.matriculados)}</span></div>
                          <div>CPL mes: <span className="font-mono-num font-bold">{row.cpl ? formatCurrency(row.cpl, 2) : '—'}</span></div>
                          <div>Tasa Conv.: <span className="font-mono-num font-bold">{formatPct(row.tc, 2)}</span></div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="leads"
                    name="Leads"
                    barSize={Math.max(18, Math.round(26 * vp.scale))}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                    className="cursor-pointer"
                  >
                    {detail.activeMonths.map((entry, idx) => (
                      <Cell
                        key={idx}
                        fill={selectedMes === 'GENERAL' || selectedMes === entry.mesKey ? '#38BDF8' : 'rgba(56, 189, 248, 0.32)'}
                      />
                    ))}
                    <LabelList dataKey="leads" position="top" fill="#38BDF8" fontSize={vp.tickFont} fontWeight={700} />
                  </Bar>
                  <Bar
                    yAxisId="left"
                    dataKey="matriculados"
                    name="Matriculados"
                    barSize={Math.max(14, Math.round(20 * vp.scale))}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                    className="cursor-pointer"
                  >
                    {detail.activeMonths.map((entry, idx) => (
                      <Cell
                        key={idx}
                        fill={selectedMes === 'GENERAL' || selectedMes === entry.mesKey ? '#34D399' : 'rgba(52, 211, 153, 0.32)'}
                      />
                    ))}
                    <LabelList dataKey="matriculados" position="top" fill="#34D399" fontSize={vp.tickFont} fontWeight={700} />
                  </Bar>
                  <Line
                    yAxisId="right"
                    type="linear"
                    dataKey="tc"
                    name="Tasa de Conversión (TC)"
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    dot={{ r: 4 * vp.scale, fill: '#FFFFFF', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                    isAnimationActive={false}
                  >
                    <LabelList
                      dataKey="tc"
                      position="top"
                      offset={Math.round(8 * vp.scale)}
                      formatter={v => `${Number(v).toFixed(1)}% TC`}
                      fill="#F1F5F9"
                      fontSize={vp.tickFont}
                      fontWeight={700}
                    />
                  </Line>
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Leyenda debajo de la gráfica de barras */}
          <div className="shrink-0 pt-1.5 mt-1 border-t border-white/[0.06] flex flex-wrap items-center justify-center gap-5 text-[10.5px] font-semibold">
            <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
              <span className="w-3 h-3 rounded-xs bg-[#38BDF8]" />
              Leads
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
              <span className="w-3 h-3 rounded-xs bg-[#34D399]" />
              Matriculados
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#F1F5F9]">
              <span className="w-3 h-3 rounded-full bg-white inline-block" />
              Tasa de Conversión (TC)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
