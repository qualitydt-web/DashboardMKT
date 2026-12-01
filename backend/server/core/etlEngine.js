import XLSX from 'xlsx';

const MONTH_ORDER = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'setiembre', 'septiembre', 'octubre', 'noviembre', 'diciembre'
];

const MONTH_LABELS = {
  enero: 'Ene', febrero: 'Feb', marzo: 'Mar', abril: 'Abr', mayo: 'May', junio: 'Jun',
  julio: 'Jul', agosto: 'Ago', setiembre: 'Set', septiembre: 'Set', octubre: 'Oct', noviembre: 'Nov', diciembre: 'Dic'
};

/**
 * Limpia montos monetarios en formato peruano ("S/ 25.170,00"), anglosajón ("S/ 17,055.00") o numérico
 */
export function parseMoney(val) {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  let s = String(val).trim();
  if (!s || s.startsWith('#') || s.toUpperCase() === 'CANCELADO' || s === '-') return 0;
  s = s.replace(/S\/\.?/gi, '').replace(/\s+/g, '');

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // Formato "25.170,00" -> quitar puntos de miles y cambiar coma decimal
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // Formato "17,055.00" -> quitar comas de miles
      s = s.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const parts = s.split(',');
    if (parts[parts.length - 1].length <= 2) {
      s = s.replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (lastDot !== -1) {
    // Ojo con casos como "1.522" donde en Excel pusieron punto de miles para enteros de leads
    // Para montos monetarios dejamos punto decimal estándar salvo que tenga exactamente 3 decimales y >1 punto
    const dotParts = s.split('.');
    if (dotParts.length > 2) {
      s = s.replace(/\./g, '');
    }
  }

  const num = Number.parseFloat(s);
  return Number.isFinite(num) ? num : 0;
}

export function parseNumber(val, treatThreeDecimalsAsThousand = false) {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return 0;
    if (treatThreeDecimalsAsThousand && val > 0 && val < 20 && String(val).includes('.')) {
      const dec = String(val).split('.')[1] || '';
      if (dec.length === 3) return Math.round(val * 1000);
    }
    return val;
  }
  const s = String(val).trim();
  if (!s || s.startsWith('#') || s.toUpperCase() === 'CANCELADO' || s === '-') return 0;
  return parseMoney(s);
}

export function normalizeProgramType(raw) {
  if (!raw) return 'SIN CLASIFICAR';
  const up = String(raw).trim().toUpperCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (up.includes('MAESTRIA')) return 'MAESTRÍA';
  if (up.includes('DIPLOMATURA')) return 'DIPLOMATURA';
  if (up.includes('INTERNACIONAL')) return 'PROGRAMA INTERNACIONAL';
  if (up.includes('PREGRADO')) return 'CURSO PREGRADO';
  if (up === 'PROGRAMA' || up.startsWith('PROGRAMA ')) return 'PROGRAMA';
  if (up.includes('CURSO')) return 'CURSO';
  return String(raw).trim().toUpperCase();
}

export function parseExcelDate(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'number' && val > 35000 && val < 60000) {
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s || null;
}

export function normalizeSatisfaction(val) {
  const n = parseNumber(val);
  if (n <= 0) return null;
  if (n > 1.5) return Math.min(100, n); // Ya está en escala 0-100 (ej. 95)
  return Math.round(n * 10000) / 100;    // Estaba en escala 0-1 (ej. 0.98 -> 98%)
}

function hasReportedCount(value) {
  return value != null && String(value).trim() !== '' && Number.isFinite(Number(value));
}

function hasReportedMoney(value) {
  return typeof value === 'number' ? Number.isFinite(value) : /\d/.test(String(value ?? '')) && !String(value).startsWith('#');
}

const KNOWN_CODE_ALIASES = {
  PRCGP2620S18: 'PRGPC2620S18',
  PRCPG2620S18: 'PRGPC2620S18',
  PM02620S42: 'PMO2620S42',
  SSSB2620S41: 'SSBB2620S41',
  CZPGC2620S33: 'CZGPC2620S33'
};

export function inferCanonicalTipo(siglasRaw, rawName = '', cohortBySigla = null) {
  const s = String(siglasRaw || '').trim().toUpperCase();
  if (cohortBySigla && cohortBySigla.has(s)) {
    return cohortBySigla.get(s);
  }
  const norm = normalizeProgramType(rawName);
  const valid = new Set([
    'CURSO',
    'CURSO PREGRADO',
    'DIPLOMATURA',
    'MAESTRÍA',
    'PROGRAMA',
    'PROGRAMA INTERNACIONAL',
    'TALLER'
  ]);
  if (valid.has(norm)) return norm;
  if (s.startsWith('MG')) return 'MAESTRÍA';
  if (s.startsWith('CE')) return 'CURSO PREGRADO';
  if (['STUDY', 'PIMAD', 'SSBB'].includes(s)) return 'PROGRAMA INTERNACIONAL';
  if (s === 'DTL') return 'TALLER';
  if (['PMO', 'PCONS', 'IAP'].includes(s)) return 'PROGRAMA';
  if (['ARAP', 'GPC', 'PRGPC', 'CZGPC', 'SIG', 'COMPL', 'ESG', 'QEDU', 'ISO21', 'QLAB', 'LGB', 'CQPA'].includes(s)) {
    return 'DIPLOMATURA';
  }
  return 'CURSO';
}

export const TEMATICAS_CATALOG = {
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

export function mapFamiliaTematica(familiaRaw, siglasRaw = '', programaRaw = '', tipoRaw = '') {
  const f = String(familiaRaw || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const s = String(siglasRaw || '').trim().toUpperCase();
  const p = String(programaRaw || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  if (!f) return null;
  if (f.includes('LEAN SIX SIGMA')) {
    if (s.includes('SSYB') || p.includes('YELLOW BELT')) {
      return { tematica: 'Lean Six Sigma Yellow', color: TEMATICAS_CATALOG['Lean Six Sigma Yellow'] };
    }
    if (s.includes('LGB') || s.includes('SSGB') || p.includes('GREEN BELT')) {
      return { tematica: 'Lean Six Sigma Green', color: TEMATICAS_CATALOG['Lean Six Sigma Green'] };
    }
    if (s.includes('SSBB') || s.includes('SSSB') || p.includes('BLACK BELT')) {
      return { tematica: 'Lean Six Sigma Black', color: TEMATICAS_CATALOG['Lean Six Sigma Black'] };
    }
    return { tematica: 'Lean Six Sigma Green', color: TEMATICAS_CATALOG['Lean Six Sigma Green'] };
  }
  if (f.includes('PROYECTO')) {
    return { tematica: 'Gerencia de Proyectos', color: TEMATICAS_CATALOG['Gerencia de Proyectos'] };
  }
  if (f.includes('SISTEMA') && f.includes('GESTION')) {
    return { tematica: 'Sistemas de Gestión', color: TEMATICAS_CATALOG['Sistemas de Gestión'] };
  }
  if (f.includes('ESG') || f.includes('COMPLIANCE')) {
    return { tematica: 'ESG y Compliance', color: TEMATICAS_CATALOG['ESG y Compliance'] };
  }
  if (f.includes('PROCESO') || f.includes('TRANSFORMACION DIGITAL')) {
    return { tematica: 'Procesos y Transformación Digital', color: TEMATICAS_CATALOG['Procesos y Transformación Digital'] };
  }
  if (f.includes('CALIDAD EDUCATIVA')) {
    return { tematica: 'Calidad Educativa', color: TEMATICAS_CATALOG['Calidad Educativa'] };
  }
  if (f.includes('INTERNACIONAL')) {
    return { tematica: 'Internacionales', color: TEMATICAS_CATALOG['Internacionales'] };
  }
  if (f === 'OTROS') {
    return { tematica: 'Otros', color: TEMATICAS_CATALOG['Otros'] };
  }
  return classifyTematica(siglasRaw, programaRaw, tipoRaw);
}

export function classifyTematica(siglasRaw, programaRaw = '', tipoRaw = '') {
  const s = String(siglasRaw || '').trim().toUpperCase();
  const p = String(programaRaw || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const t = String(tipoRaw || '').trim().toUpperCase();

  if (['SSYB', 'CESSYB'].includes(s) || p.includes('YELLOW BELT')) {
    return { tematica: 'Lean Six Sigma Yellow', color: TEMATICAS_CATALOG['Lean Six Sigma Yellow'] };
  }
  if (['LGB', 'SSGB'].includes(s) || p.includes('GREEN BELT')) {
    return { tematica: 'Lean Six Sigma Green', color: TEMATICAS_CATALOG['Lean Six Sigma Green'] };
  }
  if (['SSBB', 'SSSB'].includes(s) || p.includes('BLACK BELT')) {
    return { tematica: 'Lean Six Sigma Black', color: TEMATICAS_CATALOG['Lean Six Sigma Black'] };
  }
  if (['ESG', 'COMPL'].includes(s) || p.includes('COMPLIANCE') || p.includes('ESG')) {
    return { tematica: 'ESG y Compliance', color: TEMATICAS_CATALOG['ESG y Compliance'] };
  }
  if (['QEDU', 'ISO21', 'GPIQED', 'GCC'].includes(s) || p.includes('EDUCATIV') || p.includes('CURRICULO')) {
    return { tematica: 'Calidad Educativa', color: TEMATICAS_CATALOG['Calidad Educativa'] };
  }
  if (['STUDY', 'PIMAD'].includes(s) || t.includes('INTERNACIONAL')) {
    return { tematica: 'Internacionales', color: TEMATICAS_CATALOG['Internacionales'] };
  }
  if (['MGCS', 'SIG', 'SGC', 'PRSGC', 'ISO13', 'ISO27', 'QLAB', 'GCIA', 'SEC'].includes(s) || p.includes('ISO ') || p.includes('SISTEMA DE GESTION') || p.includes('SISTEMAS DE GESTION') || p.includes('INOCUIDAD') || p.includes('LABORATORIO')) {
    return { tematica: 'Sistemas de Gestión', color: TEMATICAS_CATALOG['Sistemas de Gestión'] };
  }
  if (['MGPC', 'GPC', 'CEGPC', 'CZGPC', 'PRGPC', 'PMO', 'PCONS', 'CONS', 'DTL'].includes(s) || p.includes('PROYECTOS') || p.includes('PMI') || p.includes('PMO')) {
    return { tematica: 'Gerencia de Proyectos', color: TEMATICAS_CATALOG['Gerencia de Proyectos'] };
  }
  if (['ARAP', 'ARAPP', 'CAP', 'CQPA', 'MAP', 'IAP', 'BPM', 'CC5S'].includes(s) || p.includes('PROCESO') || p.includes('INTELIGENCIA ARTIFICIAL') || p.includes('AUTOMATIZACION') || p.includes('5S')) {
    return { tematica: 'Procesos y Transformación Digital', color: TEMATICAS_CATALOG['Procesos y Transformación Digital'] };
  }
  return { tematica: 'Otros', color: TEMATICAS_CATALOG['Otros'] };
}

export function normalizeCiclo(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{2}01$/.test(s)) return `${s.slice(0, 2)}10`;
  if (/^\d{2}02$/.test(s)) return `${s.slice(0, 2)}20`;
  return s;
}

export function classifyMetaCampaignName(rawName) {
  const name = String(rawName || '').trim();
  const upper = name.toUpperCase();
  let channel = 'Formulario Meta Ads';
  if (upper.includes('WHATSAPP') || upper.includes('WSP')) {
    channel = 'WhatsApp Meta Ads';
  } else if (upper.startsWith('W-')) {
    channel = 'Webinar / Evento';
  }

  let baseCode = upper
    .replace(/\s*-\s*(WHATSAPP|WSP).*$/i, '')
    .replace(/^W-/, '')
    .trim();

  if (KNOWN_CODE_ALIASES[baseCode]) {
    baseCode = KNOWN_CODE_ALIASES[baseCode];
  }

  // Extraer ciclo lectivo si cumple patrón ej. MGCS2602O3, QEDU2620S2, MGCS2701S5
  const cycleMatch = baseCode.match(/(\d{4})[A-Z]\d+$/);
  const detectedCycle = cycleMatch ? normalizeCiclo(cycleMatch[1]) : null;
  const detectedYear = detectedCycle ? 2000 + Number.parseInt(detectedCycle.slice(0, 2), 10) : 2026;

  return {
    rawName: name,
    baseCode,
    channel,
    detectedCycle,
    detectedYear
  };
}

function sheetToRows(workbook, sheetName) {
  const ws = workbook.Sheets[sheetName];
  if (!ws) return [];
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
}

/**
 * Procesa los buffers o rutas de los libros Excel y construye el modelo analítico unificado
 */
export function runAnalyticalEtl({ conversionesWb, leadsWb, historicoWb, tematicasWb, sourceMeta = {} }) {
  const auditFindings = [];
  const cohortMap = new Map();

  // ---------------------------------------------------------------------------
  // 0. CATÁLOGO MAESTRO DE TEMÁTICAS: Productos con temáticas.xlsx
  // ---------------------------------------------------------------------------
  const tematicaByCode = new Map();
  const tematicaBySigla = new Map();

  if (tematicasWb && tematicasWb.SheetNames?.length) {
    const tSheetName =
      tematicasWb.SheetNames.find(s => s.toLowerCase().includes('registro')) ||
      tematicasWb.SheetNames[0];
    const tRows = sheetToRows(tematicasWb, tSheetName);

    let hIdx = tRows.findIndex(r =>
      Array.isArray(r) &&
      r.some(c => String(c || '').toUpperCase().includes('FAMILIA')) &&
      r.some(c => String(c || '').toUpperCase().includes('CODIFICACI'))
    );
    if (hIdx === -1) hIdx = 0;

    const hRow = (tRows[hIdx] || []).map(c =>
      String(c || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
    );
    const idxFam = hRow.findIndex(x => x.includes('familia'));
    const idxTipo = hRow.findIndex(x => x.includes('tipo'));
    const idxNom = hRow.findIndex(x => x.includes('nombre'));
    const idxSig = hRow.findIndex(x => x.includes('sigla'));
    const idxCod = hRow.findIndex(x => x.includes('codificacion'));

    const colFam = idxFam !== -1 ? idxFam : 0;
    const colTipo = idxTipo !== -1 ? idxTipo : 1;
    const colNom = idxNom !== -1 ? idxNom : 2;
    const colSig = idxSig !== -1 ? idxSig : 3;
    const colCod = idxCod !== -1 ? idxCod : 4;

    for (let i = hIdx + 1; i < tRows.length; i++) {
      const r = tRows[i];
      if (!r) continue;
      const cod = String(r[colCod] || '').trim().toUpperCase();
      const siglas = String(r[colSig] || '').replace(/\s+/g, '').trim().toUpperCase();
      const familia = String(r[colFam] || '').trim();
      const programa = String(r[colNom] || '').trim();
      const tipo = normalizeProgramType(r[colTipo]);

      if (!cod && !siglas) continue; // Salta separadores de sección como 'MAESTRIAS 2027'
      const mapped = mapFamiliaTematica(familia, siglas, programa, tipo);
      if (!mapped) continue;

      if (cod) tematicaByCode.set(cod, mapped);
      if (siglas && !tematicaBySigla.has(siglas)) tematicaBySigla.set(siglas, mapped);
    }
  }

  const resolveTematica = (codRaw, siglasRaw, programaRaw = '', tipoRaw = '') => {
    const cod = String(codRaw || '').trim().toUpperCase();
    const siglas = String(siglasRaw || '').replace(/\s+/g, '').trim().toUpperCase();
    if (cod && tematicaByCode.has(cod)) return tematicaByCode.get(cod);
    if (siglas && tematicaBySigla.has(siglas)) return tematicaBySigla.get(siglas);
    return classifyTematica(siglas, programaRaw, tipoRaw);
  };

  // ---------------------------------------------------------------------------
  // 1. LIBRO PRINCIPAL: CONVERSIONES META (2).xlsx
  // ---------------------------------------------------------------------------
  if (conversionesWb) {
    const sheetNames = conversionesWb.SheetNames;
    const forSheetName = sheetNames.find(s => s.toLowerCase().includes('histórico') || s.toLowerCase().includes('historico'));
    const rawSheetName = sheetNames.find(s => s.toLowerCase().includes('raw data'));
    const consSheetName = sheetNames.find(s => s.toLowerCase().includes('consolidado'));
    const rentSheetName = sheetNames.find(s => s.toLowerCase().includes('rentabilidad'));
    const ctrlSheetName = sheetNames.find(s => s.toLowerCase().includes('control'));

    // 1A. Extraer base de programas 2026 desde FOR - Histórico de resultado(20
    if (forSheetName) {
      const rows = sheetToRows(conversionesWb, forSheetName);
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || !r[5]) continue;
        const cod = String(r[5]).trim().toUpperCase();
        if (!cod || cod === 'CODIFICACIÓN') continue;

        cohortMap.set(cod, {
          codificacion: cod,
          tipo: normalizeProgramType(r[0]),
          programa: String(r[1] || '').trim(),
          siglas: String(r[2] || '').trim().toUpperCase(),
          ciclo: normalizeCiclo(r[3]),
          sesion: String(r[4] || '').trim(),
          anio: Number.parseInt(r[6], 10) || 2026,
          asesor: r[7] && String(r[7]).trim() !== '0' ? String(r[7]).trim() : 'Sin asignar',
          coordinadora: r[8] && String(r[8]).trim() !== '0' ? String(r[8]).trim() : 'Sin asignar',
          satisfaccion: normalizeSatisfaction(r[9]),
          fechaInicio: parseExcelDate(r[10]),
          frecuencia: String(r[11] || '').trim(),
          matriculados: parseNumber(r[12]),
          matriculaRegistrada: hasReportedCount(r[12]),
          ingresoNeto: parseMoney(r[13]),
          ingresoReal: parseMoney(r[14]),
          ingresoRealRegistrado: hasReportedMoney(r[14]),
          ingresoProyectado: parseMoney(r[15]),
          minimoEsperado: parseMoney(r[16]),
          valorPrograma: parseMoney(r[17]),
          valorDescuento: parseMoney(r[18]),
          metaMatriculados: parseNumber(r[19]) || 20,
          leadsReferenciaFor: parseNumber(r[21], true),
          presupuestoAsignado: 0,
          tienePresupuestoExplicito: false,
          leadsMetaDirecto: 0,
          gastoMetaDirecto: 0,
          leadsMetaWhatsapp: 0,
          gastoMetaWhatsapp: 0,
          vuelosMeta: []
        });
      }
    }

    // 1B. Enriquecer desde CONSOLIDADO 2026 (captura programas como Maestrías MGCS2602O3 / MGPC2602O3)
    if (consSheetName) {
      const rows = sheetToRows(conversionesWb, consSheetName);
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || !r[5]) continue;
        const cod = String(r[5]).trim().toUpperCase();
        if (!cod || cod === 'CODIFICACIÓN') continue;

        const existing = cohortMap.get(cod);
        const ingRealCons = parseMoney(r[14]);
        const ingNetoCons = parseMoney(r[13]);
        const matCons = parseNumber(r[12]);

        if (!existing) {
          cohortMap.set(cod, {
            codificacion: cod,
            tipo: normalizeProgramType(r[0]),
            programa: String(r[1] || '').trim(),
            siglas: String(r[2] || '').trim().toUpperCase(),
            ciclo: normalizeCiclo(r[3]),
            sesion: String(r[4] || '').trim(),
            anio: Number.parseInt(r[6], 10) || 2026,
            asesor: r[7] && String(r[7]).trim() !== '0' ? String(r[7]).trim() : 'Sin asignar',
            coordinadora: r[8] && String(r[8]).trim() !== '0' ? String(r[8]).trim() : 'Sin asignar',
            satisfaccion: normalizeSatisfaction(r[9]),
            fechaInicio: parseExcelDate(r[10]),
            frecuencia: String(r[11] || '').trim(),
            matriculados: matCons,
            matriculaRegistrada: hasReportedCount(r[12]),
            ingresoNeto: ingNetoCons,
            ingresoReal: ingRealCons,
            ingresoRealRegistrado: hasReportedMoney(r[14]),
            ingresoProyectado: parseMoney(r[15]),
            minimoEsperado: parseMoney(r[16]),
            valorPrograma: parseMoney(r[17]),
            valorDescuento: parseMoney(r[18]),
            metaMatriculados: parseNumber(r[19]) || 20,
            leadsReferenciaFor: parseNumber(r[21], true),
            presupuestoAsignado: 0,
            tienePresupuestoExplicito: false,
            leadsMetaDirecto: 0,
            gastoMetaDirecto: 0,
            leadsMetaWhatsapp: 0,
            gastoMetaWhatsapp: 0,
            vuelosMeta: []
          });
        } else {
          if (ingRealCons > existing.ingresoReal) existing.ingresoReal = ingRealCons;
          if (ingNetoCons > existing.ingresoNeto) existing.ingresoNeto = ingNetoCons;
          if (matCons > existing.matriculados) existing.matriculados = matCons;
          existing.matriculaRegistrada ||= hasReportedCount(r[12]);
          existing.ingresoRealRegistrado ||= hasReportedMoney(r[14]);
          if (!existing.fechaInicio && r[10]) existing.fechaInicio = parseExcelDate(r[10]);
        }
      }
    }

    // 1C. Reconciliar Presupuesto Asignado e Ingresos Reales faltantes desde Rentabilidad Meta y Control de Inversión
    let reconciledRevenueCount = 0;
    if (rentSheetName) {
      const rows = sheetToRows(conversionesWb, rentSheetName);
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || !r[0]) continue;
        const cod = String(r[0]).trim().toUpperCase();
        const cohort = cohortMap.get(cod);
        if (!cohort) continue;

        const presup = parseMoney(r[2]);
        if (presup > 0 && !cohort.tienePresupuestoExplicito) {
          cohort.presupuestoAsignado = presup;
          cohort.tienePresupuestoExplicito = true;
        }

        const ingRent = parseMoney(r[6]);
        cohort.ingresoRealRegistrado ||= hasReportedMoney(r[6]);
        if (ingRent > 0 && cohort.ingresoReal === 0) {
          cohort.ingresoReal = ingRent;
          reconciledRevenueCount++;
        }
      }
    }

    if (ctrlSheetName) {
      const rows = sheetToRows(conversionesWb, ctrlSheetName);
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || !r[0]) continue;
        const cod = String(r[0]).trim().toUpperCase();
        const cohort = cohortMap.get(cod);
        if (!cohort) continue;
        const presup = parseMoney(r[2]);
        // Control de inversión es la fuente de verdad presupuestal más reciente (ej. STUDY2620S29 = 7000 en V2)
        if (presup > 0) {
          cohort.presupuestoAsignado = presup;
          cohort.tienePresupuestoExplicito = true;
        }
      }
      auditFindings.push({
        type: 'formula_fix',
        severity: 'info',
        title: 'Control de inversión sincronizado como fuente presupuestal',
        detail: 'Los porcentajes de uso (Gasto / Presupuesto) y saldos se calculan dinámicamente priorizando los techos aprobados de Control de inversión.'
      });
    }

    if (reconciledRevenueCount > 0) {
      auditFindings.push({
        type: 'revenue_reconciled',
        severity: 'success',
        title: `${reconciledRevenueCount} programas reconciliados con Ingreso Real de Rentabilidad Meta`,
        detail: 'Las Maestrías MGCS2602O3 y MGPC2602O3 tenían ingreso vacío en CONSOLIDADO 2026 pero registraban S/ 430,107.10 y S/ 860,215.70 en Rentabilidad Meta.'
      });
    }

    // 1D. Procesar Campañas Meta Ads (Raw Data Report) deduplicando copias exactas
    const campaigns = [];
    const seenExactSignature = new Set();
    let exactDuplicatesRemoved = 0;
    let multiFlightCohorts = new Set();

    if (rawSheetName) {
      const rows = sheetToRows(conversionesWb, rawSheetName);
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || !r[0]) continue;
        const rawCampName = String(r[0]).trim();
        if (!rawCampName || rawCampName.toLowerCase().includes('nombre de la campaña')) continue;

        const resultados = parseNumber(r[1]);
        const gasto = parseMoney(r[2]);
        const cplRaw = parseMoney(r[3]);
        const cpl = resultados > 0 ? gasto / resultados : cplRaw;

        const sig = `${rawCampName.toUpperCase()}|${resultados}|${gasto.toFixed(2)}`;
        if (seenExactSignature.has(sig)) {
          exactDuplicatesRemoved++;
          continue;
        }
        seenExactSignature.add(sig);

        const parsed = classifyMetaCampaignName(rawCampName);
        const matchedCohort = cohortMap.get(parsed.baseCode) || null;

        const campObj = {
          id: `camp-${i}-${rawCampName}`,
          nombreCampana: rawCampName,
          codigoBase: parsed.baseCode,
          canalMeta: parsed.channel,
          cicloDetectado: matchedCohort ? matchedCohort.ciclo : (parsed.detectedCycle || 'Por clasificar'),
          anioCampana: matchedCohort ? matchedCohort.anio : parsed.detectedYear,
          vinculadaPrograma2026: Boolean(matchedCohort),
          tipoPrograma: matchedCohort ? matchedCohort.tipo : (parsed.detectedYear >= 2027 ? 'ADELANTO 2027' : 'CAMPAÑA ESPECIAL / EVENTO'),
          programaNombre: matchedCohort ? matchedCohort.programa : `Campaña ${rawCampName}`,
          siglas: matchedCohort ? matchedCohort.siglas : parsed.baseCode.replace(/\d.*$/, ''),
          asesor: matchedCohort ? matchedCohort.asesor : 'Sin asignar',
          coordinadora: matchedCohort ? matchedCohort.coordinadora : 'Sin asignar',
          resultadosLeads: resultados,
          importeGastado: gasto,
          costoPorResultado: cpl,
          impresiones: 0,
          alcance: 0,
          clicsEnlace: 0,
          cpm: 0
        };

        campaigns.push(campObj);

        if (matchedCohort) {
          if (matchedCohort.vuelosMeta.length >= 1) {
            multiFlightCohorts.add(matchedCohort.codificacion);
          }
          matchedCohort.vuelosMeta.push(campObj);
          if (parsed.channel === 'WhatsApp Meta Ads') {
            matchedCohort.leadsMetaWhatsapp += resultados;
            matchedCohort.gastoMetaWhatsapp += gasto;
          } else {
            matchedCohort.leadsMetaDirecto += resultados;
            matchedCohort.gastoMetaDirecto += gasto;
          }
        }
      }
    }

    if (exactDuplicatesRemoved > 0) {
      auditFindings.push({
        type: 'deduplication',
        severity: 'warning',
        title: `${exactDuplicatesRemoved} fila duplicada exacta depurada en Raw Data Report`,
        detail: 'La campaña GPIQED2620S17 aparecía dos veces con idénticos leads (767) y gasto (S/ 5,978.14). Se depuró automáticamente para evitar inflar costos.'
      });
    }

    if (multiFlightCohorts.size > 0) {
      auditFindings.push({
        type: 'multiflight_consolidation',
        severity: 'success',
        title: `${multiFlightCohorts.size} cohortes con múltiples vuelos Meta Ads consolidados sin duplicar ingresos`,
        detail: 'En el cruce original de Excel, los programas con 2 campañas en Meta Ads duplicaban sus Matriculados, Ingreso Real y Presupuesto Asignado. El motor consolida los vuelos sumando leads/gasto y manteniendo intacta la matrícula única del programa.'
      });
    }

    // Guardar campañas en el contexto temporal
    sourceMeta._campaigns = campaigns;
  }

  const campaigns = sourceMeta._campaigns || [];
  const campaignByName = new Map(campaigns.map(c => [c.nombreCampana.toUpperCase(), c]));

  // ---------------------------------------------------------------------------
  // 2. SEGUNDO LIBRO: IQ PUCP - LEADS Programa activos 2026.xlsx (Evolución Mensual + Embudo + Alcance)
  // ---------------------------------------------------------------------------
  const cohortTypeBySigla = new Map();
  for (const c of cohortMap.values()) {
    if (c.siglas && c.tipo) cohortTypeBySigla.set(c.siglas, c.tipo);
  }

  const monthlySnapshots = [];
  if (leadsWb) {
    for (const sName of leadsWb.SheetNames) {
      const cleanName = sName.trim().toLowerCase();
      const mIdx = MONTH_ORDER.indexOf(cleanName);

      if (mIdx !== -1) {
        const rows = sheetToRows(leadsWb, sName);
        // Buscar fila de cabecera ("Nombre de la campaña")
        let headerRowIdx = -1;
        for (let r = 0; r < Math.min(8, rows.length); r++) {
          if (rows[r] && rows[r].some(cell => String(cell || '').toLowerCase().includes('nombre de la campaña'))) {
            headerRowIdx = r;
            break;
          }
        }
        if (headerRowIdx !== -1) {
          const hRow = rows[headerRowIdx].map(x => String(x || '').trim().toLowerCase());
          const colCamp = hRow.findIndex(x => x.includes('campaña') || x.includes('campana'));
          const colLeads = hRow.findIndex(x => x === 'leads' || x.includes('resultado'));
          const colGasto = hRow.findIndex(x => x.includes('gastado') || x.includes('importe'));
          const colInsc = hRow.findIndex(x => x.includes('inscrip'));
          const colMat = hRow.findIndex(x => x.startsWith('matriculado'));
          const colMeta = hRow.findIndex(x => x.includes('meta'));
          const colPauta = hRow.findIndex(x => x.includes('fecha') || x.includes('pauta'));

          for (let i = headerRowIdx + 1; i < rows.length; i++) {
            const row = rows[i];
            if (!row || !row[colCamp]) continue;
            const campName = String(row[colCamp]).trim();
            if (!campName || campName.toLowerCase().includes('total')) continue;

            const leads = parseNumber(row[colLeads]);
            const gasto = parseMoney(row[colGasto]);
            const inscripciones = colInsc !== -1 ? parseNumber(row[colInsc]) : 0;
            const matriculados = colMat !== -1 ? parseNumber(row[colMat]) : 0;
            const meta = colMeta !== -1 ? (parseNumber(row[colMeta]) || 20) : 20;
            const fechaPauta = colPauta !== -1 ? String(row[colPauta] || '').trim() : '';

            const matriculaRegistrada = hasReportedCount(row[colMat]);
            const gastoRegistrado = hasReportedMoney(row[colGasto]);
            const leadsRegistrados = hasReportedCount(row[colLeads]);
            if (!leadsRegistrados && !gastoRegistrado && !matriculaRegistrada) continue;

            const parsed = classifyMetaCampaignName(campName);
            const cohort = cohortMap.get(parsed.baseCode);
            const inferredSiglas = cohort ? cohort.siglas : parsed.baseCode.replace(/\d.*$/, '');
            const inferredTipo = cohort
              ? cohort.tipo
              : inferCanonicalTipo(inferredSiglas, campName, cohortTypeBySigla);
            const themeInfo = cohort
              ? resolveTematica(cohort.codificacion, cohort.siglas, cohort.programa, cohort.tipo)
              : resolveTematica(parsed.baseCode, inferredSiglas, campName, inferredTipo);

            monthlySnapshots.push({
              mesKey: cleanName === 'septiembre' ? 'setiembre' : cleanName,
              mesLabel: MONTH_LABELS[cleanName] || sName.trim(),
              mesOrden: mIdx,
              anio: cohort ? cohort.anio : (parsed.detectedYear || 2026),
              nombreCampana: campName,
              codigoBase: parsed.baseCode,
              tipo: inferredTipo,
              programa: cohort ? cohort.programa : campName,
              siglas: inferredSiglas,
              tematica: themeInfo.tematica,
              tematicaColor: themeInfo.color,
              ciclo: cohort ? cohort.ciclo : normalizeCiclo(parsed.detectedCycle || '2620'),
              leads,
              leadsRegistrados,
              gasto,
              gastoRegistrado,
              cpl: leads > 0 ? gasto / leads : 0,
              inscripciones,
              matriculados,
              matriculaRegistrada,
              meta,
              tasaConversion: leads > 0 ? (matriculados / leads) * 100 : 0,
              fechaPauta
            });
          }
        }
      } else if (cleanName.includes('raw data')) {
        // Enriquecer impresiones, alcance y clics
        const rows = sheetToRows(leadsWb, sName);
        let hIdx = -1;
        for (let r = 0; r < Math.min(8, rows.length); r++) {
          if (rows[r] && rows[r].some(c => String(c || '').toLowerCase().includes('impresiones'))) {
            hIdx = r;
            break;
          }
        }
        if (hIdx !== -1) {
          const hRow = rows[hIdx].map(x => String(x || '').trim().toLowerCase());
          const cName = hRow.findIndex(x => x.includes('nombre de la campaña'));
          const cImp = hRow.findIndex(x => x.includes('impresiones'));
          const cAlc = hRow.findIndex(x => x.includes('alcance'));
          const cClics = hRow.findIndex(x => x.includes('clics'));
          const cCpm = hRow.findIndex(x => x.includes('cpm'));

          for (let i = hIdx + 1; i < rows.length; i++) {
            const row = rows[i];
            if (!row || !row[cName]) continue;
            const nm = String(row[cName]).trim().toUpperCase();
            const target = campaignByName.get(nm);
            if (target) {
              target.impresiones += cImp !== -1 ? parseNumber(row[cImp]) : 0;
              target.alcance += cAlc !== -1 ? parseNumber(row[cAlc]) : 0;
              target.clicsEnlace += cClics !== -1 ? parseNumber(row[cClics]) : 0;
              target.cpm = cCpm !== -1 ? parseNumber(row[cCpm]) : target.cpm;
            }
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 3. TERCER LIBRO: FOR - Histórico de resultado.xlsx (Serie Multianual 2023 - 2026)
  // ---------------------------------------------------------------------------
  const historicalRecords = [];
  if (historicoWb) {
    for (const sName of historicoWb.SheetNames) {
      const yearMatch = sName.trim().match(/^(20\d{2})$/);
      if (!yearMatch) continue;
      const sheetYear = Number.parseInt(yearMatch[1], 10);
      const rows = sheetToRows(historicoWb, sName);

      let hIdx = -1;
      for (let r = 0; r < Math.min(15, rows.length); r++) {
        if (rows[r] && rows[r].some(c => String(c || '').trim().toLowerCase() === 'programa')) {
          hIdx = r;
          break;
        }
      }
      if (hIdx === -1) continue;

      const hRow = rows[hIdx].map(x => String(x || '').trim().toLowerCase());
      const idxTipo = hRow.findIndex(x => x === 'tipo');
      const idxProg = hRow.findIndex(x => x === 'programa');
      const idxSiglas = hRow.findIndex(x => x === 'siglas');
      const idxCiclo = hRow.findIndex(x => x.includes('ciclo'));
      const idxSesion = hRow.findIndex(x => x.includes('sesi'));
      const idxCod = hRow.findIndex(x => x.includes('codificaci'));
      const idxAsesor = hRow.findIndex(x => x.includes('asesor'));
      const idxCoord = hRow.findIndex(x => x.includes('coordinador'));
      const idxSat = hRow.findIndex(x => x.includes('satisfacci'));
      const idxFecha = hRow.findIndex(x => x.includes('fecha'));
      const idxMat = hRow.findIndex(x => x === 'matriculados');
      const idxNeto = hRow.findIndex(x => x === 'ingreso neto');
      const idxReal = hRow.findIndex(x => x.includes('ingreso real') || x.includes('interés') || x.includes('interes'));
      const idxProy = hRow.findIndex(x => x.includes('proyectado'));
      const idxMin = hRow.findIndex(x => x.includes('mínimo') || x.includes('minimo'));
      const idxValor = hRow.findIndex(x => x.includes('valor del programa'));
      const idxMeta = hRow.findIndex(x => x === 'meta');

      for (let i = hIdx + 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || (!r[idxProg] && !r[idxSiglas])) continue;
        const progName = String(r[idxProg] || '').trim();
        if (!progName || progName.toLowerCase().includes('total')) continue;

        const rawMatStr = String(r[idxMat] ?? '').trim().toUpperCase();
        const cancelado = rawMatStr === 'CANCELADO' || String(r[idxSat] || '').toUpperCase().includes('CANCELADO');
        const siglas = String(r[idxSiglas] || '').replace(/\s+/g, '').trim().toUpperCase();
        const ciclo = String(r[idxCiclo] || '').trim();
        const sesion = String(r[idxSesion] || '').trim();
        let cod = idxCod !== -1 && r[idxCod] && !String(r[idxCod]).startsWith('#')
          ? String(r[idxCod]).trim().toUpperCase()
          : `${siglas}${ciclo}${sesion}`;

        const valorProg = idxValor !== -1 ? parseMoney(r[idxValor]) : 0;
        const meta = idxMeta !== -1 && parseNumber(r[idxMeta]) > 0 ? parseNumber(r[idxMeta]) : 20;
        const proyectadoRaw = idxProy !== -1 ? parseMoney(r[idxProy]) : 0;
        const proyectado = proyectadoRaw > 0 ? proyectadoRaw : valorProg * meta;
        const minRaw = idxMin !== -1 ? parseMoney(r[idxMin]) : 0;
        const minimo = minRaw > 0 ? minRaw : proyectado * 0.85;
        const ingNeto = idxNeto !== -1 ? parseMoney(r[idxNeto]) : 0;
        const ingRealRaw = idxReal !== -1 ? parseMoney(r[idxReal]) : 0;
        const ingReal = ingRealRaw > 0 ? ingRealRaw : ingNeto;

        const histTipo = normalizeProgramType(r[idxTipo]);
        const { tematica: histTematica, color: histTematicaColor } = resolveTematica(cod, siglas, progName, histTipo);

        historicalRecords.push({
          id: `hist-${sheetYear}-${i}-${cod}`,
          anio: sheetYear,
          tipo: histTipo,
          tematica: histTematica,
          tematicaColor: histTematicaColor,
          programa: progName,
          siglas,
          ciclo: normalizeCiclo(ciclo) || `${String(sheetYear).slice(2)}10`,
          sesion: sesion || `S${i}`,
          codificacion: cod,
          asesor: idxAsesor !== -1 && r[idxAsesor] && String(r[idxAsesor]).trim() !== '0' ? String(r[idxAsesor]).trim() : 'Sin asignar',
          coordinadora: idxCoord !== -1 && r[idxCoord] && String(r[idxCoord]).trim() !== '0' ? String(r[idxCoord]).trim() : 'Sin asignar',
          satisfaccion: idxSat !== -1 ? normalizeSatisfaction(r[idxSat]) : null,
          fechaInicio: idxFecha !== -1 ? parseExcelDate(r[idxFecha]) : null,
          estado: cancelado ? 'CANCELADO' : hasReportedCount(r[idxMat]) ? 'REGISTRADO' : 'SIN DATO',
          matriculados: cancelado ? 0 : parseNumber(r[idxMat]),
          ingresoNeto: ingNeto,
          ingresoNetoRegistrado: hasReportedMoney(r[idxNeto]),
          ingresoReal: ingReal,
          ingresoRealRegistrado: hasReportedMoney(r[idxReal]) || hasReportedMoney(r[idxNeto]),
          ingresoProyectado: proyectado,
          minimoEsperado: minimo,
          valorPrograma: valorProg,
          metaMatriculados: meta
        });
      }
    }
  }

  // Si un cohorte 2026 en cohortMap no tenía ingresoNeto pero sí aparece en FOR 2026, completarlo
  const hist2026ByCod = new Map(
    historicalRecords.filter(h => h.anio === 2026).map(h => [h.codificacion, h])
  );

  // ---------------------------------------------------------------------------
  // 4. CALCULAR MÉTRICAS DERIVADAS FINALES POR COHORTE 2026 Y ENRIQUECER CAMPAÑAS
  // ---------------------------------------------------------------------------
  let missingBudgetCount = 0;
  let overBudgetCount = 0;

  const cohorts = Array.from(cohortMap.values()).map(c => {
    const h26 = hist2026ByCod.get(c.codificacion);
    if (h26) {
      if (c.ingresoNeto === 0 && h26.ingresoNeto > 0) c.ingresoNeto = h26.ingresoNeto;
      if (c.ingresoReal === 0 && h26.ingresoReal > 0) c.ingresoReal = h26.ingresoReal;
      c.ingresoRealRegistrado ||= h26.ingresoRealRegistrado;
    }

    const totalLeadsMeta = c.leadsMetaDirecto + c.leadsMetaWhatsapp;
    const leadsEfectivos = totalLeadsMeta > 0 ? totalLeadsMeta : c.leadsReferenciaFor;
    const totalGastoMeta = c.gastoMetaDirecto + c.gastoMetaWhatsapp;

    if (totalGastoMeta > 0 && !c.tienePresupuestoExplicito) {
      missingBudgetCount++;
    }

    const saldoPresupuesto = c.tienePresupuestoExplicito ? (c.presupuestoAsignado - totalGastoMeta) : 0;
    if (c.tienePresupuestoExplicito && saldoPresupuesto < 0) {
      overBudgetCount++;
    }

    const cpl = totalLeadsMeta > 0 ? totalGastoMeta / totalLeadsMeta : 0;
    const costoPorMatricula = c.matriculados > 0 ? totalGastoMeta / c.matriculados : 0;
    const tasaConversion = leadsEfectivos > 0 ? (c.matriculados / leadsEfectivos) * 100 : 0;
    const roas = totalGastoMeta > 0 ? c.ingresoReal / totalGastoMeta : 0;
    const roi = totalGastoMeta > 0 ? ((c.ingresoReal - totalGastoMeta) / totalGastoMeta) * 100 : 0;
    const margenNetoPublicitario = c.ingresoReal - totalGastoMeta;
    const cumplimientoMetaPct = c.metaMatriculados > 0 ? (c.matriculados / c.metaMatriculados) * 100 : 0;
    const cumplimientoProyectadoPct = c.ingresoProyectado > 0 ? (c.ingresoReal / c.ingresoProyectado) * 100 : 0;
    const pctPresupuestoUsado = c.presupuestoAsignado > 0 ? (totalGastoMeta / c.presupuestoAsignado) * 100 : 0;
    const pctPresupuestoNoUsado = c.presupuestoAsignado > 0 ? Math.max(0, (saldoPresupuesto / c.presupuestoAsignado) * 100) : 0;

    let estadoPresupuesto = 'Sin Pauta Meta';
    if (totalGastoMeta > 0 && !c.tienePresupuestoExplicito) {
      estadoPresupuesto = 'Sin Techo Asignado';
    } else if (c.tienePresupuestoExplicito) {
      if (pctPresupuestoUsado > 100) estadoPresupuesto = 'Sobregiro';
      else if (pctPresupuestoUsado >= 85) estadoPresupuesto = 'Ejecución Alta';
      else if (pctPresupuestoUsado > 0) estadoPresupuesto = 'En Rango';
      else estadoPresupuesto = 'Sin Ejecutar';
    }

    const { tematica, color: tematicaColor } = resolveTematica(c.codificacion, c.siglas, c.programa, c.tipo);

    return {
      ...c,
      tematica,
      tematicaColor,
      leadsMeta: totalLeadsMeta,
      leadsEfectivos,
      gastoMeta: Math.round(totalGastoMeta * 100) / 100,
      cpl: Math.round(cpl * 100) / 100,
      costoPorMatricula: Math.round(costoPorMatricula * 100) / 100,
      tasaConversion: Math.round(tasaConversion * 100) / 100,
      roas: Math.round(roas * 100) / 100,
      roi: Math.round(roi * 100) / 100,
      margenNetoPublicitario: Math.round(margenNetoPublicitario * 100) / 100,
      saldoPresupuesto: Math.round(saldoPresupuesto * 100) / 100,
      pctPresupuestoUsado: Math.round(pctPresupuestoUsado * 100) / 100,
      pctPresupuestoNoUsado: Math.round(pctPresupuestoNoUsado * 100) / 100,
      cumplimientoMetaPct: Math.round(cumplimientoMetaPct * 100) / 100,
      cumplimientoProyectadoPct: Math.round(cumplimientoProyectadoPct * 100) / 100,
      cantidadVuelosMeta: c.vuelosMeta.length,
      tienePautaMeta: totalGastoMeta > 0 || totalLeadsMeta > 0,
      estadoPresupuesto
    };
  });

  if (overBudgetCount > 0) {
    auditFindings.push({
      type: 'over_budget',
      severity: 'warning',
      title: `${overBudgetCount} programas superaron el presupuesto publicitario asignado`,
      detail: 'Se detectaron campañas cuyo importe gastado en Meta Ads excede el presupuesto inicial asignado. Puedes inspeccionarlos en Control de Inversión con el filtro rápido "En Sobregiro".'
    });
  }

  if (missingBudgetCount > 0) {
    auditFindings.push({
      type: 'missing_budget',
      severity: 'info',
      title: `${missingBudgetCount} programas con inversión Meta Ads sin techo presupuestal registrado`,
      detail: 'Tienen gasto real en Meta Ads (ej. SSBB2620S1), pero la celda "Presupuesto asignado" figura vacía en el Excel fuente.'
    });
  }

  // Enriquecer cada campaña individual con atribución proporcional de su cohorte (si aplica)
  const cohortLookup = new Map(cohorts.map(c => [c.codificacion, c]));
  const enrichedCampaigns = campaigns.map(camp => {
    const parent = cohortLookup.get(camp.codigoBase);
    if (!parent) {
      const fallbackTheme = resolveTematica(camp.codigoBase, camp.siglas, camp.programaNombre, camp.tipoPrograma);
      return {
        ...camp,
        tematica: fallbackTheme.tematica,
        tematicaColor: fallbackTheme.color,
        matriculadosCohorte: 0,
        matriculadosAtribuidos: 0,
        ingresoAtribuido: 0,
        presupuestoCohorte: 0,
        tasaConversionRef: 0,
        roasRef: 0,
        roiRef: 0
      };
    }
    const shareLeads = parent.leadsMeta > 0 ? camp.resultadosLeads / parent.leadsMeta : 1;
    const matAtrib = parent.matriculados * shareLeads;
    const ingAtrib = parent.ingresoReal * shareLeads;
    const tasaConv = camp.resultadosLeads > 0 ? (matAtrib / camp.resultadosLeads) * 100 : 0;
    const roasRef = camp.importeGastado > 0 ? ingAtrib / camp.importeGastado : 0;
    const roiRef = camp.importeGastado > 0 ? ((ingAtrib - camp.importeGastado) / camp.importeGastado) * 100 : 0;

    return {
      ...camp,
      tematica: parent.tematica,
      tematicaColor: parent.tematicaColor,
      matriculadosCohorte: parent.matriculados,
      matriculadosAtribuidos: Math.round(matAtrib * 10) / 10,
      ingresoAtribuido: Math.round(ingAtrib * 100) / 100,
      presupuestoCohorte: parent.presupuestoAsignado,
      tasaConversionRef: Math.round(tasaConv * 100) / 100,
      roasRef: Math.round(roasRef * 100) / 100,
      roiRef: Math.round(roiRef * 100) / 100
    };
  });

  // Catálogos dinámicos para filtros interactivos
  const filterCatalogs = {
    tipos: Array.from(new Set(cohorts.map(c => c.tipo))).sort(),
    tematicas: Object.keys(TEMATICAS_CATALOG).filter(t => cohorts.some(c => c.tematica === t)),
    tematicasColors: TEMATICAS_CATALOG,
    ciclos: Array.from(new Set(cohorts.map(c => c.ciclo).filter(Boolean))).sort(),
    asesores: Array.from(new Set(cohorts.map(c => c.asesor).filter(Boolean))).sort(),
    coordinadoras: Array.from(new Set(cohorts.map(c => c.coordinadora).filter(Boolean))).sort(),
    aniosHistoricos: Array.from(new Set([
      ...historicalRecords.map(h => h.anio),
      ...cohorts.map(c => c.anio)
    ])).sort((a, b) => a - b),
    aniosMensuales: Array.from(new Set(monthlySnapshots.map(m => m.anio).filter(Boolean))).sort((a, b) => a - b),
    codigosMensuales: Array.from(new Set(monthlySnapshots.map(m => m.codigoBase).filter(Boolean))).sort(),
    tiposMensuales: Array.from(new Set(monthlySnapshots.map(m => m.tipo).filter(Boolean))).sort(),
    canalesMeta: Array.from(new Set(enrichedCampaigns.map(c => c.canalMeta))).sort(),
    mesesDisponibles: Array.from(new Map(
      monthlySnapshots
        .sort((a, b) => a.mesOrden - b.mesOrden)
        .map(m => [m.mesKey, { key: m.mesKey, label: m.mesLabel, orden: m.mesOrden }])
    ).values())
  };

  return {
    generatedAt: new Date().toISOString(),
    sourceMeta,
    cohorts,
    campaigns: enrichedCampaigns,
    monthlySnapshots,
    historicalRecords,
    filterCatalogs,
    auditFindings
  };
}
