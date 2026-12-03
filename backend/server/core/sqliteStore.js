import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export class SqliteStore {
  constructor(dbPath, backupDir) {
    this.dbPath = dbPath;
    this.backupDir = backupDir;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.mkdirSync(backupDir, { recursive: true });

    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS year_datasets (
        year INTEGER PRIMARY KEY,
        updated_at TEXT NOT NULL,
        source_status_json TEXT,
        dataset_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS api_cache (
        cache_key TEXT PRIMARY KEY,
        year INTEGER NOT NULL,
        fetched_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sync_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        year INTEGER,
        trigger TEXT,
        source_name TEXT,
        ok INTEGER NOT NULL DEFAULT 1,
        duration_ms INTEGER DEFAULT 0,
        message TEXT
      );
    `);
  }

  saveYearDataset(year, dataset, sourceStatus = {}) {
    const yr = Number(year) || 2026;
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO year_datasets (year, updated_at, source_status_json, dataset_json)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(year) DO UPDATE SET
        updated_at = excluded.updated_at,
        source_status_json = excluded.source_status_json,
        dataset_json = excluded.dataset_json
    `);
    stmt.run(yr, now, JSON.stringify(sourceStatus), JSON.stringify(dataset));
    this.createAnnualBackup(yr);
    return now;
  }

  getYearDataset(year) {
    const yr = Number(year) || 2026;
    const row = this.db.prepare('SELECT year, updated_at, source_status_json, dataset_json FROM year_datasets WHERE year = ?').get(yr);
    if (!row) return null;
    try {
      return {
        year: row.year,
        updatedAt: row.updated_at,
        sourceStatus: row.source_status_json ? JSON.parse(row.source_status_json) : {},
        dataset: JSON.parse(row.dataset_json)
      };
    } catch {
      return null;
    }
  }

  listStoredYears() {
    const rows = this.db.prepare('SELECT year, updated_at FROM year_datasets ORDER BY year DESC').all();
    return rows.map(r => ({ year: r.year, updatedAt: r.updated_at }));
  }

  saveApiCache(cacheKey, year, payload) {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO api_cache (cache_key, year, fetched_at, payload_json)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        year = excluded.year,
        fetched_at = excluded.fetched_at,
        payload_json = excluded.payload_json
    `);
    stmt.run(String(cacheKey), Number(year) || 2026, now, JSON.stringify(payload));
    return now;
  }

  getApiCache(cacheKey) {
    const row = this.db.prepare('SELECT year, fetched_at, payload_json FROM api_cache WHERE cache_key = ?').get(String(cacheKey));
    if (!row) return null;
    try {
      return {
        year: row.year,
        fetchedAt: row.fetched_at,
        payload: JSON.parse(row.payload_json)
      };
    } catch {
      return null;
    }
  }

  addSyncLog({ year = 2026, trigger = 'manual', sourceName = null, source = null, ok = undefined, status = 'ok', durationMs = 0, message = '' }) {
    const resolvedSource = sourceName || source || 'all';
    const resolvedOk = typeof ok === 'boolean' ? ok : status !== 'error';
    const stmt = this.db.prepare(`
      INSERT INTO sync_logs (timestamp, year, trigger, source_name, ok, duration_ms, message)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(new Date().toISOString(), Number(year) || 2026, String(trigger), String(resolvedSource), resolvedOk ? 1 : 0, Math.round(durationMs), String(message || ''));
    // Mantener últimos 300 logs para evitar crecimiento innecesario
    this.db.exec('DELETE FROM sync_logs WHERE id NOT IN (SELECT id FROM sync_logs ORDER BY id DESC LIMIT 300)');
  }

  getSyncLogs(limit = 30) {
    return this.db
      .prepare('SELECT id, timestamp, year, trigger, source_name AS sourceName, ok, duration_ms AS durationMs, message FROM sync_logs ORDER BY id DESC LIMIT ?')
      .all(limit)
      .map(r => ({ ...r, ok: Boolean(r.ok) }));
  }

  createAnnualBackup(year) {
    const yr = Number(year) || 2026;
    const backupFile = path.join(this.backupDir, `systemdash_${yr}_backup.sqlite`);
    try {
      // Flush WAL antes de copiar o usar VACUUM INTO
      if (fs.existsSync(backupFile)) {
        try {
          fs.unlinkSync(backupFile);
        } catch {
          // continuar si otro descriptor la lee
        }
      }
      const escaped = backupFile.replace(/'/g, "''");
      this.db.exec(`VACUUM INTO '${escaped}'`);
      return { ok: true, filePath: backupFile, fileName: path.basename(backupFile) };
    } catch {
      try {
        this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
        fs.copyFileSync(this.dbPath, backupFile);
        return { ok: true, filePath: backupFile, fileName: path.basename(backupFile) };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }
  }

  listDbBackups() {
    if (!fs.existsSync(this.backupDir)) return [];
    return fs
      .readdirSync(this.backupDir, { withFileTypes: true })
      .filter(e => e.isFile() && e.name.endsWith('.sqlite'))
      .map(e => {
        const full = path.join(this.backupDir, e.name);
        const st = fs.statSync(full);
        return {
          fileName: e.name,
          fullPath: full,
          sizeKb: Math.round(st.size / 1024),
          updatedAt: st.mtime.toISOString()
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}
