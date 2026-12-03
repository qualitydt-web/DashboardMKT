import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Layers,
  Target,
  SlidersHorizontal,
  RotateCcw,
  Search,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight
} from 'lucide-react';
import ContosoKpiCard from './ContosoKpiCard.jsx';
import {
  formatInt,
  formatPct,
  TEMATICAS_COLORS,
  TEMATICAS_SHORT,
  getMatriculadosStatus,
  getTematicaTextColorOnDark
} from '../utils/formatters.js';
import { groupProgramCuts, ratio, sumBy } from '../utils/dashboardMetrics.js';

const CANONICAL_TYPES = [
  'CURSO',
  'CURSO PREGRADO',
  'DIPLOMATURA',
  'MAESTRÍA',
  'PROGRAMA',
  'PROGRAMA INTERNACIONAL',
  'TALLER'
];

export default function SemaforoView({
  cohorts,
  monthlySnapshots,
  catalogs,
  selectedMes,
  onSelectMes,
  selectedTematica,
  onSelectTematica,
  onSelectProduct
}) {
  const [advancedOpen, setAdvancedOpen] = useState(Boolean(selectedTematica && selectedTematica !== 'ALL'));
  const [localTematicaFilter, setLocalTematicaFilter] = useState(selectedTematica || 'ALL');
  const [tipoFilter, setTipoFilter] = useState('ALL');
  const [codeQuery, setCodeQuery] = useState('');
  const [page, setPage] = useState(1);

  const tematicaFilter = selectedTematica ?? localTematicaFilter;
  const setTematicaFilter = val => {
    setLocalTematicaFilter(val);
    onSelectTematica?.(val);
  };

  useEffect(() => {
    if (selectedTematica && selectedTematica !== 'ALL') {
      setLocalTematicaFilter(selectedTematica);
      setAdvancedOpen(true);
      setPage(1);
    }
  }, [selectedTematica]);

  const monthsList = catalogs?.mesesDisponibles || [];
  const tematicasList = catalogs?.tematicas || Object.keys(TEMATICAS_COLORS);

  const activeAdvCount = [
    tematicaFilter !== 'ALL',
    tipoFilter !== 'ALL',
    codeQuery.trim().length > 0
  ].filter(Boolean).length;

  const {
    filteredItems,
    greenCount,
    orangeCount,
    redCount,
    withGoal,
    goal,
    goalEnrollments,
    maxMat,
    sparkTrends
  } = useMemo(() => {
    const cohortByCode = new Map((cohorts || []).map(c => [c.codificacion, c]));

    const historyByCode = groupProgramCuts(monthlySnapshots.filter(ms => Number(ms.anio) === 2026));

    // 2. Construir lista base según modo "ACUMULADO" o mes específico de la hoja Excel
    let rawList = [];

    if (selectedMes === 'ACUMULADO') {
      rawList = (cohorts || []).map(c => {
        const lastCut = historyByCode.get(c.codificacion)?.findLast(cut => cut.matriculados !== null);
        return {
          codigoBase: c.codificacion,
          programa: c.programa,
          tematica: c.tematica,
          tematicaColor: c.tematicaColor,
          tipo: c.tipo,
          matriculados: c.matriculaRegistrada === false ? null : c.matriculados,
          meta: c.metaMatriculados,
          delta: lastCut && c.matriculaRegistrada !== false ? c.matriculados - lastCut.matriculados : null,
          prevRefLabel: lastCut?.mesLabel
        };
      });
    } else {
      // Solo los cursos que están en esa hoja mensual del Excel
      for (const [code, hist] of historyByCode.entries()) {
        const idx = hist.findIndex(x => x.mesKey === selectedMes);
        if (idx === -1) continue;
        const cur = hist[idx];
        const cohort = cohortByCode.get(code);
        const prev = hist.slice(0, idx).findLast(cut => cut.matriculados !== null);

        rawList.push({
          codigoBase: code,
          programa: cohort?.programa || cur.programa,
          tematica: cohort?.tematica || cur.tematica,
          tematicaColor: cohort?.tematicaColor || cur.tematicaColor,
          tipo: cohort?.tipo || cur.tipo,
          matriculados: cur.matriculados,
          meta: cur.meta,
          delta: prev && cur.matriculados !== null ? cur.matriculados - prev.matriculados : null,
          prevRefLabel: prev?.mesLabel
        });
      }
    }

    // 3. Aplicar filtros avanzados (Temática, Tipo, Búsqueda por código)
    const q = codeQuery.trim().toLowerCase();
    const filtered = rawList.filter(item => {
      if (tematicaFilter !== 'ALL' && item.tematica !== tematicaFilter) return false;
      if (tipoFilter !== 'ALL' && item.tipo !== tipoFilter) return false;
      if (q) {
        const hit =
          item.codigoBase.toLowerCase().includes(q) ||
          String(item.programa || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    // 4. Ordenar empezando por Verde (>=16), luego Naranja (10-15) y luego Rojo (<10)
    const rankOf = m => (m === null ? 3 : m >= 16 ? 0 : m >= 10 ? 1 : 2);
    filtered.sort((a, b) => {
      const ra = rankOf(a.matriculados);
      const rb = rankOf(b.matriculados);
      if (ra !== rb) return ra - rb;
      if (b.matriculados !== a.matriculados) return b.matriculados - a.matriculados;
      return a.codigoBase.localeCompare(b.codigoBase);
    });

    const greens = filtered.filter(x => x.matriculados >= 16).length;
    const oranges = filtered.filter(x => x.matriculados >= 10 && x.matriculados <= 15).length;
    const reds = filtered.filter(x => x.matriculados !== null && x.matriculados < 10).length;
    const withGoal = filtered.filter(x => x.meta > 0);
    const highestMat = Math.max(20, ...filtered.map(x => x.matriculados));

    // 5. Sparklines reales por mes (para las 5 tarjetas Contoso)
    const gSpark = [];
    const oSpark = [];
    const rSpark = [];
    const cSpark = [];
    for (const m of monthsList) {
      let g = 0;
      let o = 0;
      let r = 0;
      let cCount = 0;
      for (const [code, hist] of historyByCode.entries()) {
        const snap = hist.find(h => h.mesKey === m.key);
        if (!snap) continue;
        const coh = cohortByCode.get(code);
        const t = coh?.tematica || snap.tematica;
        const tp = coh?.tipo || snap.tipo;
        if (tematicaFilter !== 'ALL' && t !== tematicaFilter) continue;
        if (tipoFilter !== 'ALL' && tp !== tipoFilter) continue;
        if (q && !code.toLowerCase().includes(q) && !String(coh?.programa || snap.programa || '').toLowerCase().includes(q)) continue;
        cCount++;
        if (snap.matriculados === null) continue;
        if (snap.matriculados >= 16) g++;
        else if (snap.matriculados >= 10) o++;
        else r++;
      }
      gSpark.push(g);
      oSpark.push(o);
      rSpark.push(r);
      cSpark.push(cCount);
    }

    return {
      filteredItems: filtered,
      greenCount: greens,
      orangeCount: oranges,
      redCount: reds,
      withGoal: withGoal.length,
      goal: sumBy(withGoal, 'meta'),
      goalEnrollments: sumBy(withGoal, 'matriculados'),
      maxMat: highestMat,
      sparkTrends: { gSpark, oSpark, rSpark, cSpark }
    };
  }, [cohorts, monthlySnapshots, selectedMes, tematicaFilter, tipoFilter, codeQuery, monthsList]);

  // Capacidad sin scroll: hasta 34 cursos por vista (17 izq + 17 der; 30 si la barra avanzada está abierta)
  const rowsPerColumn = advancedOpen ? 15 : 17;
  const pageCapacity = rowsPerColumn * 2;
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageCapacity));
  const safePage = Math.min(page, totalPages);
  const pageSlice = filteredItems.slice((safePage - 1) * pageCapacity, safePage * pageCapacity);
  const half = Math.ceil(pageSlice.length / 2);
  const leftItems = pageSlice.slice(0, half);
  const rightItems = pageSlice.slice(half);

  const totalCount = Math.max(1, filteredItems.length);
  const currentMonthLabel =
    selectedMes === 'ACUMULADO'
      ? 'Acumulado 2026'
      : `Hoja ${monthsList.find(m => m.key === selectedMes)?.label || selectedMes}`;

  const renderDeltaBadge = item => {
    if (item.delta === null) {
      return (
        <span className="text-[10px] font-semibold text-slate-400" title="Sin comparación disponible">
          —
        </span>
      );
    }
    if (item.delta > 0) {
      return (
        <span
          className="text-[0.71rem] font-bold text-[#22C55E]"
          title={`Subió ${item.delta} matrículas respecto a ${item.prevRefLabel}`}
        >
          ▲ +{item.delta}
        </span>
      );
    }
    if (item.delta < 0) {
      return (
        <span
          className="text-[0.71rem] font-bold text-[#F87171]"
          title={`Variación ${item.delta} respecto a ${item.prevRefLabel}`}
        >
          ▼ {item.delta}
        </span>
      );
    }
    return (
      <span
        className="text-[0.65rem] font-semibold text-slate-400"
        title={`Sin variación respecto a ${item.prevRefLabel}`}
      >
        = 0
      </span>
    );
  };

  const renderSemaphoreTable = (rows, panelTitle) => (
    <div className="dashboard-card px-3 py-2 flex flex-col min-h-0">
      <div className="grid grid-cols-[7.2rem_1fr_4rem] gap-2 items-center pb-1.5 mb-1 border-b border-[#253470] text-[0.58rem] font-bold uppercase tracking-wider text-slate-300 shrink-0">
        <span>{panelTitle}</span>
        <span>Matrículas (Clic = Detalle)</span>
        <span className="text-right">Vs. corte</span>
      </div>

      {rows.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
          Sin cursos en este bloque
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col justify-start gap-1 overflow-hidden">
          {rows.map(item => {
            const st = getMatriculadosStatus(item.matriculados);
            const barPct = item.matriculados > 0 ? Math.max(4, (item.matriculados / maxMat) * 84) : 2;
            const codeColor = getTematicaTextColorOnDark(item.tematicaColor);
            return (
              <button
                key={item.codigoBase}
                type="button"
                onClick={() => onSelectProduct(item.codigoBase, selectedMes)}
                title={`${item.codigoBase} · ${item.programa} · ${item.tematica} · ${item.tipo}`}
                className="flex-1 max-h-[3.25rem] min-h-[1.25rem] w-full grid grid-cols-[7.2rem_1fr_4rem] gap-2 items-center px-1.5 py-[1px] rounded hover:bg-[#212E6E] cursor-pointer group text-left"
              >
                {/* Código del producto coloreado según su Temática */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.tematicaColor || '#4B90EB' }}
                  />
                  <span
                    className="font-mono-num text-[0.71rem] font-extrabold truncate tracking-tight group-hover:underline"
                    style={{ color: codeColor }}
                  >
                    {item.codigoBase}
                  </span>
                </div>

                {/* Barra horizontal del Semáforo + Matrículas */}
                <div className="h-[72%] min-h-[1.05rem] max-h-[2.1rem] bg-[#0B1033] rounded px-1.5 flex items-center gap-2 overflow-hidden border border-[#1E2B63]">
                  <div
                    className="h-[58%] min-h-[0.55rem] rounded-xs shrink-0"
                    style={{
                      width: `${barPct}%`,
                      backgroundColor: item.matriculados === null ? '#959EA9' : st.color
                    }}
                  />
                  <span className="font-mono-num text-[0.71rem] font-bold text-white shrink-0">
                    {item.matriculados === null ? 'Sin dato' : formatInt(item.matriculados)}
                  </span>
                  <ArrowUpRight className="w-3 h-3 text-sky-300 opacity-0 group-hover:opacity-100 ml-auto shrink-0 transition" />
                </div>

                {/* Variación respecto al mes anterior */}
                <div className="font-mono-num text-right shrink-0">
                  {renderDeltaBadge(item)}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="h-full flex flex-col gap-2 min-h-0">
      {/* Barra superior: Píldoras de Mes (como la imagen) + Botón Filtro Avanzado */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 bg-[#0C143D] border border-white/[0.06] rounded-full px-1.5 py-1 shadow-md overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              onSelectMes('ACUMULADO');
              setPage(1);
            }}
            className={`px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer whitespace-nowrap ${
              selectedMes === 'ACUMULADO'
                ? 'btn-glow-primary text-white shadow-xs'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            Acumulado
          </button>
          {monthsList.map(m => (
            <button
              key={m.key}
              type="button"
              onClick={() => {
                onSelectMes(m.key);
                setPage(1);
              }}
              className={`px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                selectedMes === m.key
                  ? 'btn-glow-primary text-white shadow-xs'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {totalPages > 1 && (
            <div className="inline-flex items-center gap-1 dashboard-card px-2 py-1 text-[11px] font-semibold text-slate-200">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="p-0.5 rounded hover:bg-white/10 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                title="Página anterior"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono-num px-1">
                Vista {safePage}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="p-0.5 rounded hover:bg-white/10 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                title="Página siguiente"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setAdvancedOpen(v => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer shadow-sm ${
              advancedOpen || activeAdvCount > 0
                ? 'btn-glow-primary border-[#38BDF8] text-white'
                : 'bg-[#0F1733]/90 border-white/[0.06] text-slate-200 hover:bg-[#1C2663]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filtro Avanzado</span>
            {activeAdvCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-white text-[#131A4A] text-[10px] font-extrabold">
                {activeAdvCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Barra desplegable de Filtro Avanzado (Temática + Tipo canónico + Código) */}
      {advancedOpen && (
        <div className="shrink-0 dashboard-card px-3 py-2 flex flex-wrap items-center gap-3 shadow-md">
          <div className="flex items-center gap-2">
            <label className="text-[11px] font-semibold text-slate-300">Temática:</label>
            <select
              value={tematicaFilter}
              onChange={e => {
                setTematicaFilter(e.target.value);
                setPage(1);
              }}
              className="text-xs py-1 px-2.5 rounded-lg border border-[#32458F] bg-[#0F1733]/90 text-white focus:outline-none focus:border-[#38BDF8] cursor-pointer"
            >
              <option value="ALL">Todas las temáticas</option>
              {tematicasList.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-[11px] font-semibold text-slate-300">Tipo:</label>
            <select
              value={tipoFilter}
              onChange={e => {
                setTipoFilter(e.target.value);
                setPage(1);
              }}
              className="text-xs py-1 px-2.5 rounded-lg border border-[#32458F] bg-[#0F1733]/90 text-white focus:outline-none focus:border-[#38BDF8] cursor-pointer"
            >
              <option value="ALL">Todos los tipos</option>
              {CANONICAL_TYPES.map(tp => (
                <option key={tp} value={tp}>
                  {tp}
                </option>
              ))}
            </select>
          </div>

          <div className="relative flex-1 min-w-[170px] max-w-[240px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={codeQuery}
              onChange={e => {
                setCodeQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Filtrar código (ej. MGPC, QEDU)..."
              className="w-full pl-8 pr-2.5 py-1 text-xs rounded-lg border border-[#32458F] bg-[#0F1733]/90 text-white placeholder:text-slate-400 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          {activeAdvCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setTematicaFilter('ALL');
                setTipoFilter('ALL');
                setCodeQuery('');
                setPage(1);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#212C67] hover:btn-glow-primary text-xs font-semibold text-white transition cursor-pointer ml-auto"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Limpiar</span>
            </button>
          )}
        </div>
      )}

      {/* Indicadores de avance de matrícula */}
      <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <ContosoKpiCard
          title="Verde · Umbral 16+"
          value={formatInt(greenCount)}
          subLabel={`${filteredItems.length > 0 ? ((greenCount / totalCount) * 100).toFixed(1) : '0.0'}% del total`}
          subColor="#22C55E"
          icon={CheckCircle2}
          sparkColor="#22C55E"
          sparkValues={sparkTrends.gSpark}
          accentBorderColor="#10B981"
        />

        <ContosoKpiCard
          title="Naranja · Progreso (10–15)"
          value={formatInt(orangeCount)}
          subLabel={`${filteredItems.length > 0 ? ((orangeCount / totalCount) * 100).toFixed(1) : '0.0'}% del total`}
          subColor="#FF8A4C"
          icon={Clock}
          sparkColor="#FF6E26"
          sparkValues={sparkTrends.oSpark}
          accentBorderColor="#FF6E26"
        />

        <ContosoKpiCard
          title="Rojo · Bajo Umbral (<10)"
          value={formatInt(redCount)}
          subLabel={`${filteredItems.length > 0 ? ((redCount / totalCount) * 100).toFixed(1) : '0.0'}% en alerta`}
          subColor="#F87171"
          icon={AlertTriangle}
          sparkColor="#F43F5E"
          sparkValues={sparkTrends.rSpark}
          accentBorderColor="#EF4444"
        />

        <ContosoKpiCard
          title="Ediciones en el corte"
          value={formatInt(filteredItems.length)}
          subLabel={`${currentMonthLabel} · ${filteredItems.length - greenCount - orangeCount - redCount} sin dato`}
          subColor="#38BDF8"
          icon={Layers}
          sparkColor="#38BDF8"
          sparkValues={sparkTrends.cSpark}
          accentBorderColor="#38BDF8"
        />

        <ContosoKpiCard
          title="Avance vs. meta total"
          value={goal > 0 ? formatPct(ratio(goalEnrollments * 100, goal)) : '—'}
          subLabel={goal > 0 ? `${formatInt(goalEnrollments)} de ${formatInt(goal)} · ${withGoal} ed.` : 'Sin datos para comparar'}
          subColor="#34D399"
          icon={Target}
          sparkColor="#38BDF8"
          accentBorderColor="#6366F1"
        />
      </div>

      {/* Doble Tabla Mitad y Mitad sin Scroll */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        {renderSemaphoreTable(leftItems, 'Código (Bloque 1)')}
        {renderSemaphoreTable(rightItems, 'Código (Bloque 2)')}
      </div>

      {/* Leyenda horizontal compacta de colores de código por temática */}
      <div className="shrink-0 dashboard-card px-3 py-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[0.65rem]">
        <span className="font-bold text-slate-300 uppercase tracking-wider">Color del Código = Temática:</span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          {Object.entries(TEMATICAS_COLORS).map(([tName, hex]) => (
            <span key={tName} className="inline-flex items-center gap-1 font-semibold" style={{ color: getTematicaTextColorOnDark(hex) }}>
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: hex }} />
              {TEMATICAS_SHORT[tName] || tName}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
