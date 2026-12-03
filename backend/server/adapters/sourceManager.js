import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import chokidar from 'chokidar';
import XLSX from 'xlsx';
import { runAnalyticalEtl } from '../core/etlEngine.js';
import {
  seedInitialSecretsIfMissing,
  loadSecrets,
  saveSecrets,
  getMaskedSecretsStatus
} from '../core/security.js';
import { SqliteStore } from '../core/sqliteStore.js';
import { fetchMetaAdsSnapshot } from './metaAdsAdapter.js';
import { fetchCanvasEnrollments } from './canvasAdapter.js';
import { exportConsolidadoWithFifoBackup } from '../core/consolidadoExporter.js';

export function detectCloudDesktopFolders() {
  const home = os.homedir();
  const candidates = { onedrive: [], googleDrive: [] };

  for (const envKey of ['OneDriveCommercial', 'OneDriveConsumer', 'OneDrive']) {
    if (process.env[envKey] && fs.existsSync(process.env[envKey])) {
      candidates.onedrive.push(process.env[envKey]);
    }
  }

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
    // ignorar permisos
  }

  for (const driveLetter of ['G:', 'H:', 'I:']) {
    for (const sub of ['Mi unidad', 'My Drive', 'Unidades compartidas']) {
      const p = path.join(`${driveLetter}\\`, sub);
      if (fs.existsSync(p)) candidates.googleDrive.push(p);
    }
  }

  return candidates;
}

function listXlsxInDir(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) return [];
  try {
    const stat = fs.statSync(dirPath);
    if (!stat.isDirectory()) return [];
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    return entries
      .filter(
        e =>
          e.isFile() &&
          e.name.toLowerCase().endsWith('.xlsx') &&
          !e.name.startsWith('~$') &&
          !e.name.startsWith('.')
      )
      .map(e => {
        const fullPath = path.join(dirPath, e.name);
        const st = fs.statSync(fullPath);
        return {
          name: e.name,
          fullPath,
          mtimeMs: st.mtimeMs,
          mtime: st.mtime.toISOString(),
          sizeKb: Math.round(st.size / 1024)
        };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return [];
  }
}

function computeDatasetFingerprint(dataset) {
  if (!dataset) return '';
  const summary = {
    year: dataset.activeYear,
    cohorts: (dataset.cohorts || []).map(c => [
      c.codificacion, c.matriculados, c.leadsMeta, c.gastoMeta, c.ingresoReal, c.presupuestoAsignado, c.becados, c.retirados
    ]),
    campaignsCount: (dataset.campaigns || []).length,
    snapshotsCount: (dataset.monthlySnapshots || []).length
  };
  return crypto.createHash('sha1').update(JSON.stringify(summary)).digest('hex');
}

export class SourceManager {
  constructor(configPath) {
    this.configPath = configPath;
    this.backendRoot = path.resolve(path.dirname(configPath), '..');
    this.secretsPath = path.join(path.dirname(configPath), 'secrets.enc.json');
    this.dbPath = path.join(this.backendRoot, 'data', 'systemdash.sqlite');
    this.dbBackupDir = path.join(this.backendRoot, 'data', 'backups_db');

    seedInitialSecretsIfMissing(this.secretsPath, this.backendRoot);
    this.store = new SqliteStore(this.dbPath, this.dbBackupDir);
    this.config = this.loadConfig();

    this.cachedDataset = null;
    this.lastExportFingerprint = '';
    this.lastConsolidadoExport = null;
    this.sourceStatus = {
      excels: {},
      metaApi: { ok: false, status: 'pending', message: 'Pendiente de sincronización', lastSync: null },
      canvasApi: { ok: false, status: 'pending', message: 'Pendiente de sincronización', lastSync: null },
      sqlite: { dbPath: this.dbPath, usingFallback: false }
    };

    this.watcher = null;
    this.timers = {
      excels: null,
      meta: null,
      canvas: null,
      consolidadoExcel: null
    };
    this.listeners = new Set();
    this.syncHistory = [];
    this.lastSyncStatus = { ok: true, mode: this.config.activeMode, message: 'Inicializando...' };
    this._syncLocks = { meta: false, canvas: false, excels: false, export: false };

    this.restoreFromSqliteIfAvailable();
  }

  loadConfig() {
    const raw = fs.readFileSync(this.configPath, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      activeYear: Number(parsed.activeYear) || 2026,
      availableYears: parsed.availableYears || [2026, 2027],
      activeMode: parsed.activeMode || 'cloud_hybrid',
      watchRealTime: parsed.watchRealTime !== false,
      autoRefreshMinutes: Number(parsed.autoRefreshMinutes) || 1440,
      paths: {
        historicoForDir: '',
        reporteVentasDir: '',
        tematicasPath: '',
        programacionDir: '',
        presupuestoExcelPath: '',
        consolidadoOutputDir: '',
        localFallbackDir: './data',
        ...(parsed.paths || {})
      },
      pollingMinutes: {
        meta: 1440,
        canvas: 1440,
        excels: 1440,
        consolidadoExcel: 60,
        ...(parsed.pollingMinutes || {})
      },
      rules: {
        includeZeroStudentSales: true,
        backupMaxFiles: 65,
        metaAutoEnabled: true,
        canvasAutoEnabled: true,
        ...(parsed.rules || {})
      },
      localFolder: parsed.localFolder || {
        directoryPath: './data',
        files: {}
      }
    };
  }

  restoreFromSqliteIfAvailable() {
    try {
      const year = this.config.activeYear || 2026;
      const saved = this.store.getYearDataset(year);
      if (saved && saved.dataset) {
        this.cachedDataset = saved.dataset;
        if (saved.sourceStatus) {
          this.sourceStatus = {
            ...this.sourceStatus,
            ...saved.sourceStatus,
            sqlite: { dbPath: this.dbPath, usingFallback: false, restoredAt: saved.updatedAt }
          };
        }
        this.lastExportFingerprint = computeDatasetFingerprint(this.cachedDataset);
        this.lastSyncStatus = {
          ok: true,
          timestamp: saved.updatedAt,
          trigger: 'sqlite_boot',
          cohortsCount: this.cachedDataset.cohorts?.length || 0,
          campaignsCount: this.cachedDataset.campaigns?.length || 0
        };
      }
    } catch (err) {
      console.warn('[SQLite restore warning]:', err.message);
    }
  }

  resolveLocalFallbackDir() {
    const raw = this.config.paths?.localFallbackDir || this.config.localFolder?.directoryPath || './data';
    return path.isAbsolute(raw) ? raw : path.resolve(this.backendRoot, raw);
  }

  resolveExcelFile(configuredPath, fallbackDir, matchers, preferredYear = null) {
    const checkCandidateDir = (dir) => {
      const files = listXlsxInDir(dir);
      for (const pred of matchers) {
        const hit = files.find(pred);
        if (hit) return { found: true, path: hit.fullPath, name: hit.name, mtime: hit.mtime, sizeKb: hit.sizeKb };
      }
      return null;
    };

    if (configuredPath) {
      const resolved = path.isAbsolute(configuredPath) ? configuredPath : path.resolve(this.backendRoot, configuredPath);
      if (fs.existsSync(resolved)) {
        const st = fs.statSync(resolved);
        if (st.isFile()) {
          // Si el usuario indicó un archivo (ej. Productos con temáticas_2026.xlsx) pero cambió a otro año, buscar primero carpeta/<year>/ o archivo_<year>
          if (preferredYear && !path.basename(resolved).includes(String(preferredYear))) {
            const parentDir = path.dirname(resolved);
            const yearSub = path.join(parentDir, String(preferredYear));
            const subHit = checkCandidateDir(yearSub) || checkCandidateDir(parentDir);
            if (subHit && subHit.name.includes(String(preferredYear))) {
              return { ...subHit, origin: 'configured_year_path', configuredPath: resolved };
            }
          }
          return {
            found: true,
            path: resolved,
            name: path.basename(resolved),
            mtime: st.mtime.toISOString(),
            sizeKb: Math.round(st.size / 1024),
            origin: 'configured_file',
            configuredPath: resolved
          };
        }
        if (st.isDirectory()) {
          if (preferredYear) {
            const yearSub = path.join(resolved, String(preferredYear));
            const subHit = checkCandidateDir(yearSub);
            if (subHit) return { ...subHit, origin: 'configured_year_dir', configuredPath: resolved };
          }
          const dirHit = checkCandidateDir(resolved);
          if (dirHit) return { ...dirHit, origin: 'configured_dir', configuredPath: resolved };
        }
      }
    }

    // Fallback a carpeta local ./data solo si no existe o falló ruta nube
    if (fallbackDir) {
      const fbHit = checkCandidateDir(fallbackDir);
      if (fbHit) {
        return { ...fbHit, origin: 'local_fallback', configuredPath: configuredPath || null };
      }
    }

    return {
      found: false,
      path: null,
      name: null,
      mtime: null,
      sizeKb: 0,
      origin: 'missing',
      configuredPath: configuredPath || null
    };
  }

  discoverAllSources(year = this.config.activeYear) {
    const y = Number(year) || 2026;
    const pathsCfg = this.config.paths || {};
    const fbDir = this.resolveLocalFallbackDir();

    const historico = this.resolveExcelFile(
      pathsCfg.historicoForDir,
      fbDir,
      [
        f => /hist[oó]rico.*(ic|resultado)/i.test(f.name),
        f => /hist[oó]rico/i.test(f.name)
      ]
    );

    const reporteVentas = this.resolveExcelFile(
      pathsCfg.reporteVentasDir,
      y === 2026 ? fbDir : null,
      [
        f => new RegExp(`reporte de ventas diario.*${y}`, 'i').test(f.name),
        f => /reporte de ventas diario/i.test(f.name),
        f => /ventas diario/i.test(f.name)
      ],
      y
    );

    const tematicas = this.resolveExcelFile(
      pathsCfg.tematicasPath,
      y === 2026 ? fbDir : null,
      [
        f => new RegExp(`tem[aá]tic.*${y}`, 'i').test(f.name),
        f => /tem[aá]tic/i.test(f.name),
        f => /registro de programaci[oó]n/i.test(f.name)
      ],
      y
    );

    const progDir = pathsCfg.programacionDir || fbDir;
    const programacion2026 = this.resolveExcelFile(
      progDir,
      fbDir,
      [f => /programaci[oó]n[_\s-]*2026/i.test(f.name)]
    );
    const programacion2027 = this.resolveExcelFile(
      progDir,
      fbDir,
      [f => /programaci[oó]n[_\s-]*2027/i.test(f.name)]
    );

    const presupuestoExcel = this.resolveExcelFile(
      pathsCfg.presupuestoExcelPath,
      y === 2026 ? fbDir : null,
      [
        f => /conversiones meta/i.test(f.name),
        f => /presupuesto/i.test(f.name)
      ],
      y === 2026 ? null : y
    );

    const leadsMensuales = this.resolveExcelFile(
      fbDir,
      fbDir,
      [f => /leads programa|iq pucp/i.test(f.name)]
    );

    return {
      activeYear: y,
      fallbackDir: fbDir,
      historico,
      reporteVentas,
      tematicas,
      programacion2026,
      programacion2027,
      presupuestoExcel,
      leadsMensuales
    };
  }

  readWorkbookSafe(filePath) {
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
      const buf = fs.readFileSync(filePath);
      return XLSX.read(buf, { type: 'buffer', cellDates: true });
    } catch (err) {
      console.warn(`[Workbook read warning] ${filePath}: ${err.message}`);
      return null;
    }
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
        // continuar
      }
    }
  }

  async syncMetaApi({ trigger = 'manual' } = {}) {
    if (this._syncLocks.meta) return { ok: false, skipped: true, reason: 'En ejecución' };
    this._syncLocks.meta = true;
    const y = Number(this.config.activeYear) || 2026;
    const t0 = Date.now();

    try {
      const secrets = loadSecrets(this.secretsPath, this.backendRoot);
      if (!secrets.metaAccessToken || !secrets.metaAdAccountId) {
        const msg = 'Token o Ad Account de Meta Ads no configurado.';
        this.sourceStatus.metaApi = { ok: false, status: 'unconfigured', message: msg, lastSync: new Date().toISOString() };
        this.store.addSyncLog({ source: 'meta_api', year: y, status: 'warning', message: msg, durationMs: Date.now() - t0 });
        return { ok: false, error: msg };
      }

      const snapshot = await fetchMetaAdsSnapshot({
        accessToken: secrets.metaAccessToken,
        adAccountId: secrets.metaAdAccountId,
        year: y
      });

      this.store.saveApiCache(`meta_${y}`, y, snapshot);
      const durationMs = Date.now() - t0;
      const msg = `${snapshot.campaignInsights.length} campañas · ${snapshot.monthlyInsights.length} cortes mensuales (${y})`;
      this.sourceStatus.metaApi = {
        ok: true,
        status: 'connected',
        accountId: snapshot.accountId,
        campaignsCount: snapshot.campaignInsights.length,
        monthlyCount: snapshot.monthlyInsights.length,
        warnings: snapshot.warnings,
        message: msg,
        lastSync: snapshot.fetchedAt,
        durationMs
      };
      this.store.addSyncLog({ source: 'meta_api', year: y, status: 'ok', message: `[${trigger}] ${msg}`, durationMs });
      return { ok: true, snapshot };
    } catch (err) {
      const durationMs = Date.now() - t0;
      const cached = this.store.getApiCache(`meta_${y}`);
      this.sourceStatus.metaApi = {
        ok: false,
        status: cached ? 'cached_fallback' : 'error',
        message: err.message,
        lastSync: cached?.updatedAt || this.sourceStatus.metaApi.lastSync,
        durationMs
      };
      this.store.addSyncLog({ source: 'meta_api', year: y, status: 'error', message: `[${trigger}] ${err.message}`, durationMs });
      return { ok: false, error: err.message, usedCache: Boolean(cached) };
    } finally {
      this._syncLocks.meta = false;
    }
  }

  async syncCanvasApi({ trigger = 'manual' } = {}) {
    if (this._syncLocks.canvas) return { ok: false, skipped: true, reason: 'En ejecución' };
    this._syncLocks.canvas = true;
    const y = Number(this.config.activeYear) || 2026;
    const t0 = Date.now();

    try {
      const secrets = loadSecrets(this.secretsPath, this.backendRoot);
      if (!secrets.canvasToken || !secrets.canvasBaseUrl) {
        const msg = 'Token de Canvas LMS no configurado.';
        this.sourceStatus.canvasApi = { ok: false, status: 'unconfigured', message: msg, lastSync: new Date().toISOString() };
        this.store.addSyncLog({ source: 'canvas_api', year: y, status: 'warning', message: msg, durationMs: Date.now() - t0 });
        return { ok: false, error: msg };
      }

      const cohortsList = this.cachedDataset?.cohorts || [];
      const canvasSnapshot = await fetchCanvasEnrollments({
        baseUrl: secrets.canvasBaseUrl,
        token: secrets.canvasToken,
        year: y,
        cohorts: cohortsList
      });

      this.store.saveApiCache(`canvas_${y}`, y, canvasSnapshot);
      const durationMs = Date.now() - t0;
      const matched = Object.keys(canvasSnapshot.enrollmentsByCode || {}).length;
      const msg = `${matched} programas actualizados desde ${canvasSnapshot.totalCoursesScanned} aulas Canvas (${y})`;
      this.sourceStatus.canvasApi = {
        ok: true,
        status: 'connected',
        matchedCohorts: matched,
        totalCoursesScanned: canvasSnapshot.totalCoursesScanned,
        message: msg,
        lastSync: canvasSnapshot.fetchedAt,
        durationMs
      };
      this.store.addSyncLog({ source: 'canvas_api', year: y, status: 'ok', message: `[${trigger}] ${msg}`, durationMs });
      return { ok: true, snapshot: canvasSnapshot };
    } catch (err) {
      const durationMs = Date.now() - t0;
      const cached = this.store.getApiCache(`canvas_${y}`);
      this.sourceStatus.canvasApi = {
        ok: false,
        status: cached ? 'cached_fallback' : 'error',
        message: err.message,
        lastSync: cached?.updatedAt || this.sourceStatus.canvasApi.lastSync,
        durationMs
      };
      this.store.addSyncLog({ source: 'canvas_api', year: y, status: 'error', message: `[${trigger}] ${err.message}`, durationMs });
      return { ok: false, error: err.message, usedCache: Boolean(cached) };
    } finally {
      this._syncLocks.canvas = false;
    }
  }

  async reloadDataset(trigger = 'manual', changedFile = null) {
    if (this._syncLocks.excels) return this.cachedDataset;
    this._syncLocks.excels = true;
    const startMs = Date.now();
    const activeYear = Number(this.config.activeYear) || 2026;

    try {
      const discovered = this.discoverAllSources(activeYear);

      const conversionesWb = this.readWorkbookSafe(discovered.presupuestoExcel.path);
      const leadsWb = activeYear === 2026 ? this.readWorkbookSafe(discovered.leadsMensuales.path) : null;
      const historicoWb = this.readWorkbookSafe(discovered.historico.path);
      const tematicasWb = this.readWorkbookSafe(discovered.tematicas.path);
      const ventasWb = this.readWorkbookSafe(discovered.reporteVentas.path);
      const programacion2026Wb = this.readWorkbookSafe(discovered.programacion2026.path);
      const programacion2027Wb = this.readWorkbookSafe(discovered.programacion2027.path);

      const metaApiCache = this.store.getApiCache(`meta_${activeYear}`)?.payload || null;
      const canvasApiCache = this.store.getApiCache(`canvas_${activeYear}`)?.payload || null;

      this.sourceStatus.excels = {
        historico: { ...discovered.historico, loaded: Boolean(historicoWb) },
        reporteVentas: { ...discovered.reporteVentas, loaded: Boolean(ventasWb) },
        tematicas: { ...discovered.tematicas, loaded: Boolean(tematicasWb) },
        programacion2026: { ...discovered.programacion2026, loaded: Boolean(programacion2026Wb) },
        programacion2027: { ...discovered.programacion2027, loaded: Boolean(programacion2027Wb) },
        presupuestoExcel: { ...discovered.presupuestoExcel, loaded: Boolean(conversionesWb) }
      };

      const filesLoaded = [
        discovered.historico,
        discovered.reporteVentas,
        discovered.tematicas,
        discovered.programacion2026,
        discovered.programacion2027,
        discovered.presupuestoExcel
      ]
        .filter(x => x.found)
        .map(x => ({ name: x.name, fullPath: x.path, mtime: x.mtime, sizeKb: x.sizeKb, origin: x.origin }));

      const durationMs = Date.now() - startMs;
      const sourceMeta = {
        activeMode: this.config.activeMode,
        activeYear,
        activeDirectory: discovered.historico.path ? path.dirname(discovered.historico.path) : discovered.fallbackDir,
        trigger,
        changedFile: changedFile ? path.basename(changedFile) : null,
        processingMs: durationMs,
        filesLoaded,
        sourceStatus: this.sourceStatus
      };

      const nextDataset = runAnalyticalEtl({
        conversionesWb,
        leadsWb,
        historicoWb,
        tematicasWb,
        ventasWb,
        programacion2026Wb,
        programacion2027Wb,
        metaApiData: metaApiCache,
        canvasApiData: canvasApiCache,
        activeYear,
        rules: this.config.rules,
        sourceMeta
      });

      // Si las rutas principales de Excel estuvieron inaccesibles y el ETL vino vacío pero tenemos SQLite para ese año, proteger UI con respaldo SQLite
      const criticalMissing = !historicoWb && !conversionesWb && !ventasWb;
      const existingSqlite = this.store.getYearDataset(activeYear);
      if (criticalMissing && nextDataset.cohorts.length === 0 && existingSqlite?.dataset?.cohorts?.length > 0) {
        this.cachedDataset = {
          ...existingSqlite.dataset,
          sourceMeta: {
            ...(existingSqlite.dataset.sourceMeta || {}),
            usingSqliteFallback: true,
            fallbackReason: 'Rutas de red/nube temporalmente inaccesibles. Sirviendo respaldo interno SQLite.'
          }
        };
        this.sourceStatus.sqlite = { dbPath: this.dbPath, usingFallback: true, restoredAt: existingSqlite.updatedAt };
        this.store.addSyncLog({
          source: 'excels_etl',
          year: activeYear,
          status: 'warning',
          message: `[${trigger}] Rutas Excel inaccesibles; usando respaldo SQLite (${existingSqlite.updatedAt}).`,
          durationMs: Date.now() - startMs
        });
      } else {
        this.cachedDataset = nextDataset;
        this.sourceStatus.sqlite = { dbPath: this.dbPath, usingFallback: false, lastSavedAt: nextDataset.generatedAt };
        this.store.saveYearDataset(activeYear, nextDataset, this.sourceStatus);
        this.store.addSyncLog({
          source: 'excels_etl',
          year: activeYear,
          status: 'ok',
          message: `[${trigger}] ${nextDataset.cohorts.length} cohortes · ${nextDataset.campaigns.length} campañas (${activeYear})`,
          durationMs: Date.now() - startMs
        });
      }

      const syncEvent = {
        timestamp: this.cachedDataset.generatedAt,
        activeYear,
        trigger,
        changedFile: sourceMeta.changedFile,
        processingMs: Date.now() - startMs,
        cohortsCount: this.cachedDataset.cohorts.length,
        campaignsCount: this.cachedDataset.campaigns.length,
        mode: this.config.activeMode
      };

      this.syncHistory = [syncEvent, ...this.syncHistory.slice(0, 19)];
      this.lastSyncStatus = { ok: true, ...syncEvent };

      this.notifyListeners({
        type: 'dataset_updated',
        syncEvent
      });

      return this.cachedDataset;
    } finally {
      this._syncLocks.excels = false;
    }
  }

  async syncAll(trigger = 'manual_full') {
    const y = Number(this.config.activeYear) || 2026;
    // 1. Primer pase de Excels para poblar cohortes del año objetivo (si aún no estaban)
    await this.reloadDataset(`${trigger}:pre_excel`);

    // 2. Sincronizar APIs habilitadas
    const jobs = [];
    if (this.config.rules?.metaAutoEnabled !== false) {
      jobs.push(this.syncMetaApi({ trigger }));
    }
    if (this.config.rules?.canvasAutoEnabled !== false) {
      jobs.push(this.syncCanvasApi({ trigger }));
    }
    await Promise.all(jobs);

    // 3. Segundo pase de Excels aplicando resultados frescos de Meta API + Canvas API + guardando SQLite
    const dataset = await this.reloadDataset(`${trigger}:final_etl`);

    // 4. Backup anual SQLite + exportación Consolidado_Automatico.xlsx si corresponde
    try {
      this.store.createAnnualBackup(y);
    } catch (err) {
      console.warn('[SQLite backup warning]:', err.message);
    }

    await this.exportConsolidadoNow({ force: false, trigger });
    return dataset;
  }

  async syncSingleSource(sourceName, trigger = 'manual_single') {
    if (sourceName === 'meta') {
      const res = await this.syncMetaApi({ trigger });
      await this.reloadDataset(`after_meta_${trigger}`);
      return res;
    }
    if (sourceName === 'canvas') {
      const res = await this.syncCanvasApi({ trigger });
      await this.reloadDataset(`after_canvas_${trigger}`);
      return res;
    }
    if (sourceName === 'consolidado') {
      return this.exportConsolidadoNow({ force: true, trigger });
    }
    await this.reloadDataset(trigger);
    return { ok: true };
  }

  async exportConsolidadoNow({ force = false, trigger = 'manual' } = {}) {
    if (this._syncLocks.export) return { ok: false, skipped: true };
    if (!this.cachedDataset) return { ok: false, error: 'Sin dataset cargado aún' };
    this._syncLocks.export = true;
    const t0 = Date.now();
    const y = Number(this.config.activeYear) || 2026;

    try {
      const fp = computeDatasetFingerprint(this.cachedDataset);
      if (!force && fp && fp === this.lastExportFingerprint && this.lastConsolidadoExport?.ok) {
        return {
          ok: true,
          skippedUnchanged: true,
          ...this.lastConsolidadoExport
        };
      }

      const res = await exportConsolidadoWithFifoBackup({
        dataset: this.cachedDataset,
        year: y,
        sourceStatus: this.sourceStatus,
        outputBaseDir: this.config.paths?.consolidadoOutputDir,
        fallbackBaseDir: path.join(this.backendRoot, 'data', 'exports'),
        maxBackups: Number(this.config.rules?.backupMaxFiles) || 65
      });

      this.lastExportFingerprint = fp;
      this.lastConsolidadoExport = {
        ...res,
        exportedAt: new Date().toISOString(),
        durationMs: Date.now() - t0
      };
      this.store.addSyncLog({
        source: 'consolidado_xlsx',
        year: y,
        status: 'ok',
        message: `[${trigger}] ${res.filePath}${res.backupCreated ? ' (+backup FIFO)' : ''}`,
        durationMs: Date.now() - t0
      });
      return this.lastConsolidadoExport;
    } catch (err) {
      this.store.addSyncLog({
        source: 'consolidado_xlsx',
        year: y,
        status: 'error',
        message: `[${trigger}] ${err.message}`,
        durationMs: Date.now() - t0
      });
      return { ok: false, error: err.message };
    } finally {
      this._syncLocks.export = false;
    }
  }

  saveConfig(nextPartial) {
    const prev = this.config;
    this.config = {
      ...prev,
      ...nextPartial,
      activeYear: Number(nextPartial.activeYear ?? prev.activeYear) || 2026,
      paths: { ...prev.paths, ...(nextPartial.paths || {}) },
      pollingMinutes: { ...prev.pollingMinutes, ...(nextPartial.pollingMinutes || {}) },
      rules: { ...prev.rules, ...(nextPartial.rules || {}) }
    };
    fs.writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf-8');
    this.setupWatchers();

    const yearChanged = Number(prev.activeYear) !== Number(this.config.activeYear);
    if (yearChanged) {
      // Cargar inmediato respaldo SQLite del año nuevo si existe mientras corre syncAll en segundo plano
      this.restoreFromSqliteIfAvailable();
      return this.syncAll('year_switch');
    }
    return this.reloadDataset('config_change');
  }

  updateSecrets(partialSecrets) {
    const status = saveSecrets(this.secretsPath, this.backendRoot, partialSecrets);
    this.store.addSyncLog({
      source: 'security',
      year: this.config.activeYear,
      status: 'ok',
      message: 'Credenciales actualizadas y cifradas con AES-256-GCM en servidor.',
      durationMs: 0
    });
    return status;
  }

  getPublicConfigState() {
    return {
      ok: true,
      config: this.config,
      secretsStatus: getMaskedSecretsStatus(this.secretsPath, this.backendRoot),
      sourceStatus: this.sourceStatus,
      detectedCloudPaths: detectCloudDesktopFolders(),
      storedYears: this.store.listStoredYears(),
      dbBackups: this.store.listDbBackups(),
      syncLogs: this.store.getSyncLogs(40),
      lastConsolidadoExport: this.lastConsolidadoExport,
      syncHistory: this.syncHistory
    };
  }

  getMetaAnalytics() {
    const y = Number(this.config.activeYear) || 2026;
    const cache = this.store.getApiCache(`meta_${y}`);
    const payload = cache?.payload || null;
    const cohortByCode = new Map((this.cachedDataset?.cohorts || []).map(c => [c.codificacion, c]));
    const enrichedCampMap = new Map((this.cachedDataset?.campaigns || []).map(c => [c.nombreCampana.toUpperCase(), c]));

    const enrichedCampaigns = (payload?.campaignInsights || []).map(m => {
      const matched = enrichedCampMap.get(String(m.campaignName || '').trim().toUpperCase());
      const cohort = matched ? cohortByCode.get(matched.codigoBase) : null;
      return {
        ...m,
        codigoBase: matched?.codigoBase || null,
        canalMeta: matched?.canalMeta || 'Formulario Meta Ads',
        programa: cohort?.programa || matched?.programaNombre || m.campaignName,
        tematica: cohort?.tematica || matched?.tematica || 'Otros',
        tematicaColor: cohort?.tematicaColor || matched?.tematicaColor || '#64748B',
        matriculadosCohorte: cohort?.matriculados || 0,
        ingresoAtribuido: matched?.ingresoAtribuido || 0,
        roasRef: matched?.roasRef || 0
      };
    });

    return {
      ok: true,
      year: y,
      hasData: Boolean(payload),
      fetchedAt: payload?.fetchedAt || cache?.updatedAt || null,
      accountId: payload?.accountId || this.sourceStatus.metaApi?.accountId || null,
      status: this.sourceStatus.metaApi,
      campaigns: payload?.campaigns || [],
      campaignInsights: enrichedCampaigns,
      monthlyInsights: payload?.monthlyInsights || [],
      platformBreakdown: payload?.platformBreakdown || [],
      demographicBreakdown: payload?.demographicBreakdown || [],
      regionBreakdown: payload?.regionBreakdown || [],
      topCreatives: payload?.topCreatives || [],
      activities: payload?.activities || [],
      warnings: payload?.warnings || []
    };
  }

  setupWatchers() {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    for (const k of Object.keys(this.timers)) {
      if (this.timers[k]) {
        clearInterval(this.timers[k]);
        this.timers[k] = null;
      }
    }

    const toMs = (mins, fb) => {
      const n = Math.max(1, Number(mins) || fb);
      return Math.min(n * 60 * 1000, 2_000_000_000);
    };

    const p = this.config.pollingMinutes || {};
    this.timers.excels = setInterval(() => {
      this.reloadDataset('polling_excels');
    }, toMs(p.excels, 1440));

    this.timers.meta = setInterval(() => {
      if (this.config.rules?.metaAutoEnabled !== false) {
        this.syncSingleSource('meta', 'polling_meta');
      }
    }, toMs(p.meta, 1440));

    this.timers.canvas = setInterval(() => {
      if (this.config.rules?.canvasAutoEnabled !== false) {
        this.syncSingleSource('canvas', 'polling_canvas');
      }
    }, toMs(p.canvas, 1440));

    this.timers.consolidadoExcel = setInterval(() => {
      this.exportConsolidadoNow({ force: false, trigger: 'polling_hourly_export' });
    }, toMs(p.consolidadoExcel, 60));

    // Watcher ligero solo sobre ./data (localFallbackDir) y programacionDir local (evitar saturar unidades virtuales H:\)
    const watchTargets = [this.resolveLocalFallbackDir()].filter(d => d && fs.existsSync(d));
    const progDir = this.config.paths?.programacionDir;
    if (progDir && !/^[GHI]:\\/i.test(progDir) && fs.existsSync(progDir) && !watchTargets.includes(progDir)) {
      watchTargets.push(progDir);
    }

    if (this.config.watchRealTime && watchTargets.length > 0) {
      let debounceTimer = null;
      this.watcher = chokidar.watch(watchTargets, {
        ignoreInitial: true,
        depth: 0,
        ignored: filePath => {
          const base = path.basename(filePath);
          if (watchTargets.includes(filePath)) return false;
          if (base.startsWith('~$') || base.startsWith('.') || base.includes('Consolidado_Automatico')) return true;
          return !base.toLowerCase().endsWith('.xlsx');
        },
        awaitWriteFinish: { stabilityThreshold: 600, pollInterval: 150 }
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
        }, 700);
      };

      this.watcher.on('add', onFileEvent);
      this.watcher.on('change', onFileEvent);
    }
  }

  getDataset() {
    return this.cachedDataset;
  }

  stop() {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    for (const k of Object.keys(this.timers)) {
      if (this.timers[k]) {
        clearInterval(this.timers[k]);
        this.timers[k] = null;
      }
    }
    try {
      this.store?.close();
    } catch {
      // ignore
    }
  }
}
