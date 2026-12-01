import fs from 'fs';
import path from 'path';
import os from 'os';
import chokidar from 'chokidar';
import XLSX from 'xlsx';
import { runAnalyticalEtl } from '../core/etlEngine.js';

/**
 * Descubre automáticamente carpetas locales de OneDrive Desktop y Google Drive Desktop en Windows
 */
export function detectCloudDesktopFolders() {
  const home = os.homedir();
  const candidates = {
    onedrive: [],
    googleDrive: []
  };

  // Variables de entorno estándar de OneDrive en Windows
  for (const envKey of ['OneDriveCommercial', 'OneDriveConsumer', 'OneDrive']) {
    if (process.env[envKey] && fs.existsSync(process.env[envKey])) {
      candidates.onedrive.push(process.env[envKey]);
    }
  }

  // Escaneo rápido del directorio de usuario para OneDrive - PUCP o Google Drive
  try {
    const entries = fs.readdirSync(home, { withFileTypes: true });
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const full = path.join(home, e.name);
      if (e.name.toLowerCase().startsWith('onedrive') && !candidates.onedrive.includes(full)) {
        candidates.onedrive.push(full);
      }
      if (e.name.toLowerCase().includes('google drive') || e.name.toLowerCase().includes('mi unidad')) {
        candidates.googleDrive.push(full);
      }
    }
  } catch {
    // Ignorar errores de permisos
  }

  // Unidades virtuales típicas de Google Drive for Desktop (G:\Mi unidad, G:\My Drive)
  for (const driveLetter of ['G:', 'H:', 'I:']) {
    for (const sub of ['Mi unidad', 'My Drive', 'Unidades compartidas']) {
      const p = path.join(`${driveLetter}\\`, sub);
      if (fs.existsSync(p)) candidates.googleDrive.push(p);
    }
  }

  return candidates;
}

/**
 * Convierte un enlace compartido de Google Sheets en URL de exportación directa .xlsx
 */
export function buildGoogleSheetsExportUrl(sheetUrlOrId) {
  if (!sheetUrlOrId) return null;
  const match = String(sheetUrlOrId).match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  const id = match ? match[1] : String(sheetUrlOrId).trim();
  if (!id || id.includes('/')) return null;
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`;
}

/**
 * Convierte un enlace compartido de SharePoint / OneDrive en intento de descarga directa
 */
export function buildSharePointDownloadUrl(rawUrl) {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl);
    u.searchParams.set('download', '1');
    return u.toString();
  } catch {
    return null;
  }
}

export class SourceManager {
  constructor(configPath) {
    this.configPath = configPath;
    this.config = this.loadConfig();
    this.cachedDataset = null;
    this.watcher = null;
    this.pollTimer = null;
    this.listeners = new Set();
    this.syncHistory = [];
    this.lastSyncStatus = { ok: true, mode: this.config.activeMode, message: 'Inicializando...' };
  }

  loadConfig() {
    const raw = fs.readFileSync(this.configPath, 'utf-8');
    return JSON.parse(raw);
  }

  saveConfig(nextConfig) {
    this.config = { ...this.config, ...nextConfig };
    fs.writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf-8');
    this.setupWatchers();
    return this.reloadDataset('config_change');
  }

  onUpdate(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notifyListeners(eventPayload) {
    for (const fn of this.listeners) {
      try {
        fn(eventPayload);
      } catch {
        // continuar con el resto de suscriptores SSE
      }
    }
  }

  resolveActiveDirectory() {
    const mode = this.config.activeMode;
    let rawPath = this.config.localFolder?.directoryPath || './data';
    if (mode === 'onedrive_desktop' && this.config.onedriveDesktop?.directoryPath) {
      rawPath = this.config.onedriveDesktop.directoryPath;
    } else if (mode === 'gdrive_desktop' && this.config.googleDriveDesktop?.directoryPath) {
      rawPath = this.config.googleDriveDesktop.directoryPath;
    }
    if (path.isAbsolute(rawPath)) {
      return rawPath;
    }
    // Resolver rutas relativas (ej. "./data") respecto a la carpeta backend/
    const backendRoot = path.resolve(path.dirname(this.configPath), '..');
    return path.resolve(backendRoot, rawPath);
  }

  discoverExcelFilesInDir(dirPath) {
    const result = {
      conversionesPath: null,
      leadsPath: null,
      historicoPath: null,
      tematicasPath: null,
      allExcelFiles: []
    };

    if (!dirPath || !fs.existsSync(dirPath)) return result;

    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    const xlsxFiles = entries
      .filter(e => e.isFile() && e.name.toLowerCase().endsWith('.xlsx') && !e.name.startsWith('~$'))
      .map(e => ({
        name: e.name,
        fullPath: path.join(dirPath, e.name),
        mtime: fs.statSync(path.join(dirPath, e.name)).mtime.toISOString(),
        sizeKb: Math.round(fs.statSync(path.join(dirPath, e.name)).size / 1024)
      }));

    result.allExcelFiles = xlsxFiles;

    // 1. Priorizar coincidencia exacta configurada; usar detección semántica solo como respaldo
    const cfgFiles = this.config.localFolder?.files || {};
    const byName = new Map(xlsxFiles.map(f => [f.name, f.fullPath]));
    if (cfgFiles.conversionesMeta && byName.has(cfgFiles.conversionesMeta)) {
      result.conversionesPath = byName.get(cfgFiles.conversionesMeta);
    }
    if (cfgFiles.leadsMensuales && byName.has(cfgFiles.leadsMensuales)) {
      result.leadsPath = byName.get(cfgFiles.leadsMensuales);
    }
    if (cfgFiles.historicoFor && byName.has(cfgFiles.historicoFor)) {
      result.historicoPath = byName.get(cfgFiles.historicoFor);
    }
    if (cfgFiles.productosTematicas && byName.has(cfgFiles.productosTematicas)) {
      result.tematicasPath = byName.get(cfgFiles.productosTematicas);
    }

    for (const f of xlsxFiles) {
      const low = f.name.toLowerCase();
      if (!result.conversionesPath && (low.includes('conversiones meta') || low.includes('conversiones'))) {
        result.conversionesPath = f.fullPath;
      } else if (!result.leadsPath && (low.includes('leads programa') || low.includes('iq pucp'))) {
        result.leadsPath = f.fullPath;
      } else if (!result.historicoPath && (low.includes('histórico') || low.includes('historico'))) {
        result.historicoPath = f.fullPath;
      } else if (!result.tematicasPath && (low.includes('temática') || low.includes('tematica') || low.includes('registro de programación'))) {
        result.tematicasPath = f.fullPath;
      }
    }

    return result;
  }

  readWorkbookSafe(filePath) {
    if (!filePath || !fs.existsSync(filePath)) return null;
    // Leer vía Buffer evita bloqueos de archivo (EBUSY) cuando Excel o OneDrive tienen el archivo abierto
    const buf = fs.readFileSync(filePath);
    return XLSX.read(buf, { type: 'buffer', cellDates: true });
  }

  async tryFetchCloudWorkbook(url) {
    if (!url) return { ok: false, reason: 'URL vacía' };
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(url, { redirect: 'follow', signal: controller.signal });
      clearTimeout(timeout);

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok) {
        return { ok: false, reason: `HTTP ${res.status} (requiere permisos o sesión corporativa)` };
      }
      if (contentType.includes('text/html')) {
        return {
          ok: false,
          reason: 'El enlace solicita autenticación corporativa (SharePoint/Google). Usa sincronización OneDrive/Google Drive Desktop para lectura local automática.'
        };
      }
      const arrayBuf = await res.arrayBuffer();
      const wb = XLSX.read(Buffer.from(arrayBuf), { type: 'buffer', cellDates: true });
      return { ok: true, workbook: wb };
    } catch (err) {
      return { ok: false, reason: err.message || 'Error de conexión al consultar nube' };
    }
  }

  async reloadDataset(trigger = 'manual', changedFile = null) {
    const startMs = Date.now();
    const activeDir = this.resolveActiveDirectory();
    const discovered = this.discoverExcelFilesInDir(activeDir);

    let conversionesWb = this.readWorkbookSafe(discovered.conversionesPath);
    let leadsWb = this.readWorkbookSafe(discovered.leadsPath);
    let historicoWb = this.readWorkbookSafe(discovered.historicoPath);
    let tematicasWb = this.readWorkbookSafe(discovered.tematicasPath);

    const cloudNotes = [];

    // Si el usuario activó prueba de enlace directo Google Sheets / SharePoint y falta algún libro local
    if (this.config.activeMode === 'cloud_url') {
      const gsUrl = buildGoogleSheetsExportUrl(this.config.googleDriveDesktop?.googleSheetUrl);
      if (gsUrl) {
        const gsRes = await this.tryFetchCloudWorkbook(gsUrl);
        if (gsRes.ok && gsRes.workbook) {
          cloudNotes.push('Google Sheets sincronizado en línea correctamente.');
          // Si tiene pestañas mensuales, usarlo como leadsWb
          if (gsRes.workbook.SheetNames.some(s => s.toLowerCase().includes('marzo') || s.toLowerCase().includes('noviembre'))) {
            leadsWb = gsRes.workbook;
          }
        } else {
          cloudNotes.push(`Google Sheets directo: ${gsRes.reason}. Manteniendo respaldo local.`);
        }
      }

      const spUrl = buildSharePointDownloadUrl(this.config.onedriveDesktop?.sharepointWebUrl);
      if (spUrl) {
        const spRes = await this.tryFetchCloudWorkbook(spUrl);
        if (spRes.ok && spRes.workbook) {
          cloudNotes.push('SharePoint PUCP sincronizado en línea correctamente.');
          historicoWb = spRes.workbook;
        } else {
          cloudNotes.push(`SharePoint PUCP: ${spRes.reason}`);
        }
      }
    }

    const durationMs = Date.now() - startMs;
    const sourceMeta = {
      activeMode: this.config.activeMode,
      activeDirectory: activeDir,
      trigger,
      changedFile: changedFile ? path.basename(changedFile) : null,
      processingMs: durationMs,
      filesLoaded: discovered.allExcelFiles,
      cloudNotes,
      detectedCloudPaths: detectCloudDesktopFolders()
    };

    this.cachedDataset = runAnalyticalEtl({
      conversionesWb,
      leadsWb,
      historicoWb,
      tematicasWb,
      sourceMeta
    });

    const syncEvent = {
      timestamp: this.cachedDataset.generatedAt,
      trigger,
      changedFile: sourceMeta.changedFile,
      processingMs: durationMs,
      cohortsCount: this.cachedDataset.cohorts.length,
      campaignsCount: this.cachedDataset.campaigns.length,
      mode: this.config.activeMode
    };

    this.syncHistory = [syncEvent, ...this.syncHistory.slice(0, 19)];
    this.lastSyncStatus = {
      ok: true,
      ...syncEvent
    };

    this.notifyListeners({
      type: 'dataset_updated',
      syncEvent
    });

    return this.cachedDataset;
  }

  setupWatchers() {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    const activeDir = this.resolveActiveDirectory();
    if (this.config.watchRealTime && activeDir && fs.existsSync(activeDir)) {
      let debounceTimer = null;
      this.watcher = chokidar.watch(activeDir, {
        ignoreInitial: true,
        depth: 0,
        ignored: filePath => {
          const base = path.basename(filePath);
          if (filePath === activeDir) return false;
          if (base.startsWith('~$') || base.startsWith('.')) return true;
          return !base.toLowerCase().endsWith('.xlsx');
        },
        awaitWriteFinish: {
          stabilityThreshold: 500,
          pollInterval: 100
        }
      });

      this.watcher.on('error', err => {
        if (err?.code !== 'EBUSY' && err?.code !== 'EPERM') {
          console.warn('[Watcher warning]:', err.message);
        }
      });

      const onFileEvent = (filePath) => {
        const base = path.basename(filePath);
        if (!base.toLowerCase().endsWith('.xlsx') || base.startsWith('~$')) return;
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          this.reloadDataset('realtime_watcher', filePath);
        }, 300);
      };

      this.watcher.on('add', onFileEvent);
      this.watcher.on('change', onFileEvent);
    }

    const mins = Number(this.config.autoRefreshMinutes) || 0;
    if (mins > 0) {
      this.pollTimer = setInterval(() => {
        this.reloadDataset('scheduled_refresh');
      }, mins * 60 * 1000);
    }
  }
}
