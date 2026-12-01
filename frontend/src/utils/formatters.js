export const TEMATICAS_COLORS = {
  'Sistemas de Gestión': '#FF6E26',
  'Gerencia de Proyectos': '#41B9E4',
  'ESG y Compliance': '#B2D754',
  'Lean Six Sigma Yellow': '#FAD634',
  'Lean Six Sigma Green': '#0D9E56',
  'Lean Six Sigma Black': '#959EA9',
  'Procesos y Transformación Digital': '#F0AE19',
  'Calidad Educativa': '#AA1917',
  'Internacionales': '#81CCDD',
  'Otros': '#4B90EB'
};

export const TEMATICAS_SHORT = {
  'Sistemas de Gestión': 'Sist. Gestión',
  'Gerencia de Proyectos': 'Proyectos',
  'ESG y Compliance': 'ESG / Compl.',
  'Lean Six Sigma Yellow': 'LSS Yellow',
  'Lean Six Sigma Green': 'LSS Green',
  'Lean Six Sigma Black': 'LSS Black',
  'Procesos y Transformación Digital': 'Procesos / TD',
  'Calidad Educativa': 'Cal. Educativa',
  'Internacionales': 'Internacional',
  'Otros': 'Otros'
};

export function getContrastText(hex) {
  const lightThemes = ['#FAD634', '#B2D754', '#81CCDD', '#F0AE19'];
  return lightThemes.includes(String(hex || '').toUpperCase()) ? '#0f172a' : '#ffffff';
}

export function getTematicaTextColorOnDark(hex) {
  const upper = String(hex || '').toUpperCase();
  if (upper === '#AA1917') return '#FF6B6B'; // Calidad Educativa nítido sobre #092252
  if (upper === '#002969') return '#60A5FA';
  return hex || '#4B90EB';
}

export function classifyTematicaFallback(siglasRaw, programaRaw = '', tipoRaw = '') {
  const s = String(siglasRaw || '').trim().toUpperCase();
  const p = String(programaRaw || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const t = String(tipoRaw || '').trim().toUpperCase();
  const pick = name => ({ tematica: name, color: TEMATICAS_COLORS[name] });

  if (['SSYB', 'CESSYB'].includes(s) || p.includes('YELLOW BELT')) return pick('Lean Six Sigma Yellow');
  if (['LGB', 'SSGB'].includes(s) || p.includes('GREEN BELT')) return pick('Lean Six Sigma Green');
  if (['SSBB', 'SSSB'].includes(s) || p.includes('BLACK BELT')) return pick('Lean Six Sigma Black');
  if (['ESG', 'COMPL'].includes(s) || p.includes('COMPLIANCE') || p.includes('ESG')) return pick('ESG y Compliance');
  if (['QEDU', 'ISO21', 'GPIQED', 'GCC'].includes(s) || p.includes('EDUCATIV') || p.includes('CURRICULO')) return pick('Calidad Educativa');
  if (['STUDY', 'PIMAD'].includes(s) || t.includes('INTERNACIONAL')) return pick('Internacionales');
  if (['MGCS', 'SIG', 'SGC', 'PRSGC', 'ISO13', 'ISO27', 'QLAB', 'GCIA', 'SEC'].includes(s) || p.includes('ISO ') || p.includes('SISTEMA DE GESTION') || p.includes('SISTEMAS DE GESTION') || p.includes('INOCUIDAD') || p.includes('LABORATORIO')) return pick('Sistemas de Gestión');
  if (['MGPC', 'GPC', 'CEGPC', 'CZGPC', 'PRGPC', 'PMO', 'PCONS', 'CONS', 'DTL'].includes(s) || p.includes('PROYECTOS') || p.includes('PMI') || p.includes('PMO')) return pick('Gerencia de Proyectos');
  if (['ARAP', 'ARAPP', 'CAP', 'CQPA', 'MAP', 'IAP', 'BPM', 'CC5S'].includes(s) || p.includes('PROCESO') || p.includes('INTELIGENCIA ARTIFICIAL') || p.includes('AUTOMATIZACION') || p.includes('5S')) return pick('Procesos y Transformación Digital');
  return pick('Otros');
}

/**
 * Semáforo para Meta de Matriculados:
 * - Menor a 10 (< 10): Rojo (#DC2626)
 * - Entre 10 y 15 (10 <= m <= 15): Anaranjado (#FF6E26)
 * - 16 o más (>= 16): Verde (#0D9E56)
 */
export function getMatriculadosStatus(matriculados) {
  const m = Number(matriculados) || 0;
  if (m < 10) {
    return {
      level: 'red',
      color: '#DC2626',
      bg: 'bg-red-950/50',
      text: 'text-[#F87171]',
      border: 'border-red-500/40',
      label: 'Bajo (<10)'
    };
  }
  if (m <= 15) {
    return {
      level: 'orange',
      color: '#FF6E26',
      bg: 'bg-orange-950/50',
      text: 'text-[#FF8A4C]',
      border: 'border-orange-500/40',
      label: 'En progreso (10–15)'
    };
  }
  return {
    level: 'green',
    color: '#0D9E56',
    bg: 'bg-emerald-950/50',
    text: 'text-[#34D399]',
    border: 'border-emerald-500/40',
    label: 'Meta (16+)'
  };
}

/**
 * Semáforo Aryana para ROI y ROAS: EXCLUSIVAMENTE ROJO Y VERDE
 * Referencial PUCP (10x ROAS / 900% ROI):
 * - ROAS >= 10x: Verde (#0D9E56)
 * - ROAS < 10x: Rojo (#DC2626)
 */
export function getRoiRoasStatus(roas) {
  const r = Number(roas) || 0;
  if (r >= 10) {
    return {
      level: 'green',
      color: '#0D9E56',
      bg: 'bg-emerald-950/50',
      text: 'text-[#34D399]',
      border: 'border-emerald-500/40',
      solidBg: '#0D9E56',
      label: 'Óptimo (≥10x)'
    };
  }
  return {
    level: 'red',
    color: '#DC2626',
    bg: 'bg-red-950/50',
    text: 'text-[#F87171]',
    border: 'border-red-500/40',
    solidBg: '#DC2626',
    label: 'Bajo / En captación (<10x)'
  };
}

/**
 * Semáforo Aryana para Presupuesto:
 * - Sobrepasando presupuesto (> 100% usado o saldo < 0): Rojo (#DC2626)
 * - Dentro de presupuesto: Azul institucional (#0090DA)
 */
export function getBudgetStatus(pctUsed, saldo) {
  const over = (Number(pctUsed) || 0) > 100 || (Number(saldo) || 0) < 0;
  if (over) {
    return {
      over: true,
      color: '#DC2626',
      bg: 'bg-red-50',
      text: 'text-[#DC2626]',
      border: 'border-red-200',
      label: 'Sobregiro'
    };
  }
  return {
    over: false,
    color: '#0090DA',
    bg: 'bg-sky-50',
    text: 'text-[#0090DA]',
    border: 'border-sky-200',
    label: 'En presupuesto'
  };
}

export function formatCurrency(value, decimals = 0) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: 'PEN',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(num);
}

export function formatCompactCurrency(value) {
  const num = Number(value) || 0;
  if (Math.abs(num) >= 1_000_000) {
    return `S/ ${(num / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(num) >= 1_000) {
    return `S/ ${(num / 1_000).toFixed(1)}k`;
  }
  return formatCurrency(num, 0);
}

export function formatInt(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 }).format(num);
}

export function formatPct(value, decimals = 1) {
  const num = Number(value) || 0;
  return `${num.toFixed(decimals)}%`;
}

export function formatRoas(value) {
  const num = Number(value) || 0;
  return `${num.toFixed(2)}x`;
}

/**
 * Exporta un arreglo de objetos a CSV compatible con Excel en español (BOM UTF-8)
 */
export function exportRowsToCsv(filename, columns, rows) {
  const headers = columns.map(c => `"${String(c.header).replace(/"/g, '""')}"`).join(';');
  const lines = rows.map(row =>
    columns
      .map(col => {
        const raw = col.exportValue ? col.exportValue(row) : row[col.key];
        const clean = raw === null || raw === undefined ? '' : String(raw).replace(/"/g, '""');
        return `"${clean}"`;
      })
      .join(';')
  );
  const csvContent = '\uFEFF' + [headers, ...lines].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Estilo Glass/Neon sutil compartido por las tarjetas KPI de todos los módulos
 */
export function kpiGlowStyle(hex = '#38BDF8') {
  const clean = String(hex || '#38BDF8').replace('#', '');
  let rgb = '56, 189, 248';
  if (clean.length === 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      rgb = `${r}, ${g}, ${b}`;
    }
  }
  return {
    background: 'var(--bg-card)',
    border: '1px solid var(--border-card)',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.25)',
    borderRadius: '10px',
    '--kpi-accent': `rgb(${rgb})`
  };
}

/* Tema compartido para gráficos (Recharts) */
export const CHART_TOOLTIP = {
  contentStyle: {
    backgroundColor: '#0E1729',
    border: '1px solid rgba(148, 163, 184, 0.22)',
    borderRadius: '8px',
    color: '#E6EBF2',
    fontSize: '11px',
    boxShadow: '0 10px 30px -10px rgba(0, 0, 0, 0.6)',
    padding: '8px 10px'
  },
  itemStyle: { color: '#E6EBF2', fontWeight: 600 },
  labelStyle: { color: '#94A3B8', fontWeight: 600, marginBottom: '2px' }
};
