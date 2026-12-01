import React, { useId } from 'react';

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
  accentBorderColor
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

  return (
    <div
      className="relative px-3 py-2.5 xl:px-4 xl:py-3.5 flex flex-col justify-between overflow-hidden"
      style={{
        background: `radial-gradient(circle at 88% 18%, rgba(${rgb}, 0.18) 0%, rgba(23, 32, 56, 0.95) 62%)`,
        border: `1px solid rgba(${rgb}, 0.36)`,
        boxShadow: `0 0 18px rgba(${rgb}, 0.10), inset 0 1px 0 rgba(255, 255, 255, 0.08)`,
        borderRadius: '12px'
      }}
    >
      {/* Cabecera: Título + Ícono luminoso */}
      <div className="flex items-start justify-between gap-1.5">
        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] xl:text-[11px] font-medium text-[#94A3B8] truncate" title={title}>{title}</div>
          <div
            className="mt-1 text-base lg:text-lg xl:text-[22px] font-bold font-mono-num text-white leading-none tracking-tight whitespace-nowrap"
            style={{ textShadow: '0 0 16px rgba(255, 255, 255, 0.15)' }}
          >
            {value}
          </div>
        </div>
        {Icon && (
          <div
            className="w-7 h-7 xl:w-8 xl:h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{
              backgroundColor: `rgba(${rgb}, 0.16)`,
              border: `1px solid rgba(${rgb}, 0.35)`,
              boxShadow: `0 0 12px rgba(${rgb}, 0.25)`
            }}
          >
            <Icon className="w-3.5 h-3.5 xl:w-4 xl:h-4" style={{ color: accent }} />
          </div>
        )}
      </div>

      {/* Pie: Subtítulo coloreado + Sparkline SVG con glow */}
      <div className="mt-2 flex items-end justify-between gap-1.5">
        <div className="min-w-0 leading-tight">
          {subLabel && (
            <div
              className="text-[10px] xl:text-[10.5px] font-semibold whitespace-nowrap"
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
            className="w-[34px] xl:w-[46px] h-[16px] xl:h-[18px] shrink-0 overflow-visible"
            style={{ filter: `drop-shadow(0 0 4px rgba(${rgb}, 0.6))` }}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accent} stopOpacity="0.28" />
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
                    strokeWidth="2"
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
    </div>
  );
}
