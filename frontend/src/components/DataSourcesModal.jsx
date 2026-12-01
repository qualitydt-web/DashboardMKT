import React, { useState, useEffect } from 'react';
import {
  X,
  FolderOpen,
  Cloud,
  UploadCloud,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  Info,
  HardDrive,
  ExternalLink
} from 'lucide-react';

export default function DataSourcesModal({
  isOpen,
  onClose,
  config,
  sourceMeta,
  auditFindings,
  syncHistory,
  onSaveConfig,
  onUploadExcel
}) {
  const [activeTab, setActiveTab] = useState('connectors');
  const [mode, setMode] = useState(config?.activeMode || 'local_folder');
  const [localDir, setLocalDir] = useState(config?.localFolder?.directoryPath || '');
  const [onedriveDir, setOnedriveDir] = useState(config?.onedriveDesktop?.directoryPath || '');
  const [gdriveDir, setGdriveDir] = useState(config?.googleDriveDesktop?.directoryPath || '');
  const [gsheetUrl, setGsheetUrl] = useState(config?.googleDriveDesktop?.googleSheetUrl || '');
  const [sharepointUrl, setSharepointUrl] = useState(config?.onedriveDesktop?.sharepointWebUrl || '');
  const [watchRealTime, setWatchRealTime] = useState(config?.watchRealTime !== false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = e => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const detectedOnedrive = sourceMeta?.detectedCloudPaths?.onedrive || [];
  const detectedGdrive = sourceMeta?.detectedCloudPaths?.googleDrive || [];

  const handleSave = async e => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        ...config,
        activeMode: mode,
        watchRealTime,
        localFolder: {
          ...config?.localFolder,
          directoryPath: localDir
        },
        onedriveDesktop: {
          ...config?.onedriveDesktop,
          enabled: mode === 'onedrive_desktop',
          directoryPath: onedriveDir,
          sharepointWebUrl: sharepointUrl
        },
        googleDriveDesktop: {
          ...config?.googleDriveDesktop,
          enabled: mode === 'gdrive_desktop',
          directoryPath: gdriveDir,
          googleSheetUrl: gsheetUrl
        }
      };
      await onSaveConfig(payload);
      setFeedback({ ok: true, text: 'Conector actualizado y datos sincronizados en tiempo real.' });
    } catch (err) {
      setFeedback({ ok: false, text: err.message || 'No se pudo guardar la configuración.' });
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      await onUploadExcel(file);
      setFeedback({ ok: true, text: `Archivo "${file.name}" cargado y procesado al instante.` });
    } catch (err) {
      setFeedback({ ok: false, text: err.message || 'Error al cargar el archivo Excel.' });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-[#d4dce9] shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Cabecera */}
        <div className="px-5 py-4 bg-[#0c2d5c] text-white flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">
              Centro de Datos en Tiempo Real y Auditoría · Calidad PUCP
            </h2>
            <p className="text-xs text-sky-200 mt-0.5">
              Arquitectura desacoplada lista para Carpeta Local, OneDrive Desktop, Google Drive Desktop y Nube
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pestañas internas */}
        <div className="px-5 pt-3 border-b border-slate-200 flex items-center gap-4 bg-slate-50 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('connectors')}
            className={`pb-2.5 border-b-2 transition cursor-pointer ${
              activeTab === 'connectors'
                ? 'border-[#0c2d5c] text-[#0c2d5c]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            1. Conectores de Datos (Local / OneDrive / Google Drive)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`pb-2.5 border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'audit'
                ? 'border-[#0c2d5c] text-[#0c2d5c]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <span>2. Auditoría de Calidad de Datos</span>
            <span className="px-1.5 py-0.2 rounded-full bg-[#0c2d5c] text-white text-[10px] font-mono-num">
              {auditFindings?.length || 0}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`pb-2.5 border-b-2 transition cursor-pointer ${
              activeTab === 'history'
                ? 'border-[#0c2d5c] text-[#0c2d5c]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            3. Bitácora Tiempo Real
          </button>
        </div>

        {/* Cuerpo scrolleable */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {feedback && (
            <div
              className={`p-3 rounded-lg border flex items-center gap-2 ${
                feedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-[#9b1325]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}

          {activeTab === 'connectors' && (
            <form onSubmit={handleSave} className="space-y-4">
              {/* Selector de Modo Activo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  {
                    id: 'local_folder',
                    title: 'Carpeta Local Activa',
                    desc: 'Observa automáticamente los Excel locales en disco',
                    icon: HardDrive
                  },
                  {
                    id: 'onedrive_desktop',
                    title: 'OneDrive Desktop / SharePoint Sync',
                    desc: 'Sincronización instantánea con carpeta corporativa PUCP',
                    icon: FolderOpen
                  },
                  {
                    id: 'gdrive_desktop',
                    title: 'Google Drive Desktop',
                    desc: 'Lectura en vivo desde unidad sincronizada (ej. G:\\Mi unidad)',
                    icon: FolderOpen
                  },
                  {
                    id: 'cloud_url',
                    title: 'Enlace Cloud Directo (Google Sheets / SharePoint)',
                    desc: 'Consulta periódica a hojas publicadas o compartidas',
                    icon: Cloud
                  }
                ].map(opt => {
                  const Icon = opt.icon;
                  const selected = mode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMode(opt.id)}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-start gap-3 ${
                        selected
                          ? 'border-[#0c2d5c] bg-[#f0f9ff]/70 ring-1 ring-[#0c2d5c]'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className={`w-5 h-5 mt-0.5 ${selected ? 'text-[#0c2d5c]' : 'text-slate-400'}`} />
                      <div>
                        <div className="font-semibold text-[#1e293b]">{opt.title}</div>
                        <div className="text-[11px] text-[#5a6b80] mt-0.5">{opt.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Configuración según el modo seleccionado */}
              {mode === 'local_folder' && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block font-semibold text-[#0c2d5c]">
                    Ruta de carpeta local observada en tiempo real:
                  </label>
                  <input
                    type="text"
                    value={localDir}
                    onChange={e => setLocalDir(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono-num text-xs"
                  />
                  <p className="text-[11px] text-[#5a6b80]">
                    Al guardar cualquier cambio en Excel dentro de esta carpeta, el dashboard recalcula indicadores en menos de 1 segundo sin recargar la página.
                  </p>
                </div>
              )}

              {mode === 'onedrive_desktop' && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block font-semibold text-[#0c2d5c]">
                    Ruta local sincronizada por OneDrive Desktop (PortalFOR / Calidad PUCP):
                  </label>
                  <input
                    type="text"
                    value={onedriveDir}
                    onChange={e => setOnedriveDir(e.target.value)}
                    placeholder="Ej: C:\Users\usuario\OneDrive - PUCP\Dashboard Meta"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono-num text-xs"
                  />
                  {detectedOnedrive.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-slate-500">Carpetas OneDrive detectadas en este PC:</span>
                      {detectedOnedrive.map(p => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setOnedriveDir(p)}
                          className="px-2 py-0.5 rounded bg-sky-100 text-[#0369a1] font-mono-num text-[10px] cursor-pointer"
                        >
                          Usar {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {mode === 'gdrive_desktop' && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block font-semibold text-[#0c2d5c]">
                    Ruta local sincronizada por Google Drive for Desktop:
                  </label>
                  <input
                    type="text"
                    value={gdriveDir}
                    onChange={e => setGdriveDir(e.target.value)}
                    placeholder="Ej: G:\Mi unidad\Reportes Meta Ads PUCP"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono-num text-xs"
                  />
                  {detectedGdrive.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-slate-500">Unidades Google Drive detectadas:</span>
                      {detectedGdrive.map(p => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setGdriveDir(p)}
                          className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono-num text-[10px] cursor-pointer"
                        >
                          Usar {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {mode === 'cloud_url' && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div>
                    <label className="block font-semibold text-[#0c2d5c] mb-1">
                      URL de Google Sheets (Solo Matriculados / Leads Activos):
                    </label>
                    <input
                      type="text"
                      value={gsheetUrl}
                      onChange={e => setGsheetUrl(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-mono-num text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#0c2d5c] mb-1">
                      URL de SharePoint Calidad PUCP (Historial Ventas / Matriculados):
                    </label>
                    <input
                      type="text"
                      value={sharepointUrl}
                      onChange={e => setSharepointUrl(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-mono-num text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-[#0369a1]">
                    {sharepointUrl && (
                      <a href={sharepointUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                        Abrir SharePoint PUCP <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {gsheetUrl && (
                      <a href={gsheetUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                        Abrir Google Sheets <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* Toggle de observador en tiempo real + Carga rápida manual */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={watchRealTime}
                    onChange={e => setWatchRealTime(e.target.checked)}
                    className="rounded border-slate-300 text-[#0c2d5c]"
                  />
                  <span className="font-medium text-[#1e293b]">
                    Escucha automática en tiempo real al guardar cambios en Excel
                  </span>
                </label>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-[#0284c7] bg-[#f0f9ff] text-[#0369a1] font-semibold cursor-pointer hover:bg-sky-100 transition">
                  <UploadCloud className="w-4 h-4" />
                  <span>{uploading ? 'Subiendo...' : 'Subir / Actualizar Excel (.xlsx)'}</span>
                  <input type="file" accept=".xlsx" onChange={handleFileChange} className="hidden" />
                </label>
              </div>

              {/* Archivos actualmente detectados */}
              <div className="border-t border-slate-200 pt-3">
                <div className="font-semibold text-[#0c2d5c] mb-1.5">
                  Archivos Excel conectados actualmente ({sourceMeta?.filesLoaded?.length || 0}):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(sourceMeta?.filesLoaded || []).map(f => (
                    <div key={f.name} className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="font-semibold text-[#1e293b] truncate" title={f.name}>
                        {f.name}
                      </div>
                      <div className="text-[10px] font-mono-num text-slate-500 mt-0.5">
                        {f.sizeKb} KB · {new Date(f.mtime).toLocaleDateString('es-PE')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0c2d5c] hover:bg-[#163d73] text-white font-semibold cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${saving ? 'animate-spin' : ''}`} />
                  Guardar y Sincronizar
                </button>
              </div>
            </form>
          )}

          {activeTab === 'audit' && (
            <div className="space-y-2.5">
              <p className="text-[#5a6b80]">
                El motor analítico aplica reglas de limpieza e integridad financiera automáticamente cada vez que lee los archivos Excel:
              </p>
              {(auditFindings || []).map((f, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                    f.severity === 'warning'
                      ? 'bg-amber-50/70 border-amber-200'
                      : f.severity === 'success'
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : 'bg-sky-50/70 border-sky-200'
                  }`}
                >
                  {f.severity === 'warning' ? (
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="w-4 h-4 text-[#0284c7] shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold text-[#1e293b]">{f.title}</div>
                    <p className="text-[#5a6b80] mt-0.5 leading-relaxed">{f.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-2">
              {(syncHistory || []).map((ev, i) => (
                <div key={i} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-[#0c2d5c] uppercase text-[10px] mr-2">
                      [{ev.trigger}]
                    </span>
                    <span className="text-slate-700">
                      {ev.changedFile ? `Archivo modificado: ${ev.changedFile}` : `Modo: ${ev.mode}`}
                    </span>
                  </div>
                  <div className="font-mono-num text-[11px] text-slate-500">
                    {ev.processingMs} ms · {new Date(ev.timestamp).toLocaleTimeString('es-PE')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
