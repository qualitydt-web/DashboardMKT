import React from 'react';
import { X, CalendarDays, Users, Target } from 'lucide-react';
import ThemeBadge from './ThemeBadge.jsx';
import {
  formatCurrency,
  formatCompactCurrency,
  formatInt,
  formatPct,
  formatRoas,
  getRoiRoasStatus
} from '../utils/formatters.js';

const isNum = v => typeof v === 'number' && Number.isFinite(v);

function Stat({ label, value, hint, tone }) {
  return (
    <div className="rounded-lg border border-[var(--border-card)] bg-[var(--bg-card-hover)] px-3 py-2 min-w-0">
      <div className="text-[11px] text-[#94A3B8] truncate">{label}</div>
      <div className={`mt-0.5 text-[15px] font-semibold font-mono-num whitespace-nowrap ${tone || 'text-white'}`}>{value}</div>
      {hint && <div className="text-[10.5px] text-[#64748B] truncate">{hint}</div>}
    </div>
  );
}

function Progress({ label, pct, detail, color = '#3B82F6' }) {
  const shown = isNum(pct) ? pct : null;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[11px]">
        <span className="text-[#94A3B8]">{label}</span>
        <span className="font-mono-num font-semibold text-white">{shown === null ? '—' : formatPct(shown, 0)}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-[#0C1528] overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{ width: `${Math.min(100, Math.max(0, shown || 0))}%`, backgroundColor: color }}
        />
      </div>
      {detail && <div className="mt-0.5 text-[10.5px] text-[#64748B] font-mono-num">{detail}</div>}
    </div>
  );
}

/**
 * Panel de detalle estadístico de una edición seleccionada en el Semáforo ROAS.
 */
export default function ProductStatsPanel({ cohort, rank, total, portfolioRoas, onClose }) {
  if (!cohort) return null;
  const st = getRoiRoasStatus(cohort.roas);
  const roasTone = st.level === 'green' ? 'text-[#34D399]' : 'text-[#F87171]';
  const ticket = cohort.matriculados > 0 ? cohort.ingresoReal / cohort.matriculados : null;
  const vsPortfolio = isNum(portfolioRoas) && portfolioRoas > 0 ? (cohort.roas / portfolioRoas) * 100 - 100 : null;
  const overBudget = isNum(cohort.pctPresupuestoUsado) && cohort.pctPresupuestoUsado > 100;
  const fecha = cohort.fechaInicio
    ? new Date(`${cohort.fechaInicio}T00:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' })
    : null;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5">
      {/* Encabezado */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="section-label mb-1">Detalle de la edición</div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[15px] font-semibold text-white tracking-[-0.01em]">{cohort.codificacion}</span>
            <ThemeBadge tematica={cohort.tematica} color={cohort.tematicaColor} />
          </div>
          <p className="card-subtitle mt-0.5 line-clamp-2" title={cohort.programa}>{cohort.programa}</p>
          <p className="text-[10.5px] text-[#64748B] mt-0.5">
            {[cohort.tipo, cohort.ciclo && `Ciclo ${cohort.ciclo}`, cohort.sesion].filter(Boolean).join(' · ')}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 inline-flex items-center gap-1 h-7 px-2 rounded-md btn-ghost text-[11px] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Cerrar
          </button>
        )}
      </div>

      {/* Retorno */}
      <div className="rounded-lg border border-[var(--border-card)] bg-[var(--bg-card-hover)] px-3 py-2.5 flex items-center justify-between gap-3">
        <div>
          <div className="text-[11px] text-[#94A3B8]">ROAS referencial</div>
          <div className={`text-[26px] font-semibold font-mono-num leading-tight ${roasTone}`}>{formatRoas(cohort.roas)}</div>
          <div className="text-[10.5px] text-[#64748B]">
            ROI {cohort.roi >= 0 ? '+' : ''}{formatInt(cohort.roi)}% · {st.level === 'green' ? 'sobre' : 'bajo'} el umbral de 10x
          </div>
        </div>
        <div className="text-right">
          {rank && (
            <div className="text-[12px] text-white font-semibold">
              Puesto {rank} <span className="text-[#64748B] font-normal">de {total}</span>
            </div>
          )}
          {vsPortfolio !== null && (
            <div className={`text-[10.5px] font-mono-num ${vsPortfolio >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'}`}>
              {vsPortfolio >= 0 ? '+' : ''}{formatInt(vsPortfolio)}% vs. cartera ({formatRoas(portfolioRoas)})
            </div>
          )}
        </div>
      </div>

      {/* Métricas */}
      <div className="grid grid-cols-2 xl:grid-cols-3 gap-2">
        <Stat label="Inversión Meta" value={formatCurrency(cohort.gastoMeta, 0)} hint={`${formatInt(cohort.cantidadVuelosMeta || 0)} campaña(s)`} />
        <Stat label="Ingreso real" value={formatCompactCurrency(cohort.ingresoReal)} />
        <Stat label="Margen tras pauta" value={formatCompactCurrency(cohort.margenNetoPublicitario)} tone={cohort.margenNetoPublicitario >= 0 ? 'text-white' : 'text-[#F87171]'} />
        <Stat label="Leads Meta" value={formatInt(cohort.leadsMeta)} hint={`CPL ${formatCurrency(cohort.cpl, 2)}`} />
        <Stat label="Matriculados" value={formatInt(cohort.matriculados)} hint={`Conversión ${formatPct(cohort.tasaConversion, 1)}`} />
        <Stat label="Costo por matrícula" value={isNum(cohort.costoPorMatricula) ? formatCurrency(cohort.costoPorMatricula, 0) : '—'} hint={ticket ? `Ticket ${formatCurrency(ticket, 0)}` : undefined} />
      </div>

      {/* Avances */}
      <div className="space-y-2.5 rounded-lg border border-[var(--border-card)] px-3 py-2.5">
        <Progress
          label="Meta de matrícula"
          pct={cohort.cumplimientoMetaPct}
          detail={`${formatInt(cohort.matriculados)} de ${formatInt(cohort.metaMatriculados)} matriculados`}
          color="#3B82F6"
        />
        <Progress
          label="Ingreso vs. proyectado"
          pct={cohort.cumplimientoProyectadoPct}
          detail={`${formatCompactCurrency(cohort.ingresoReal)} de ${formatCompactCurrency(cohort.ingresoProyectado)}`}
          color="#0D9E56"
        />
        <Progress
          label="Presupuesto Meta utilizado"
          pct={cohort.pctPresupuestoUsado}
          detail={cohort.tienePresupuestoExplicito
            ? `${formatCurrency(cohort.gastoMeta, 0)} de ${formatCurrency(cohort.presupuestoAsignado, 0)} · ${cohort.estadoPresupuesto}`
            : 'Sin presupuesto asignado'}
          color={overBudget ? '#E5484D' : '#6366F1'}
        />
      </div>

      {/* Ficha */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
        {fecha && (
          <div className="flex items-center gap-1.5 text-[#94A3B8] min-w-0">
            <CalendarDays className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Inicio {fecha}</span>
          </div>
        )}
        {isNum(cohort.satisfaccion) && (
          <div className="flex items-center gap-1.5 text-[#94A3B8]">
            <Target className="w-3.5 h-3.5 shrink-0" />
            <span>Satisfacción {formatPct(cohort.satisfaccion, 0)}</span>
          </div>
        )}
        {(cohort.asesor || cohort.coordinadora) && (
          <div className="flex items-center gap-1.5 text-[#94A3B8] col-span-2 min-w-0">
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {cohort.asesor && `Asesor ${cohort.asesor}`}
              {cohort.asesor && cohort.coordinadora && ' · '}
              {cohort.coordinadora && `Coordinadora ${cohort.coordinadora}`}
            </span>
          </div>
        )}
        {cohort.frecuencia && (
          <div className="text-[#64748B] col-span-2 truncate" title={cohort.frecuencia}>{cohort.frecuencia}</div>
        )}
      </div>
    </div>
  );
}
