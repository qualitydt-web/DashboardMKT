import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { fileURLToPath } from 'url';
import { SourceManager, detectCloudDesktopFolders } from './adapters/sourceManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT_DIR, 'config', 'sources.config.json');

const app = express();
const PORT = process.env.PORT || 3080;

app.use(cors());
app.use(express.json());

const sourceManager = new SourceManager(CONFIG_PATH);

// Configurar subida directa de archivos Excel para reemplazo o actualización instantánea
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const targetDir = sourceManager.resolveActiveDirectory();
    cb(null, targetDir);
  },
  filename: (_req, file, cb) => {
    // Preservar nombre original UTF-8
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
      syncHistory: sourceManager.syncHistory
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 2. Forzar recarga inmediata desde la fuente activa
app.post('/api/reload', async (_req, res) => {
  try {
    const dataset = await sourceManager.reloadDataset('manual_button');
    res.json({
      ok: true,
      dataset,
      syncHistory: sourceManager.syncHistory
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 3. Consultar y actualizar configuración de fuentes (Local / OneDrive Desktop / Google Drive Desktop / Cloud URL)
app.get('/api/sources', (_req, res) => {
  res.json({
    ok: true,
    config: sourceManager.config,
    detectedCloudPaths: detectCloudDesktopFolders(),
    syncHistory: sourceManager.syncHistory
  });
});

app.post('/api/sources', async (req, res) => {
  try {
    const nextConfig = req.body || {};
    // Validar ruta si se provee una carpeta personalizada
    if (nextConfig.activeMode === 'onedrive_desktop' && nextConfig.onedriveDesktop?.directoryPath) {
      if (!fs.existsSync(nextConfig.onedriveDesktop.directoryPath)) {
        return res.status(400).json({ ok: false, error: 'La carpeta de OneDrive Desktop indicada no existe en este equipo.' });
      }
    }
    if (nextConfig.activeMode === 'gdrive_desktop' && nextConfig.googleDriveDesktop?.directoryPath) {
      if (!fs.existsSync(nextConfig.googleDriveDesktop.directoryPath)) {
        return res.status(400).json({ ok: false, error: 'La carpeta de Google Drive Desktop indicada no existe en este equipo.' });
      }
    }
    const dataset = await sourceManager.saveConfig(nextConfig);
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

// 4. Subir/Actualizar archivo Excel desde el navegador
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

// 5. Canal Server-Sent Events (SSE) para actualización automática en tiempo real sin refrescar el navegador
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

// 6. Servir interfaz compilada de producción (cuando existe frontend/dist)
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
