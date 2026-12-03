import React from 'react';
import { TEMATICAS_COLORS, TEMATICAS_SHORT } from '../utils/formatters.js';

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#4DA8EC').replace('#', '');
  if (clean.length !== 6) return `rgba(77, 168, 236, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function ThemeBadge({ tematica, color, compact = true }) {
  const label = tematica || 'Otros';
  const dotColor = color || TEMATICAS_COLORS[label] || '#4DA8EC';
  const text = compact ? TEMATICAS_SHORT[label] || label : label;

  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[0.68rem] font-medium leading-none whitespace-nowrap text-[#E2E8F0] bg-[#162040]/90 border border-white/[0.10]"
      title={label}
    >
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: dotColor }}
      />
      <span>{text}</span>
    </span>
  );
}
