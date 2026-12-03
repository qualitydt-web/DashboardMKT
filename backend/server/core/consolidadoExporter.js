import fs from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';

const MONEY_FMT = '"S/" #,##0.00';
const PCT_FMT = '0.00%';
const INT_FMT = '#,##0';

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17365D' } };
const TOTAL_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
const HEADER_FONT = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
const TOTAL_FONT = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF17365D' } };
const THIN_BORDER = {
  top: { style: 'thin', color: { argb: 'FFB7C9D6' } },
  left: { style: 'thin', color: { argb: 'FFB7C9D6' } },
  bottom: { style: 'thin', color: { argb: 'FFB7C9D6' } },
  right: { style: 'thin', color: { argb: 'FFB7C9D6' } }
};

function styleHeader(row, colCount) {
  row.height = 26;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { horizontal: 'center', vertical: 'center', wrapText: true };
    cell.border = THIN_BORDER;
  }
}

function autoFitSheet(ws, minWidth = 10, maxWidth = 48) {
  ws.columns.forEach(col => {
    let maxLen = minWidth;
    col.eachCell({ includeEmpty: false }, cell => {
      const v = cell.value;
      if (v === null || v === undefined) return;
      const str = typeof v === 'object' && v.formula ? '123,456.78' : String(v);
      for (const ln of str.split('\n')) {
        if (ln.length + 3 > maxLen) maxLen = ln.length + 3;
      }
    });
    col.width = Math.min(maxWidth, maxLen);
  });
}

function formatBackupStamp(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(
    date.getMinutes()
  )}-${pad(date.getSeconds())}`;
}

export async function createConsolidadoWorkbook(dataset, year = 2026, sourceStatus = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PUCP SystemDash ETL';
  wb.created = new Date();

  const cohorts = Array.isArray(dataset?.cohorts) ? dataset.cohorts : [];
  const campaigns = Array.isArray(dataset?.campaigns) ? dataset.campaigns : [];
  const monthlySnapshots = Array.isArray(dataset?.monthlySnapshots) ? dataset.monthlySnapshots : [];
  const auditFindings = Array.isArray(dataset?.auditFindings) ? dataset.auditFindings : [];

  // Map cohort lookup by code
  const cohortByCode = new Map(cohorts.map(c => [c.codificacion, c]));

  // Build Rentabilidad Meta rows (1 row per linked campaign, or 1 row if cohort has 0 campaigns)
  const rentRows = [];
  const linkedCodes = new Set();
  for (const camp of campaigns) {
    const parent = cohortByCode.get(camp.codigoBase);
    if (!parent) continue;
    const isFirstForCode = !linkedCodes.has(parent.codificacion);
    linkedCodes.add(parent.codificacion);
    rentRows.push({
      codificacion: parent.codificacion,
      programa: parent.programa,
      presupuesto: parent.presupuestoAsignado || 0,
      gasto: camp.importeGastado || 0,
      resultados: camp.resultadosLeads || 0,
      matriculados: isFirstForCode ? (parent.matriculados || 0) : parent.matriculados || 0,
      ingresoReal: parent.ingresoRealRegistrado === false ? null : parent.ingresoReal || 0,
      observaciones: camp.canalMeta || ''
    });
  }
  for (const c of cohorts) {
    if (linkedCodes.has(c.codificacion)) continue;
    rentRows.push({
      codificacion: c.codificacion,
      programa: c.programa,
      presupuesto: c.presupuestoAsignado || 0,
      gasto: c.gastoMeta || 0,
      resultados: c.leadsMeta || 0,
      matriculados: c.matriculados || 0,
      ingresoReal: c.ingresoRealRegistrado === false ? null : c.ingresoReal || 0,
      observaciones: 'Sin campaña Meta vinculada'
    });
  }

  // 1. Hoja: Consolidado Único
  const wsUni = wb.addWorksheet('Consolidado Único');
  wsUni.getCell('A1').value = `CONSOLIDADO AUTOMÁTICO ÚNICO — ${year} (${cohorts.length} PROGRAMAS ACTIVOS)`;
  wsUni.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF17365D' } };

  const uniHeaders = [
    'Codificación', 'Programa', 'Vuelos Meta', 'Presupuesto Único', 'Importe Gastado (PEN)',
    'Saldo Restante', '% Usado', 'Leads Meta', 'Matriculados', 'Tasa Conv.', 'Costo x Matrícula',
    'Ingreso Real', 'ROAS Real', 'ROI (%)', 'Becados', 'Retirados', 'Estado Presupuestal'
  ];
  const hdrUni = wsUni.getRow(3);
  uniHeaders.forEach((h, i) => (hdrUni.getCell(i + 1).value = h));
  styleHeader(hdrUni, uniHeaders.length);

  const lastRentRow = Math.max(2, rentRows.length + 1);
  let uRowIdx = 4;
  for (const c of cohorts) {
    const r = wsUni.getRow(uRowIdx);
    r.getCell(1).value = c.codificacion;
    r.getCell(2).value = c.programa;
    r.getCell(3).value = { formula: `COUNTIF('Rentabilidad Meta'!$A$2:$A$${lastRentRow},A${uRowIdx})`, result: c.cantidadVuelosMeta || 1 };
    r.getCell(3).numFmt = INT_FMT;
    r.getCell(4).value = c.presupuestoAsignado || 0;
    r.getCell(4).numFmt = MONEY_FMT;
    r.getCell(5).value = { formula: `SUMIF('Rentabilidad Meta'!$A$2:$A$${lastRentRow},A${uRowIdx},'Rentabilidad Meta'!$D$2:$D$${lastRentRow})`, result: c.gastoMeta || 0 };
    r.getCell(5).numFmt = MONEY_FMT;
    r.getCell(6).value = { formula: `D${uRowIdx}-E${uRowIdx}`, result: (c.presupuestoAsignado || 0) - (c.gastoMeta || 0) };
    r.getCell(6).numFmt = MONEY_FMT;
    r.getCell(7).value = { formula: `IF(D${uRowIdx}>0,E${uRowIdx}/D${uRowIdx},0)`, result: c.presupuestoAsignado > 0 ? (c.gastoMeta || 0) / c.presupuestoAsignado : 0 };
    r.getCell(7).numFmt = PCT_FMT;
    r.getCell(8).value = { formula: `SUMIF('Rentabilidad Meta'!$A$2:$A$${lastRentRow},A${uRowIdx},'Rentabilidad Meta'!$E$2:$E$${lastRentRow})`, result: c.leadsMeta || 0 };
    r.getCell(8).numFmt = INT_FMT;
    r.getCell(9).value = c.matriculados || 0;
    r.getCell(9).numFmt = INT_FMT;
    r.getCell(10).value = { formula: `IF(H${uRowIdx}>0,I${uRowIdx}/H${uRowIdx},0)`, result: c.leadsMeta > 0 ? (c.matriculados || 0) / c.leadsMeta : 0 };
    r.getCell(10).numFmt = PCT_FMT;
    r.getCell(11).value = { formula: `IF(I${uRowIdx}>0,E${uRowIdx}/I${uRowIdx},0)`, result: c.matriculados > 0 ? (c.gastoMeta || 0) / c.matriculados : 0 };
    r.getCell(11).numFmt = MONEY_FMT;
    r.getCell(12).value = c.ingresoReal || 0;
    r.getCell(12).numFmt = MONEY_FMT;
    r.getCell(13).value = { formula: `IF(E${uRowIdx}>0,L${uRowIdx}/E${uRowIdx},0)`, result: c.gastoMeta > 0 ? (c.ingresoReal || 0) / c.gastoMeta : 0 };
    r.getCell(13).numFmt = '0.00';
    r.getCell(14).value = { formula: `IF(E${uRowIdx}>0,(L${uRowIdx}-E${uRowIdx})/E${uRowIdx},0)`, result: c.gastoMeta > 0 ? ((c.ingresoReal || 0) - c.gastoMeta) / c.gastoMeta : 0 };
    r.getCell(14).numFmt = PCT_FMT;
    r.getCell(15).value = c.becados || 0;
    r.getCell(15).numFmt = INT_FMT;
    r.getCell(16).value = c.retirados || 0;
    r.getCell(16).numFmt = INT_FMT;
    r.getCell(17).value = { formula: `IF(D${uRowIdx}=0,"SIN TECHO",IF(G${uRowIdx}>1,"EXCEDIDO",IF(G${uRowIdx}>=0.85,"EN LÍMITE","EN RANGO")))`, result: c.estadoPresupuesto || 'En Rango' };

    for (let col = 1; col <= uniHeaders.length; col++) r.getCell(col).border = THIN_BORDER;
    uRowIdx += 1;
  }

  if (cohorts.length > 0) {
    const totR = wsUni.getRow(uRowIdx);
    const prevR = uRowIdx - 1;
    totR.getCell(1).value = 'TOTAL';
    totR.getCell(2).value = `${cohorts.length} programas activos`;
    totR.getCell(3).value = { formula: `SUM(C4:C${prevR})` };
    totR.getCell(3).numFmt = INT_FMT;
    totR.getCell(4).value = { formula: `SUM(D4:D${prevR})` };
    totR.getCell(4).numFmt = MONEY_FMT;
    totR.getCell(5).value = { formula: `SUM(E4:E${prevR})` };
    totR.getCell(5).numFmt = MONEY_FMT;
    totR.getCell(6).value = { formula: `SUM(F4:F${prevR})` };
    totR.getCell(6).numFmt = MONEY_FMT;
    totR.getCell(7).value = { formula: `IF(D${uRowIdx}>0,E${uRowIdx}/D${uRowIdx},0)` };
    totR.getCell(7).numFmt = PCT_FMT;
    totR.getCell(8).value = { formula: `SUM(H4:H${prevR})` };
    totR.getCell(8).numFmt = INT_FMT;
    totR.getCell(9).value = { formula: `SUM(I4:I${prevR})` };
    totR.getCell(9).numFmt = INT_FMT;
    totR.getCell(10).value = { formula: `IF(H${uRowIdx}>0,I${uRowIdx}/H${uRowIdx},0)` };
    totR.getCell(10).numFmt = PCT_FMT;
    totR.getCell(11).value = { formula: `IF(I${uRowIdx}>0,E${uRowIdx}/I${uRowIdx},0)` };
    totR.getCell(11).numFmt = MONEY_FMT;
    totR.getCell(12).value = { formula: `SUM(L4:L${prevR})` };
    totR.getCell(12).numFmt = MONEY_FMT;
    totR.getCell(13).value = { formula: `IF(E${uRowIdx}>0,L${uRowIdx}/E${uRowIdx},0)` };
    totR.getCell(13).numFmt = '0.00';
    totR.getCell(14).value = { formula: `IF(E${uRowIdx}>0,(L${uRowIdx}-E${uRowIdx})/E${uRowIdx},0)` };
    totR.getCell(14).numFmt = PCT_FMT;
    totR.getCell(15).value = { formula: `SUM(O4:O${prevR})` };
    totR.getCell(15).numFmt = INT_FMT;
    totR.getCell(16).value = { formula: `SUM(P4:P${prevR})` };
    totR.getCell(16).numFmt = INT_FMT;

    for (let col = 1; col <= uniHeaders.length; col++) {
      const cell = totR.getCell(col);
      cell.font = TOTAL_FONT;
      cell.fill = TOTAL_FILL;
      cell.border = THIN_BORDER;
    }
  }
  wsUni.views = [{ state: 'frozen', xSplit: 2, ySplit: 3 }];
  autoFitSheet(wsUni);

  // 2. Hoja: Rentabilidad Meta
  const wsRen = wb.addWorksheet('Rentabilidad Meta');
  const renHeaders = [
    'Codificación', 'Programa', 'Presupuesto asignado', 'Importe gastado (PEN)',
    'Resultados', 'Matriculados', 'Ingreso Real', 'Corregido',
    'Coste por resultado', 'Tasa de conversión', 'Costo por matrícula general',
    'ROAS referencial', 'Observaciones'
  ];
  const hdrRen = wsRen.getRow(1);
  renHeaders.forEach((h, i) => (hdrRen.getCell(i + 1).value = h));
  styleHeader(hdrRen, renHeaders.length);

  // 3. Hoja: Control de inversión
  const wsCtr = wb.addWorksheet('Control de inversión');
  const ctrHeaders = [
    'Codificación', 'Programa', 'Presupuesto asignado', 'Importe gastado (PEN)',
    'Saldo Restante', 'Usado', 'No usado'
  ];
  const hdrCtr = wsCtr.getRow(1);
  ctrHeaders.forEach((h, i) => (hdrCtr.getCell(i + 1).value = h));
  styleHeader(hdrCtr, ctrHeaders.length);

  rentRows.forEach((rr, idx) => {
    const rNum = idx + 2;
    const rowR = wsRen.getRow(rNum);
    rowR.getCell(1).value = rr.codificacion;
    rowR.getCell(2).value = rr.programa;
    rowR.getCell(3).value = rr.presupuesto;
    rowR.getCell(3).numFmt = MONEY_FMT;
    rowR.getCell(4).value = rr.gasto;
    rowR.getCell(4).numFmt = MONEY_FMT;
    rowR.getCell(5).value = rr.resultados;
    rowR.getCell(5).numFmt = INT_FMT;
    rowR.getCell(6).value = rr.matriculados;
    rowR.getCell(6).numFmt = INT_FMT;
    rowR.getCell(7).value = rr.ingresoReal;
    rowR.getCell(7).numFmt = MONEY_FMT;
    rowR.getCell(8).value = { formula: `IF(ISNUMBER(G${rNum}),G${rNum},0)`, result: rr.ingresoReal || 0 };
    rowR.getCell(8).numFmt = MONEY_FMT;
    rowR.getCell(9).value = { formula: `IF(E${rNum}>0,D${rNum}/E${rNum},0)`, result: rr.resultados > 0 ? rr.gasto / rr.resultados : 0 };
    rowR.getCell(9).numFmt = MONEY_FMT;
    rowR.getCell(10).value = { formula: `IF(E${rNum}>0,F${rNum}/E${rNum},0)`, result: rr.resultados > 0 ? rr.matriculados / rr.resultados : 0 };
    rowR.getCell(10).numFmt = PCT_FMT;
    rowR.getCell(11).value = { formula: `IF(F${rNum}>0,D${rNum}/F${rNum},0)`, result: rr.matriculados > 0 ? rr.gasto / rr.matriculados : 0 };
    rowR.getCell(11).numFmt = MONEY_FMT;
    rowR.getCell(12).value = { formula: `IF(D${rNum}>0,H${rNum}/D${rNum},0)`, result: rr.gasto > 0 ? (rr.ingresoReal || 0) / rr.gasto : 0 };
    rowR.getCell(12).numFmt = '0.00';
    rowR.getCell(13).value = rr.observaciones;
    for (let c = 1; c <= renHeaders.length; c++) rowR.getCell(c).border = THIN_BORDER;

    const rowC = wsCtr.getRow(rNum);
    rowC.getCell(1).value = rr.codificacion;
    rowC.getCell(2).value = rr.programa;
    rowC.getCell(3).value = rr.presupuesto;
    rowC.getCell(3).numFmt = MONEY_FMT;
    rowC.getCell(4).value = rr.gasto;
    rowC.getCell(4).numFmt = MONEY_FMT;
    rowC.getCell(5).value = { formula: `C${rNum}-D${rNum}`, result: rr.presupuesto - rr.gasto };
    rowC.getCell(5).numFmt = MONEY_FMT;
    rowC.getCell(6).value = { formula: `IF(C${rNum}>0,D${rNum}/C${rNum},0)`, result: rr.presupuesto > 0 ? rr.gasto / rr.presupuesto : 0 };
    rowC.getCell(6).numFmt = PCT_FMT;
    rowC.getCell(7).value = { formula: `1-F${rNum}`, result: rr.presupuesto > 0 ? 1 - rr.gasto / rr.presupuesto : 1 };
    rowC.getCell(7).numFmt = PCT_FMT;
    for (let c = 1; c <= ctrHeaders.length; c++) rowC.getCell(c).border = THIN_BORDER;
  });

  wsRen.views = [{ state: 'frozen', xSplit: 2, ySplit: 1 }];
  autoFitSheet(wsRen);
  wsCtr.views = [{ state: 'frozen', xSplit: 2, ySplit: 1 }];
  autoFitSheet(wsCtr);

  // 4. Hoja: Raw Data Report (Meta API)
  const wsRaw = wb.addWorksheet('Raw Data Report (Meta API)');
  const rawHeaders = ['Nombre de la campaña', 'Resultados', 'Importe gastado (PEN)', 'Coste por resultado', 'Canal'];
  const hdrRaw = wsRaw.getRow(1);
  rawHeaders.forEach((h, i) => (hdrRaw.getCell(i + 1).value = h));
  styleHeader(hdrRaw, rawHeaders.length);

  campaigns.forEach((camp, idx) => {
    const r = wsRaw.getRow(idx + 2);
    r.getCell(1).value = camp.nombreCampana;
    r.getCell(2).value = camp.resultadosLeads || 0;
    r.getCell(2).numFmt = INT_FMT;
    r.getCell(3).value = camp.importeGastado || 0;
    r.getCell(3).numFmt = MONEY_FMT;
    r.getCell(4).value = { formula: `IF(B${idx + 2}>0,C${idx + 2}/B${idx + 2},0)`, result: camp.cpl || 0 };
    r.getCell(4).numFmt = MONEY_FMT;
    r.getCell(5).value = camp.canalMeta || '';
    for (let c = 1; c <= rawHeaders.length; c++) r.getCell(c).border = THIN_BORDER;
  });
  wsRaw.views = [{ state: 'frozen', xSplit: 0, ySplit: 1 }];
  autoFitSheet(wsRaw);

  // 5. Hoja: Ventas Mensuales
  const wsVentas = wb.addWorksheet('Ventas Mensuales');
  const ventasHeaders = ['Código', 'Programa', 'Mes', 'Año', 'Leads Meta', 'Inversión Meta (S/)', 'Matrículas Mes', 'Ingreso Ventas (S/)'];
  const hdrVen = wsVentas.getRow(1);
  ventasHeaders.forEach((h, i) => (hdrVen.getCell(i + 1).value = h));
  styleHeader(hdrVen, ventasHeaders.length);

  const sortedSnaps = [...monthlySnapshots].sort((a, b) => (a.mesOrden - b.mesOrden) || a.codigoBase.localeCompare(b.codigoBase));
  sortedSnaps.forEach((s, idx) => {
    const r = wsVentas.getRow(idx + 2);
    r.getCell(1).value = s.codigoBase;
    r.getCell(2).value = s.programa;
    r.getCell(3).value = s.mesLabel;
    r.getCell(4).value = s.anio;
    r.getCell(5).value = s.leads || 0;
    r.getCell(5).numFmt = INT_FMT;
    r.getCell(6).value = s.gasto || 0;
    r.getCell(6).numFmt = MONEY_FMT;
    r.getCell(7).value = s.matriculadosMes ?? s.matriculados ?? 0;
    r.getCell(7).numFmt = INT_FMT;
    r.getCell(8).value = s.ingresoVentas || 0;
    r.getCell(8).numFmt = MONEY_FMT;
    for (let c = 1; c <= ventasHeaders.length; c++) r.getCell(c).border = THIN_BORDER;
  });
  wsVentas.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }];
  autoFitSheet(wsVentas);

  // 6. Hoja: Auditoría Automática
  const wsAud = wb.addWorksheet('Auditoría Automática');
  wsAud.getCell('A1').value = `AUDITORÍA AUTOMÁTICA DEL CONSOLIDADO — AÑO ${year}`;
  wsAud.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF17365D' } };
  wsAud.getCell('A2').value = `Generado: ${new Date().toLocaleString('es-PE')} | Meta API: ${sourceStatus.meta || '—'} | Canvas API: ${sourceStatus.canvas || '—'} | Excels: ${sourceStatus.excels || '—'}`;
  const hdrAud = wsAud.getRow(4);
  ['Tipo / Nivel', 'Título', 'Detalle'].forEach((h, i) => (hdrAud.getCell(i + 1).value = h));
  styleHeader(hdrAud, 3);

  auditFindings.forEach((f, idx) => {
    const r = wsAud.getRow(idx + 5);
    r.getCell(1).value = String(f.severity || 'info').toUpperCase();
    r.getCell(2).value = f.title || '';
    r.getCell(3).value = f.detail || '';
    for (let c = 1; c <= 3; c++) {
      r.getCell(c).border = THIN_BORDER;
      r.getCell(c).alignment = { wrapText: true, vertical: 'top' };
    }
  });
  autoFitSheet(wsAud);

  return wb;
}

export async function exportConsolidadoWithFifoBackup({
  dataset,
  year = 2026,
  sourceStatus = {},
  outputBaseDir,
  fallbackBaseDir,
  maxBackups = 65
}) {
  const yrStr = String(year || 2026);
  let targetDir = outputBaseDir ? path.join(outputBaseDir, yrStr) : path.join(fallbackBaseDir, yrStr);
  let usedFallback = false;

  try {
    fs.mkdirSync(targetDir, { recursive: true });
  } catch {
    targetDir = path.join(fallbackBaseDir, yrStr);
    fs.mkdirSync(targetDir, { recursive: true });
    usedFallback = true;
  }

  const mainFilePath = path.join(targetDir, 'Consolidado_Automatico.xlsx');
  const backupsDir = path.join(targetDir, 'backups');
  let backupCreated = null;
  let prunedCount = 0;

  if (fs.existsSync(mainFilePath)) {
    fs.mkdirSync(backupsDir, { recursive: true });
    const backupName = `Consolidado_Automatico_${formatBackupStamp()}.xlsx`;
    const backupPath = path.join(backupsDir, backupName);
    fs.copyFileSync(mainFilePath, backupPath);
    backupCreated = backupName;

    // Regla FIFO: mantener máximo maxBackups (65) archivos
    const limit = Math.max(1, Number(maxBackups) || 65);
    const existingBackups = fs
      .readdirSync(backupsDir, { withFileTypes: true })
      .filter(e => e.isFile() && e.name.toLowerCase().endsWith('.xlsx'))
      .map(e => {
        const full = path.join(backupsDir, e.name);
        return { name: e.name, fullPath: full, mtimeMs: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => a.mtimeMs - b.mtimeMs); // más antiguo primero

    while (existingBackups.length > limit) {
      const oldest = existingBackups.shift();
      try {
        fs.unlinkSync(oldest.fullPath);
        prunedCount += 1;
      } catch {
        break;
      }
    }
  }

  const wb = await createConsolidadoWorkbook(dataset, year, sourceStatus);
  const tmpPath = path.join(targetDir, `~tmp_Consolidado_${Date.now()}.xlsx`);
  await wb.xlsx.writeFile(tmpPath);
  try {
    fs.renameSync(tmpPath, mainFilePath);
  } catch {
    // Si OneDrive bloquea rename inmediato, copiar y borrar temporal
    fs.copyFileSync(tmpPath, mainFilePath);
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignorar
    }
  }

  return {
    ok: true,
    filePath: mainFilePath,
    backupsDir,
    backupCreated,
    prunedCount,
    usedFallback
  };
}
