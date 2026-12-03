import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { fileURLToPath } from 'url';
import { SourceManager, detectCloudDesktopFolders } from './adapters/sourceManager.js';
import { createConsolidadoWorkbook } from './core/consolidadoExporter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT_DIR, 'config', 'sources.config.json');

const app = express();
const PORT = process.env.PORT || 3080;

app.use(cors());
app.use(express.json({ limit: '2mb' }));

const sourceManager = new SourceManager(CONFIG_PATH);

// Subida manual de archivos Excel hacia carpeta local de respaldo
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const targetDir = sourceManager.resolveLocalFallbackDir();
    fs.mkdirSync(targetDir, { recursive: true });
    cb(null, targetDir);
  },
  filename: (_req, file, cb) => {
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    cb(null, originalName);
  }
});
const upload = multer({ storage });

// 1. Obtener dataset analítico completo
app.get('/api/dashboard', async (_req, res) => {
  try {
    if (!sourceManager.cachedDataset) {
      await sourceManager.reloadDataset('initial_load');
    }
    res.json({
      ok: true,
      dataset: sourceManager.cachedDataset,
      config: sourceManager.config,
      sourceStatus: sourceManager.sourceStatus,
      syncHistory: sourceManager.syncHistory
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 2. Forzar recarga inmediata (Excels + APIs habilitadas o solo Excels)
app.post('/api/reload', async (_req, res) => {
  try {
    const dataset = await sourceManager.reloadDataset('manual_button');
    res.json({
      ok: true,
      dataset,
      sourceStatus: sourceManager.sourceStatus,
      syncHistory: sourceManager.syncHistory
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 3. Sincronización completa (Excels + Meta API + Canvas API + SQLite Backup + Consolidado_Automatico.xlsx)
app.post('/api/sync/all', async (_req, res) => {
  try {
    const dataset = await sourceManager.syncAll('manual_sync_all');
    res.json({
      ok: true,
      dataset,
      state: sourceManager.getPublicConfigState()
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/sync/:source', async (req, res) => {
  try {
    const source = String(req.params.source || '').toLowerCase();
    const result = await sourceManager.syncSingleSource(source, 'manual_source_sync');
    res.json({
      ok: result?.ok !== false,
      result,
      dataset: sourceManager.cachedDataset,
      state: sourceManager.getPublicConfigState()
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 4. Configuración integral, rutas, polling, reglas y secretos cifrados (enmascarados en GET)
app.get('/api/config', (_req, res) => {
  res.json(sourceManager.getPublicConfigState());
});

app.post('/api/config', async (req, res) => {
  try {
    const nextConfig = req.body || {};
    const dataset = await sourceManager.saveConfig(nextConfig);
    res.json({
      ok: true,
      dataset,
      state: sourceManager.getPublicConfigState()
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/config/secrets', async (req, res) => {
  try {
    const body = req.body || {};
    const secretsStatus = sourceManager.updateSecrets({
      metaAccessToken: body.metaAccessToken,
      metaAdAccountId: body.metaAdAccountId,
      canvasToken: body.canvasToken,
      canvasBaseUrl: body.canvasBaseUrl
    });
    res.json({
      ok: true,
      secretsStatus,
      state: sourceManager.getPublicConfigState()
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Retrocompatibilidad /api/sources
app.get('/api/sources', (_req, res) => {
  res.json({
    ok: true,
    config: sourceManager.config,
    detectedCloudPaths: detectCloudDesktopFolders(),
    syncHistory: sourceManager.syncHistory,
    sourceStatus: sourceManager.sourceStatus
  });
});

app.post('/api/sources', async (req, res) => {
  try {
    const dataset = await sourceManager.saveConfig(req.body || {});
    res.json({
      ok: true,
      config: sourceManager.config,
      dataset,
      syncHistory: sourceManager.syncHistory
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 5. Módulo dedicado Meta Ads API (demografía, ubicaciones, mensual, creativos, auditoría)
app.get('/api/meta-analytics', async (req, res) => {
  try {
    if (req.query.refresh === '1') {
      await sourceManager.syncSingleSource('meta', 'meta_view_refresh');
    }
    res.json(sourceManager.getMetaAnalytics());
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 6. Exportar / Descargar Consolidado_Automatico.xlsx con fórmulas vivas + respaldo FIFO
app.get('/api/export/consolidado', async (req, res) => {
  try {
    if (!sourceManager.cachedDataset) {
      await sourceManager.reloadDataset('export_request');
    }
    const y = Number(req.query.year || sourceManager.config.activeYear) || 2026;
    const targetDataset =
      y === Number(sourceManager.cachedDataset?.activeYear || 2026)
        ? sourceManager.cachedDataset
        : sourceManager.store.getYearDataset(y)?.dataset || sourceManager.cachedDataset;

    if (!targetDataset) {
      return res.status(404).json({ ok: false, error: `No hay datos consolidados disponibles para ${y}.` });
    }

    if (req.query.saveDisk === '1') {
      await sourceManager.exportConsolidadoNow({ force: true, trigger: 'browser_download' });
    }

    const wb = await createConsolidadoWorkbook(targetDataset, y, sourceManager.sourceStatus);
    const buffer = await wb.xlsx.writeBuffer();

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Consolidado_Automatico_${y}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 7. Generar Backup anual SQLite bajo demanda
app.post('/api/db/backup', (req, res) => {
  try {
    const y = Number(req.body?.year || sourceManager.config.activeYear) || 2026;
    const backupInfo = sourceManager.store.createAnnualBackup(y);
    res.json({
      ok: true,
      backupInfo,
      dbBackups: sourceManager.store.listDbBackups()
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 8. Subir/Actualizar archivo Excel desde el navegador
app.post('/api/upload-excel', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ ok: false, error: 'No se recibió ningún archivo .xlsx' });
    }
    const dataset = await sourceManager.reloadDataset('browser_upload', req.file.path);
    res.json({
      ok: true,
      uploadedFile: req.file.filename,
      dataset,
      syncHistory: sourceManager.syncHistory
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 9. Canal Server-Sent Events (SSE)
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'connected', status: sourceManager.lastSyncStatus })}\n\n`);

  const unsubscribe = sourceManager.onUpdate((payload) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  });

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    unsubscribe();
  });
});

// 10. Servir interfaz compilada de producción (cuando existe frontend/dist)
const distDir = path.resolve(ROOT_DIR, '..', 'frontend', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

async function bootstrap() {
  try {
    await sourceManager.reloadDataset('server_startup');
  } catch (err) {
    console.error('[PUCP Meta Ads SystemDash] Advertencia al cargar datos iniciales:', err.message);
  }
  sourceManager.setupWatchers();
  const server = app.listen(PORT, () => {
    console.log(`[PUCP Meta Ads SystemDash] Servidor activo en http://localhost:${PORT}`);
    // Si aún no existe caché de Meta o Canvas en SQLite para el año activo, sincronizar en segundo plano sin bloquear el arranque
    const y = Number(sourceManager.config.activeYear) || 2026;
    const hasMeta = Boolean(sourceManager.store.getApiCache(`meta_${y}`));
    const hasCanvas = Boolean(sourceManager.store.getApiCache(`canvas_${y}`));
    if (!hasMeta || !hasCanvas) {
      sourceManager.syncAll('initial_api_warmup').catch(err => {
        console.warn('[Background API warmup warning]:', err.message);
      });
    }
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[ERROR] El puerto ${PORT} ya esta en uso. Cierra la otra instancia o cambia PORT.`);
    } else {
      console.error('[ERROR] No se pudo iniciar el servidor:', err.message);
    }
    process.exit(1);
  });
}

bootstrap();
