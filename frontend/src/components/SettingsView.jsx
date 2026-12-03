import React, { useState, useEffect, useCallback } from 'react';
import {
  Settings,
  RefreshCw,
  Download,
  Database,
  KeyRound,
  FolderOpen,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  HardDrive,
  Save,
  Play
} from 'lucide-react';

function StatusPill({ found, origin, label }) {
  if (found) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.65rem] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
        <CheckCircle2 className="w-3 h-3" />
        <span>{origin === 'local_fallback' ? 'Respaldo local' : label || 'Conectado'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.65rem] font-semibold bg-amber-500/15 text-amber-300 border border-amber-400/30">
      <AlertTriangle className="w-3 h-3" />
      <span>No encontrado</span>
    </span>
  );
}

export default function SettingsView({ onDatasetUpdated }) {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [feedback, setFeedback] = useState(null);

  // Form states
  const [activeYear, setActiveYear] = useState(2026);
  const [paths, setPaths] = useState({
    historicoForDir: '',
    reporteVentasDir: '',
    tematicasPath: '',
    programacionDir: '',
    presupuestoExcelPath: '',
    consolidadoOutputDir: ''
  });
  const [pollingMinutes, setPollingMinutes] = useState({
    meta: 1440,
    canvas: 1440,
    excels: 1440,
    consolidadoExcel: 60
  });
  const [rules, setRules] = useState({
    includeZeroStudentSales: true,
    backupMaxFiles: 65,
    metaAutoEnabled: true,
    canvasAutoEnabled: true
  });

  // Secrets form (siempre vacíos salvo cuando el usuario ingresa un token nuevo)
  const [metaAccessToken, setMetaAccessToken] = useState('');
  const [metaAdAccountId, setMetaAdAccountId] = useState('');
  const [canvasToken, setCanvasToken] = useState('');
  const [canvasBaseUrl, setCanvasBaseUrl] = useState('');

  const applyPublicState = useCallback(json => {
    if (!json) return;
    setState(json);
    const cfg = json.config || {};
    setActiveYear(Number(cfg.activeYear) || 2026);
    setPaths(prev => ({ ...prev, ...(cfg.paths || {}) }));
    setPollingMinutes(prev => ({ ...prev, ...(cfg.pollingMinutes || {}) }));
    setRules(prev => ({ ...prev, ...(cfg.rules || {}) }));
    if (json.secretsStatus) {
      setMetaAdAccountId(json.secretsStatus.metaAdAccountId || 'act_107291436391980');
      setCanvasBaseUrl(json.secretsStatus.canvasBaseUrl || 'https://institutoparalacalidad.instructure.com');
    }
  }, []);

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/config');
      const json = await res.json();
      if (json.ok) applyPublicState(json);
    } catch (err) {
      setFeedback({ ok: false, text: `Error cargando configuración: ${err.message}` });
    } finally {
      setLoading(false);
    }
  }, [applyPublicState]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  const showToast = (ok, text) => {
    setFeedback({ ok, text });
    setTimeout(() => setFeedback(null), 6000);
  };

  const handleSaveConfig = async (overrideYear = null) => {
    setBusyAction('save_config');
    try {
      const nextYear = overrideYear !== null ? Number(overrideYear) : Number(activeYear);
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activeYear: nextYear,
          paths,
          pollingMinutes: {
            meta: Number(pollingMinutes.meta) || 1440,
            canvas: Number(pollingMinutes.canvas) || 1440,
            excels: Number(pollingMinutes.excels) || 1440,
            consolidadoExcel: Number(pollingMinutes.consolidadoExcel) || 60
          },
          rules: {
            ...rules,
            backupMaxFiles: Number(rules.backupMaxFiles) || 65
          }
        })
      });
      const json = await res.json();
      if (json.ok) {
        if (json.state) applyPublicState(json.state);
        if (json.dataset && onDatasetUpdated) onDatasetUpdated(json.dataset, json.state?.config);
        showToast(true, `Configuración guardada (${nextYear}) y timers actualizados.`);
      } else {
        showToast(false, json.error || 'Error al guardar configuración');
      }
    } catch (err) {
      showToast(false, err.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleSaveSecrets = async () => {
    setBusyAction('save_secrets');
    try {
      const payload = {
        metaAdAccountId: metaAdAccountId.trim(),
        canvasBaseUrl: canvasBaseUrl.trim()
      };
      if (metaAccessToken.trim()) payload.metaAccessToken = metaAccessToken.trim();
      if (canvasToken.trim()) payload.canvasToken = canvasToken.trim();

      const res = await fetch('/api/config/secrets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (json.ok) {
        setMetaAccessToken('');
        setCanvasToken('');
        if (json.state) applyPublicState(json.state);
        showToast(true, 'Tokens cifrados con AES-256-GCM en backend.');
      } else {
        showToast(false, json.error || 'No se pudieron guardar las credenciales');
      }
    } catch (err) {
      showToast(false, err.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleSyncAll = async () => {
    setBusyAction('sync_all');
    try {
      const res = await fetch('/api/sync/all', { method: 'POST' });
      const json = await res.json();
      if (json.ok) {
        if (json.state) applyPublicState(json.state);
        if (json.dataset && onDatasetUpdated) onDatasetUpdated(json.dataset, json.state?.config);
        showToast(true, 'Sincronización completa ejecutada (Excels + Meta + Canvas + SQLite + Consolidado).');
      } else {
        showToast(false, json.error || 'Error en sincronización completa');
      }
    } catch (err) {
      showToast(false, err.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleSyncSingle = async source => {
    setBusyAction(`sync_${source}`);
    try {
      const res = await fetch(`/api/sync/${source}`, { method: 'POST' });
      const json = await res.json();
      if (json.state) applyPublicState(json.state);
      if (json.dataset && onDatasetUpdated) onDatasetUpdated(json.dataset, json.state?.config);
      showToast(json.ok, json.ok ? `Fuente "${source}" sincronizada.` : (json.result?.error || `Aviso al sincronizar ${source}`));
    } catch (err) {
      showToast(false, err.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleCreateDbBackup = async () => {
    setBusyAction('db_backup');
    try {
      const res = await fetch('/api/db/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year: activeYear })
      });
      const json = await res.json();
      if (json.ok) {
        await fetchConfig();
        showToast(true, `Backup SQLite generado: ${json.backupInfo?.fileName}`);
      } else {
        showToast(false, json.error || 'Error creando backup SQLite');
      }
    } catch (err) {
      showToast(false, err.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleDownloadConsolidado = () => {
    window.open(`/api/export/consolidado?year=${activeYear}&saveDisk=1`, '_blank');
  };

  if (loading && !state) {
    return (
      <div className="h-full flex items-center justify-center gap-2 text-slate-200 text-sm">
        <RefreshCw className="w-5 h-5 animate-spin text-[#38BDF8]" />
        <span>Cargando módulo de configuración...</span>
      </div>
    );
  }

  const excelsStatus = state?.sourceStatus?.excels || {};
  const metaStatus = state?.sourceStatus?.metaApi || {};
  const canvasStatus = state?.sourceStatus?.canvasApi || {};
  const secretsStatus = state?.secretsStatus || {};

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-3">
      {/* Cabecera de Acción Global: Año Activo + Botones principales */}
      <div className="dashboard-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-200">Año visible en Dashboard:</span>
            <div className="inline-flex rounded-lg bg-[#0F1733] p-1 border border-white/10">
              {(state?.config?.availableYears || [2026, 2027]).map(yr => (
                <button
                  key={yr}
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => {
                    setActiveYear(yr);
                    handleSaveConfig(yr);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                    activeYear === yr ? 'btn-glow-primary text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>

          {feedback && (
            <span
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                feedback.ok
                  ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                  : 'bg-rose-950/70 text-rose-300 border-rose-500/40'
              }`}
            >
              {feedback.text}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncAll}
            disabled={Boolean(busyAction)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg btn-glow-primary text-xs font-bold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'sync_all' ? 'animate-spin' : ''}`} />
            <span>Actualizar Todo (APIs + Excels + SQLite)</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadConsolidado}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Descargar Consolidado_Automatico.xlsx</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        {/* Columna Izquierda: Rutas Cloud / Drive / OneDrive */}
        <div className="xl:col-span-7 dashboard-card p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
              <FolderOpen className="w-4 h-4 text-[#38BDF8]" />
              <span>Rutas de Fuentes Excel y Destino OneDrive ({activeYear})</span>
            </h3>
            <button
              type="button"
              onClick={() => handleSaveConfig()}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252D4A] hover:bg-[#2E3754] border border-sky-400/30 text-xs font-semibold text-white cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Guardar Rutas y Reglas</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 text-xs">
            {[
              { key: 'historicoForDir', label: 'Histórico FOR (Carpeta o Excel · hoja por año)', st: excelsStatus.historico },
              { key: 'reporteVentasDir', label: 'Reporte de Ventas Diario (Carpeta raíz -> subcarpeta año)', st: excelsStatus.reporteVentas },
              { key: 'tematicasPath', label: 'Productos con Temáticas (Archivo o carpeta año)', st: excelsStatus.tematicas },
              { key: 'programacionDir', label: 'Carpeta Programación (Becados / Retirados / Fechas)', st: excelsStatus.programacion2026 },
              { key: 'presupuestoExcelPath', label: 'Presupuesto Publicitario / Conversión Meta (Opcional)', st: excelsStatus.presupuestoExcel },
              {
                key: 'consolidadoOutputDir',
                label: `Destino Exportación Consolidado_Automatico + Backups FIFO (${rules.backupMaxFiles})`,
                st: state?.lastConsolidadoExport?.ok
                  ? { found: true, origin: state.lastConsolidadoExport.usedFallback ? 'local_fallback' : 'cloud', name: state.lastConsolidadoExport.filePath }
                  : null
              }
            ].map(item => (
              <div key={item.key} className="p-2.5 rounded-lg bg-[#0F1733]/80 border border-white/[0.07] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[0.7rem] font-semibold text-slate-200">{item.label}</label>
                  {item.st && <StatusPill found={item.st.found} origin={item.st.origin} />}
                </div>
                <input
                  type="text"
                  value={paths[item.key] || ''}
                  onChange={e => setPaths(p => ({ ...p, [item.key]: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded bg-[#090E1E] border border-[#364792]/70 text-[0.7rem] font-mono-num text-sky-100 focus:outline-none focus:border-[#38BDF8]"
                />
                {item.st?.name && (
                  <p className="text-[0.62rem] text-slate-400 truncate">Resuelto: {item.st.name}</p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Columna Derecha: Tokens Cifrados + Polling + Reglas */}
        <div className="xl:col-span-5 space-y-3">
          {/* Credenciales AES-256-GCM */}
          <div className="dashboard-card p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-amber-400" />
                <span>Tokens y APIs (Cifrado AES-256-GCM)</span>
              </h3>
              <span className="inline-flex items-center gap-1 text-[0.62rem] text-emerald-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                Almacenado cifrado en servidor
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="p-2 rounded-lg bg-[#0F1733]/80 border border-white/[0.07] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[0.7rem] font-semibold text-white">Meta Ads Graph API v21.0</span>
                  <div className="flex items-center gap-1.5">
                    <span className={`text-[0.62rem] font-mono-num ${metaStatus.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {secretsStatus.metaConfigured ? secretsStatus.metaTokenMask : 'Sin token'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSyncSingle('meta')}
                      disabled={Boolean(busyAction)}
                      className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-[0.62rem] font-semibold cursor-pointer inline-flex items-center gap-1"
                    >
                      <Play className="w-2.5 h-2.5" /> Probar
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={metaAdAccountId}
                  onChange={e => setMetaAdAccountId(e.target.value)}
                  placeholder="act_107291436391980"
                  className="w-full px-2.5 py-1 rounded bg-[#090E1E] border border-[#364792]/70 text-[0.7rem] font-mono-num text-white"
                />
                <input
                  type="password"
                  value={metaAccessToken}
                  onChange={e => setMetaAccessToken(e.target.value)}
                  placeholder="Pegar nuevo Token Meta solo si desea reemplazar el actual..."
                  className="w-full px-2.5 py-1 rounded bg-[#090E1E] border border-[#364792]/70 text-[0.7rem] text-white placeholder-slate-500"
                />
                {metaStatus.message && <p className="text-[0.62rem] text-slate-400">{metaStatus.message}</p>}
              </div>

              <div className="p-2 rounded-lg bg-[#0F1733]/80 border border-white/[0.07] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[0.7rem] font-semibold text-white">Canvas LMS API (Matrículas)</span>
                  <div className="flex items-center gap-1.5">
                    <span className={`text-[0.62rem] font-mono-num ${canvasStatus.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {secretsStatus.canvasConfigured ? secretsStatus.canvasTokenMask : 'Sin token'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSyncSingle('canvas')}
                      disabled={Boolean(busyAction)}
                      className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-[0.62rem] font-semibold cursor-pointer inline-flex items-center gap-1"
                    >
                      <Play className="w-2.5 h-2.5" /> Probar
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={canvasBaseUrl}
                  onChange={e => setCanvasBaseUrl(e.target.value)}
                  placeholder="https://institutoparalacalidad.instructure.com"
                  className="w-full px-2.5 py-1 rounded bg-[#090E1E] border border-[#364792]/70 text-[0.7rem] font-mono-num text-white"
                />
                <input
                  type="password"
                  value={canvasToken}
                  onChange={e => setCanvasToken(e.target.value)}
                  placeholder="Pegar Token Canvas LMS..."
                  className="w-full px-2.5 py-1 rounded bg-[#090E1E] border border-[#364792]/70 text-[0.7rem] text-white placeholder-slate-500"
                />
                {canvasStatus.message && <p className="text-[0.62rem] text-slate-400">{canvasStatus.message}</p>}
              </div>

              <button
                type="button"
                onClick={handleSaveSecrets}
                disabled={Boolean(busyAction)}
                className="w-full py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold cursor-pointer"
              >
                Guardar y Cifrar Credenciales
              </button>
            </div>
          </div>

          {/* Frecuencia de Polling y Reglas ETL */}
          <div className="dashboard-card p-3.5 space-y-2.5">
            <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#38BDF8]" />
              <span>Polling Automático (minutos) y Reglas ETL</span>
            </h3>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { key: 'excels', label: 'Excels (1440 = 1 día)' },
                { key: 'meta', label: 'Meta API (min)' },
                { key: 'canvas', label: 'Canvas API (min)' },
                { key: 'consolidadoExcel', label: 'Consolidado Excel (min)' }
              ].map(f => (
                <div key={f.key} className="space-y-0.5">
                  <label className="text-[0.65rem] text-slate-300">{f.label}</label>
                  <input
                    type="number"
                    min="1"
                    value={pollingMinutes[f.key] ?? 60}
                    onChange={e => setPollingMinutes(p => ({ ...p, [f.key]: Number(e.target.value) }))}
                    className="w-full px-2.5 py-1 rounded bg-[#090E1E] border border-[#364792]/70 text-xs font-mono-num text-white"
                  />
                </div>
              ))}
            </div>

            <div className="pt-1 space-y-1.5 text-[0.7rem]">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-slate-200">Incluir montos de venta con ALUMNOS = 0</span>
                <input
                  type="checkbox"
                  checked={Boolean(rules.includeZeroStudentSales)}
                  onChange={e => setRules(r => ({ ...r, includeZeroStudentSales: e.target.checked }))}
                  className="accent-sky-400"
                />
              </label>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-200">Límite backups Excel (FIFO):</span>
                <input
                  type="number"
                  min="5"
                  max="200"
                  value={rules.backupMaxFiles ?? 65}
                  onChange={e => setRules(r => ({ ...r, backupMaxFiles: Number(e.target.value) }))}
                  className="w-20 px-2 py-0.5 rounded bg-[#090E1E] border border-[#364792]/70 text-xs font-mono-num text-white text-right"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Fila Inferior: Base Interna SQLite + Backups Anuales + Bitácora */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 pb-2">
        <div className="xl:col-span-5 dashboard-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
              <Database className="w-4 h-4 text-emerald-400" />
              <span>Respaldo Interno SQLite y Archivo Anual</span>
            </h3>
            <button
              type="button"
              onClick={handleCreateDbBackup}
              disabled={Boolean(busyAction)}
              className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-emerald-200 text-[0.68rem] font-semibold cursor-pointer inline-flex items-center gap-1"
            >
              <HardDrive className="w-3 h-3" />
              <span>Crear Backup {activeYear}</span>
            </button>
          </div>
          <p className="text-[0.66rem] text-slate-300 leading-relaxed">
            Cada polling persiste los datos de <span className="font-bold text-white">{activeYear}</span> en SQLite. Si Google Drive o OneDrive pierden conexión temporalmente, el tablero sigue operando desde este respaldo local y conserva cierres anuales históricos.
          </p>
          <div className="space-y-1 max-h-28 overflow-y-auto">
            {(state?.dbBackups || []).map(b => (
              <div key={b.fileName} className="flex items-center justify-between px-2.5 py-1 rounded bg-[#0F1733]/80 text-[0.68rem] font-mono-num">
                <span className="text-sky-200">{b.fileName}</span>
                <span className="text-slate-400">{b.sizeKb} KB</span>
              </div>
            ))}
            {(!state?.dbBackups || state.dbBackups.length === 0) && (
              <p className="text-[0.66rem] text-slate-400">Sin archivos de backup anual aún.</p>
            )}
          </div>
        </div>

        <div className="xl:col-span-7 dashboard-card p-3.5 space-y-2">
          <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
            <Settings className="w-4 h-4 text-[#38BDF8]" />
            <span>Bitácora Reciente de Sincronizaciones</span>
          </h3>
          <div className="max-h-36 overflow-y-auto space-y-1">
            {(state?.syncLogs || []).slice(0, 15).map(log => (
              <div key={log.id} className="flex items-center justify-between gap-2 px-2.5 py-1 rounded bg-[#0F1733]/80 text-[0.67rem]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${log.ok ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                  <span className="font-mono-num text-sky-300 shrink-0">{log.sourceName}</span>
                  <span className="text-slate-200 truncate" title={log.message}>{log.message}</span>
                </div>
                <span className="text-slate-400 font-mono-num shrink-0">
                  {new Date(log.timestamp).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
