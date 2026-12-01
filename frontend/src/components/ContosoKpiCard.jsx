import React, { useId } from 'react';
import { ArrowUpRight } from 'lucide-react';

function hexToRgb(hex) {
  const clean = String(hex || '#38BDF8').replace('#', '');
  if (clean.length !== 6) return '56, 189, 248';
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return '56, 189, 248';
  return `${r}, ${g}, ${b}`;
}

/**
 * Tarjeta KPI ejecutiva con acabado Glass/Neon sutil:
 * luz ambiental radial en esquina superior derecha, borde luminoso e ícono con glow.
 */
export default function ContosoKpiCard({
  title,
  value,
  subLabel,
  subColor = '#4ADE80',
  extraSubLabel,
  icon: Icon,
  sparkColor = '#38BDF8',
  sparkValues,
  accentBorderColor,
  onClick,
  actionHint
}) {
  const gradId = useId();
  const accent = accentBorderColor || sparkColor || '#38BDF8';
  const rgb = hexToRgb(accent);

  // Mantener visibles los huecos de la serie cuando falta un dato.
  const values = sparkValues ?? [];
  const recorded = values.filter(Number.isFinite);
  const min = Math.min(...recorded);
  const span = Math.max(...recorded) - min || 1;
  const segments = [];
  let segment = [];
  for (const [idx, val] of values.entries()) {
    if (!Number.isFinite(val)) {
      if (segment.length >= 2) segments.push(segment);
      segment = [];
      continue;
    }
    segment.push([
      Math.round((idx / (values.length - 1 || 1)) * 98),
      Math.round(24 - ((val - min) / span) * 20)
    ]);
  }
  if (segment.length >= 2) segments.push(segment);

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      title={actionHint}
      className={`dashboard-card relative px-3 py-2.5 xl:px-3.5 xl:py-3 flex flex-col justify-between overflow-hidden text-left transition-colors duration-150 group ${
        onClick
          ? 'cursor-pointer hover:!bg-[var(--bg-card-hover)] hover:!border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60'
          : ''
      }`}
    >
      {/* Cabecera: Título + Ícono luminoso */}
      <div className="flex items-start justify-between gap-1.5 w-full">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] xl:text-[11.5px] font-medium text-[#94A3B8]">
            <span className="truncate" title={title}>{title}</span>
            {onClick && (
              <ArrowUpRight
                className="w-3 h-3 opacity-0 -translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 group-hover:-translate-y-0.5 transition-all shrink-0"
                style={{ color: accent }}
              />
            )}
          </div>
          <div
            className="mt-1.5 text-base lg:text-lg xl:text-[22px] font-semibold font-mono-num text-white leading-none tracking-[-0.02em] whitespace-nowrap"
          >
            {value}
          </div>
        </div>
        {Icon && (
          <div
            className="w-7 h-7 rounded-md flex items-center justify-center shrink-0"
            style={{ backgroundColor: `rgba(${rgb}, 0.10)` }}
          >
            <Icon className="w-3.5 h-3.5" style={{ color: accent }} />
          </div>
        )}
      </div>

      {/* Pie: Subtítulo coloreado + Sparkline SVG con glow */}
      <div className="mt-2 w-full flex items-end justify-between gap-1.5">
        <div className="min-w-0 leading-tight">
          {subLabel && (
            <div
              className="text-[10.5px] xl:text-[11px] font-medium whitespace-nowrap"
              style={{ color: subColor }}
              title={subLabel}
            >
              {subLabel}
            </div>
          )}
          {extraSubLabel && (
            <div className="text-[9.5px] xl:text-[10px] text-[#94A3B8] font-mono-num whitespace-nowrap mt-0.5">
              {extraSubLabel}
            </div>
          )}
        </div>

        {segments.length > 0 && (
          <svg
            viewBox="0 0 98 28"
            className="w-[40px] xl:w-[56px] h-[16px] xl:h-[20px] shrink-0 overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accent} stopOpacity="0.18" />
                <stop offset="100%" stopColor={accent} stopOpacity="0.0" />
              </linearGradient>
            </defs>
            {segments.map(points => {
              const line = points.map(([x, y]) => `${x},${y}`).join(' ');
              const area = `${points[0][0]},28 ${line} ${points.at(-1)[0]},28`;
              return (
                <React.Fragment key={line}>
                  <polygon points={area} fill={`url(#${gradId})`} />
                  <polyline
                    fill="none"
                    stroke={accent}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={line}
                  />
                </React.Fragment>
              );
            })}
          </svg>
        )}
      </div>
    </Wrapper>
  );
}
