import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  LayoutDashboard,
  Gauge,
  Megaphone,
  TrendingUp,
  Wallet,
  GraduationCap,
  Database,
  RefreshCw,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  ShieldCheck,
  Radio,
  SlidersHorizontal,
  Share2,
  Settings,
  Clock
} from 'lucide-react';
import FilterPanel from './components/FilterPanel.jsx';
import ExecutiveSummaryView from './components/ExecutiveSummaryView.jsx';
import SemaforoView from './components/SemaforoView.jsx';
import ProductDetailView from './components/ProductDetailView.jsx';
import AcquisitionView from './components/AcquisitionView.jsx';
import CampaignProductDetailView from './components/CampaignProductDetailView.jsx';
import ProfitabilityView from './components/ProfitabilityView.jsx';
import InvestmentControlView from './components/InvestmentControlView.jsx';
import ProgramPerformanceView from './components/ProgramPerformanceView.jsx';
import MetaAdsView from './components/MetaAdsView.jsx';
import SettingsView from './components/SettingsView.jsx';
import DataSourcesModal from './components/DataSourcesModal.jsx';
import { classifyTematicaFallback } from './utils/formatters.js';
import { hasComparableReturn } from './utils/dashboardMetrics.js';

function enrichDatasetIfNeeded(raw) {
  if (!raw) return raw;
  const cohortByCode = new Map((raw.cohorts || []).map(c => [c.codificacion, c]));
  const monthlySnapshots = (raw.monthlySnapshots || []).map(ms => {
    if (ms.tematica && ms.tematicaColor && ms.anio) return ms;
    const cohort = cohortByCode.get(ms.codigoBase);
    const sig = cohort?.siglas || String(ms.codigoBase || '').replace(/\d.*$/, '');
    const theme = cohort?.tematica
      ? { tematica: cohort.tematica, color: cohort.tematicaColor }
      : classifyTematicaFallback(sig, ms.programa, ms.tipo);
    const cycMatch = String(ms.codigoBase || '').match(/(\d{2})\d{2}[A-Z]\d+$/);
    const detectedYear = cycMatch ? 2000 + Number.parseInt(cycMatch[1], 10) : 2026;
    return {
      ...ms,
      anio: ms.anio || cohort?.anio || detectedYear,
      siglas: ms.siglas || sig,
      tematica: ms.tematica || theme.tematica,
      tematicaColor: ms.tematicaColor || theme.color
    };
  });

  const fc = raw.filterCatalogs || {};
  return {
    ...raw,
    monthlySnapshots,
    filterCatalogs: {
      ...fc,
      aniosMensuales: fc.aniosMensuales?.length
        ? fc.aniosMensuales
        : Array.from(new Set(monthlySnapshots.map(m => m.anio).filter(Boolean))).sort((a, b) => a - b),
      codigosMensuales: fc.codigosMensuales?.length
        ? fc.codigosMensuales
        : Array.from(new Set(monthlySnapshots.map(m => m.codigoBase).filter(Boolean))).sort(),
      tiposMensuales: fc.tiposMensuales?.length
        ? fc.tiposMensuales
        : Array.from(new Set(monthlySnapshots.map(m => m.tipo).filter(Boolean))).sort()
    }
  };
}

const NAV_MODULES = [
  {
    id: 'executive',
    label: 'General',
    title: 'Marketing y Ventas · Resumen Ejecutivo',
    subtitle: 'Cartera de ediciones 2026 · Pauta vinculada',
    icon: LayoutDashboard
  },
  {
    id: 'semaforo',
    label: 'Semáforo',
    title: 'Semáforo de Matrículas por Producto',
    subtitle: 'Seguimiento dinámico mensual y acumulado con alertas por umbral',
    icon: Gauge
  },
  {
    id: 'acquisition',
    label: 'Campañas',
    title: 'Captación en Meta Ads',
    subtitle: 'Volumen de resultados, costo por lead y eficiencia por canal',
    icon: Megaphone
  },
  {
    id: 'profitability',
    label: 'Rentabilidad (ROI/ROAS)',
    title: 'Rentabilidad de Campañas',
    subtitle: 'Ingreso por edición, ticket medio y retorno publicitario referencial',
    icon: TrendingUp
  },
  {
    id: 'investment',
    label: 'Control de Inversión',
    title: 'Control de Inversión Publicitaria',
    subtitle: 'Presupuesto asignado, ejecutado, saldo y alertas en rojo',
    icon: Wallet
  },
  {
    id: 'performance',
    label: 'Productos e Histórico',
    title: 'Desempeño de Programas (2023–2026)',
    subtitle: 'Resultados por ciclo lectivo, año, sesión y temática',
    icon: GraduationCap
  },
  {
    id: 'meta',
    label: 'Meta',
    title: 'Meta Ads · Analítica de Pauta en Vivo',
    subtitle: 'Rendimiento mensual, ubicaciones, demografía, creativos y auditoría API',
    icon: Share2
  },
  {
    id: 'settings',
    label: 'Configuración',
    title: 'Configuración y Automatización ETL',
    subtitle: 'Año activo, rutas OneDrive/Drive, tokens cifrados, polling y backups SQLite/Excel',
    icon: Settings
  }
];

const INITIAL_FILTERS = {
  search: '',
  tematica: 'ALL',
  ciclo: 'ALL',
  tipo: 'ALL',
  canal: 'ALL',
  anio: 'ALL',
  mes: 'ALL',
  codigo: 'ALL',
  roiScope: 'all',
  budgetScope: 'all',
  asesor: 'ALL',
  coordinadora: 'ALL'
};

export default function App() {
  const [activeModule, setActiveModule] = useState('executive');
  const [semaforoMes, setSemaforoMes] = useState('ACUMULADO');
  const [semaforoTematica, setSemaforoTematica] = useState('ALL');
  const [selectedProductCode, setSelectedProductCode] = useState(null);
  const [productDetailOrigin, setProductDetailOrigin] = useState('semaforo');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [filterPanelCollapsed, setFilterPanelCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sourcesModalOpen, setSourcesModalOpen] = useState(false);

  const [dataset, setDataset] = useState(null);
  const [config, setConfig] = useState(null);
  const [syncHistory, setSyncHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [lastLiveToast, setLastLiveToast] = useState(null);

  const [filters, setFilters] = useState(INITIAL_FILTERS);

  const fetchDashboard = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch('/api/dashboard');
      const json = await res.json();
      if (json.ok) {
        setDataset(enrichDatasetIfNeeded(json.dataset));
        setConfig(json.config);
        setSyncHistory(json.syncHistory || []);
      }
    } catch (err) {
      console.error('Error cargando dashboard:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();

    const es = new EventSource('/api/events');
    es.onopen = () => setLiveConnected(true);
    es.onerror = () => setLiveConnected(false);
    es.onmessage = event => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'connected') {
          setLiveConnected(true);
        } else if (msg.type === 'dataset_updated') {
          fetchDashboard(true);
          if (msg.syncEvent?.changedFile) {
            setLastLiveToast(`Actualizado en vivo desde ${msg.syncEvent.changedFile}`);
            setTimeout(() => setLastLiveToast(null), 5000);
          }
        }
      } catch {
        // ignorar keepalive
      }
    };

    return () => es.close();
  }, [fetchDashboard]);

  const handleManualReload = async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/sync/all', { method: 'POST' });
      const json = await res.json();
      if (json.ok) {
        if (json.dataset) setDataset(enrichDatasetIfNeeded(json.dataset));
        if (json.state?.config) setConfig(json.state.config);
        if (json.state?.syncHistory) setSyncHistory(json.state.syncHistory);
        setLastLiveToast('Sincronización completa actualizada');
        setTimeout(() => setLastLiveToast(null), 4000);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveConfig = async nextCfg => {
    const res = await fetch('/api/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextCfg)
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Error guardando configuración');
    setConfig(json.config);
    setDataset(enrichDatasetIfNeeded(json.dataset));
    setSyncHistory(json.syncHistory || []);
  };

  const handleUploadExcel = async file => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/upload-excel', {
      method: 'POST',
      body: fd
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Error subiendo Excel');
    setDataset(enrichDatasetIfNeeded(json.dataset));
    setSyncHistory(json.syncHistory || []);
  };

  // Filtrado contextual: aplica únicamente los filtros que pertenecen al módulo activo
  const {
    filteredCohorts,
    filteredCampaigns,
    filteredMonthly,
    monthlyEvolutionSnapshots,
    filteredHistory,
    scopeCounts
  } = useMemo(() => {
    if (!dataset) {
      return {
        filteredCohorts: [],
        filteredCampaigns: [],
        filteredMonthly: [],
        monthlyEvolutionSnapshots: [],
        filteredHistory: [],
        scopeCounts: {}
      };
    }

    const q = filters.search.trim().toLowerCase();

    const finalCohorts = dataset.cohorts.filter(c => {
      if (filters.tematica !== 'ALL' && c.tematica !== filters.tematica) return false;
      if (filters.ciclo !== 'ALL' && String(c.ciclo) !== String(filters.ciclo)) return false;

      if (['executive', 'profitability', 'investment', 'performance'].includes(activeModule)) {
        if (filters.tipo !== 'ALL' && c.tipo !== filters.tipo) return false;
      }
      if (activeModule === 'profitability') {
        if (filters.roiScope === 'comparable' && !hasComparableReturn(c)) return false;
        if (filters.roiScope === 'roi_green' && (!hasComparableReturn(c) || c.roas < 10)) return false;
        if (filters.roiScope === 'roi_red' && (!hasComparableReturn(c) || c.roas >= 10)) return false;
      }
      if (activeModule === 'investment') {
        if (filters.budgetScope === 'over_budget' && c.estadoPresupuesto !== 'Sobregiro') return false;
        if (filters.budgetScope === 'without_budget' && c.estadoPresupuesto !== 'Sin Techo Asignado') return false;
        if (filters.budgetScope === 'high_exec' && c.estadoPresupuesto !== 'Ejecución Alta') return false;
        if (filters.budgetScope === 'in_range' && c.estadoPresupuesto !== 'En Rango') return false;
      }
      if (q) {
        const match =
          c.programa.toLowerCase().includes(q) ||
          c.siglas.toLowerCase().includes(q) ||
          c.codificacion.toLowerCase().includes(q) ||
          c.tematica.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });

    const allowedCodes = new Set(finalCohorts.map(c => c.codificacion));
    const hasCohortFilter =
      filters.tematica !== 'ALL' ||
      filters.ciclo !== 'ALL' ||
      (['executive', 'profitability', 'investment', 'performance'].includes(activeModule) && filters.tipo !== 'ALL');

    const finalCampaigns = dataset.campaigns.filter(camp => {
      if (filters.tematica !== 'ALL' && camp.tematica !== filters.tematica) return false;
      if (activeModule === 'acquisition' && filters.canal !== 'ALL' && camp.canalMeta !== filters.canal) return false;
      if (q) {
        const hit =
          camp.nombreCampana.toLowerCase().includes(q) ||
          camp.programaNombre.toLowerCase().includes(q) ||
          camp.codigoBase.toLowerCase().includes(q) ||
          (camp.tematica || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (hasCohortFilter) {
        return allowedCodes.has(camp.codigoBase);
      }
      return true;
    });

    const baseMonthlyFiltered = dataset.monthlySnapshots.filter(ms => {
      if (activeModule === 'executive') return allowedCodes.has(ms.codigoBase);
      if (activeModule === 'monthly_enrollments') {
        if (filters.anio !== 'ALL' && String(ms.anio || 2026) !== String(filters.anio)) return false;
        if (filters.codigo !== 'ALL' && ms.codigoBase !== filters.codigo) return false;
        if (filters.tematica !== 'ALL' && ms.tematica !== filters.tematica) return false;
        if (filters.tipo !== 'ALL' && ms.tipo !== filters.tipo) return false;
        if (q) {
          const hit =
            ms.nombreCampana.toLowerCase().includes(q) ||
            ms.programa.toLowerCase().includes(q) ||
            ms.codigoBase.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      }
      if (q) {
        if (!ms.nombreCampana.toLowerCase().includes(q) && !ms.programa.toLowerCase().includes(q) && !ms.codigoBase.toLowerCase().includes(q)) {
          return false;
        }
      }
      if (hasCohortFilter) {
        return allowedCodes.has(ms.codigoBase);
      }
      return true;
    });

    const finalMonthly =
      activeModule === 'monthly_enrollments' && filters.mes !== 'ALL'
        ? baseMonthlyFiltered.filter(ms => ms.mesKey === filters.mes)
        : baseMonthlyFiltered;

    const baseHist = dataset.historicalRecords;
    const finalHistory = baseHist.filter(r => {
      if (activeModule === 'performance' && filters.anio !== 'ALL' && String(r.anio) !== String(filters.anio)) return false;
      if (filters.tematica !== 'ALL' && r.tematica !== filters.tematica) return false;
      if (filters.ciclo !== 'ALL' && String(r.ciclo) !== String(filters.ciclo)) return false;
      if (filters.tipo !== 'ALL' && r.tipo !== filters.tipo) return false;
      if (activeModule === 'performance') {
        if (filters.asesor !== 'ALL' && r.asesor !== filters.asesor) return false;
        if (filters.coordinadora !== 'ALL' && r.coordinadora !== filters.coordinadora) return false;
      }
      if (q) {
        const hit =
          String(r.programa || '').toLowerCase().includes(q) ||
          String(r.siglas || '').toLowerCase().includes(q) ||
          String(r.codificacion || '').toLowerCase().includes(q) ||
          String(r.tematica || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const uniqueMonthlyCodes = new Set(finalMonthly.map(m => m.codigoBase)).size;
    const totalMonthlyCodes = new Set(dataset.monthlySnapshots.map(m => m.codigoBase)).size;

    const counts =
      activeModule === 'monthly_enrollments'
        ? { filtered: uniqueMonthlyCodes, total: totalMonthlyCodes }
        : activeModule === 'acquisition'
        ? { filtered: finalCampaigns.length, total: dataset.campaigns.length }
        : activeModule === 'performance'
        ? { filtered: finalHistory.length, total: baseHist.length }
        : { filtered: finalCohorts.length, total: dataset.cohorts.length };

    return {
      filteredCohorts: finalCohorts,
      filteredCampaigns: finalCampaigns,
      filteredMonthly: finalMonthly,
      monthlyEvolutionSnapshots: baseMonthlyFiltered,
      filteredHistory: finalHistory,
      scopeCounts: counts
    };
  }, [dataset, filters, activeModule]);

  const isSemaforoFlow = activeModule === 'semaforo' || activeModule === 'product_detail';
  const hideSideFilters =
    isSemaforoFlow ||
    activeModule === 'profitability' ||
    activeModule === 'investment' ||
    activeModule === 'acquisition' ||
    activeModule === 'campaign_detail' ||
    activeModule === 'meta' ||
    activeModule === 'settings';
  const currentModuleObj =
    activeModule === 'product_detail'
      ? {
          id: 'product_detail',
          label: 'Detalle de Producto',
          title: `Detalle de Producto · ${selectedProductCode || ''}`,
          subtitle: 'Evolución mensual de inversión, CPL, matrícula y presupuesto anual'
        }
      : activeModule === 'campaign_detail'
      ? {
          id: 'campaign_detail',
          label: 'Detalle de Campañas',
          title: `Detalle de Campañas · ${selectedProductCode || ''}`,
          subtitle: 'Embudo de captación, CPL mensual y origen Formulario / WhatsApp'
        }
      : NAV_MODULES.find(m => m.id === activeModule) || NAV_MODULES[0];

  const handleOpenProductDetail = useCallback((code, mesKey, originModule = 'semaforo') => {
    setSelectedProductCode(code);
    if (mesKey) setSemaforoMes(mesKey);
    setProductDetailOrigin(originModule);
    setActiveModule('product_detail');
  }, []);

  const handleOpenCampaignProductDetail = useCallback(code => {
    setSelectedProductCode(code);
    setActiveModule('campaign_detail');
  }, []);

  const activeYear = Number(config?.activeYear || dataset?.activeYear) || 2026;
  const lastUpdateFormatted = useMemo(() => {
    if (!dataset?.generatedAt) return 'Sincronizando...';
    const dt = new Date(dataset.generatedAt);
    if (Number.isNaN(dt.getTime())) return '—';
    const pad = n => String(n).padStart(2, '0');
    return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  }, [dataset?.generatedAt]);

  const modeLabel =
    dataset?.sourceMeta?.usingSqliteFallback
      ? 'Respaldo SQLite'
      : config?.activeMode === 'cloud_hybrid'
      ? `Cloud + APIs (${activeYear})`
      : config?.activeMode === 'onedrive_desktop'
      ? 'OneDrive Desktop'
      : config?.activeMode === 'gdrive_desktop'
      ? 'Google Drive Desktop'
      : config?.activeMode === 'cloud_url'
      ? 'Cloud URL Sync'
      : 'Excel V3 Local';

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex bg-[#1D233A] text-[#F1F5F9]">
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/70 lg:hidden"
        />
      )}

      {/* Barra lateral glassmorphism */}
      <aside
        className={`fixed lg:relative inset-y-0 left-0 z-40 bg-[#0D142B] border-r border-white/[0.07] text-[#F1F5F9] flex flex-col justify-between transition-all duration-200 shrink-0 overflow-hidden ${
          sidebarCollapsed ? 'lg:w-[4.5rem]' : 'lg:w-[14rem]'
        } ${mobileMenuOpen ? 'translate-x-0 w-[14rem]' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div
          className="pointer-events-none absolute -bottom-12 -left-12 w-60 h-60 rounded-full bg-[#38BDF8]/10 blur-2xl"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col flex-1">
          <div className="px-3.5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 overflow-hidden">
              <div className="w-9 h-9 rounded-full border border-white/60 bg-[#141E3E] text-[#F1F5F9] font-black text-[0.7rem] flex items-center justify-center shrink-0 tracking-tight">
                PUCP
              </div>
              {!sidebarCollapsed && (
                <div className="leading-tight min-w-0">
                  <div className="text-sm font-bold tracking-wide text-[#F1F5F9]">PUCP</div>
                  <div className="text-[0.65rem] text-[#94A3B8] font-medium whitespace-nowrap">Instituto para la Calidad</div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSidebarCollapsed(v => !v)}
              className="hidden lg:inline-flex p-1.5 rounded-[6px] text-[#94A3B8] hover:text-white hover:bg-white/10 cursor-pointer"
              title={sidebarCollapsed ? 'Expandir menú' : 'Compactar menú'}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>

          <nav className="flex-1 py-4 px-2.5 space-y-1 overflow-y-auto">
            {NAV_MODULES.map(mod => {
              const Icon = mod.icon;
              const active =
                activeModule === mod.id ||
                (activeModule === 'product_detail' && mod.id === productDetailOrigin) ||
                (activeModule === 'campaign_detail' && mod.id === 'acquisition');
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    setActiveModule(mod.id);
                    setMobileMenuOpen(false);
                  }}
                  title={sidebarCollapsed ? mod.label : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition cursor-pointer ${
                    active
                      ? 'btn-glow-primary'
                      : 'text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#94A3B8]'}`} />
                  {!sidebarCollapsed && <span className="text-xs font-semibold truncate">{mod.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {!sidebarCollapsed && (
          <div className="relative z-10 p-3 m-2.5 rounded-xl bg-[#121A36]/90 border border-white/[0.07] space-y-2 text-[0.7rem]">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#F1F5F9]">Fuente Activa</span>
              <span className="px-1.5 py-0.5 rounded-[4px] bg-[#38BDF8]/15 text-[#7DD3FC] border border-[#38BDF8]/25 text-[0.6rem] font-bold">
                {activeYear} · APIs
              </span>
            </div>
            <p className="text-[#94A3B8] text-[0.65rem] leading-snug">
              Drive / OneDrive + Meta Ads & Canvas LMS con respaldo SQLite.
            </p>
            <button
              type="button"
              onClick={() => setActiveModule('settings')}
              className="w-full py-1.5 px-2.5 rounded-lg btn-secondary-sidebar font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Configuración y Rutas</span>
            </button>
          </div>
        )}
      </aside>

      {/* Contenedor Principal */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#090E1E]">
        <header className="relative h-12 bg-[#0B1124] border-b border-white/[0.07] px-4 lg:px-5 flex items-center justify-between gap-3 shrink-0 z-20">
          <div
            className="pointer-events-none absolute top-0 left-0 right-0 h-[2px]"
            style={{ background: 'linear-gradient(90deg, #4DA8EC, #7B61FF, transparent)' }}
            aria-hidden="true"
          />
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-[6px] border border-white/10 text-white"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#F1F5F9] truncate leading-tight">
                {currentModuleObj.title}
              </h1>
              <p className="text-[0.7rem] text-[#94A3B8] truncate">{currentModuleObj.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {lastLiveToast && (
              <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-emerald-950/60 text-[#4ADE80] border border-[#4ADE80]/30 text-xs font-medium animate-pulse">
                {lastLiveToast}
              </span>
            )}

            <div
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] border border-white/10 bg-[#131B36] text-[0.7rem] font-medium text-slate-200"
              title="Fecha y hora de la última actualización de datos"
            >
              <Clock className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Últ. act.: <strong className="font-mono-num text-white">{lastUpdateFormatted}</strong></span>
            </div>

            <button
              type="button"
              onClick={() => setActiveModule('settings')}
              className="hidden md:inline-flex items-center gap-1 px-2 py-1.5 rounded-[6px] border border-[#38BDF8]/30 bg-[#38BDF8]/10 hover:bg-[#38BDF8]/20 text-[0.7rem] font-bold text-[#7DD3FC] transition cursor-pointer"
              title="Cambiar año del dashboard en Configuración"
            >
              <span>Año {activeYear}</span>
            </button>

            {!hideSideFilters && (
              <button
                type="button"
                onClick={() => setFilterPanelCollapsed(v => !v)}
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] border border-[#4A5578] bg-[#252D4A] hover:bg-[#2E3754] text-xs font-medium text-[#F1F5F9] transition cursor-pointer"
                title="Mostrar u ocultar panel lateral de filtros"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#4DA8EC]" />
                <span>{filterPanelCollapsed ? 'Mostrar Filtros' : 'Ocultar Filtros'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSourcesModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] border border-[#4A5578] bg-[#252D4A] hover:bg-[#2E3754] text-xs font-medium text-[#F1F5F9] transition cursor-pointer"
              title="Gestionar fuentes de datos y auditoría"
            >
              <Radio className={`w-3.5 h-3.5 ${liveConnected ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}`} />
              <span className="hidden sm:inline">{modeLabel}</span>
              <span className="px-1.5 py-0.5 rounded-[4px] bg-[#4DA8EC]/15 text-[#93C5FD] border border-[#4DA8EC]/25 text-[0.65rem] font-mono-num flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                {dataset?.auditFindings?.length || 0}
              </span>
            </button>

            <button
              type="button"
              onClick={handleManualReload}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-glow-primary text-xs font-semibold transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sincronizar</span>
            </button>
          </div>
        </header>

        {/* Panel Vertical Contextual de Filtros + Canvas de Precisión PUCP */}
        <div className="flex-1 flex flex-col lg:flex-row min-w-0 min-h-0 overflow-hidden dashboard-canvas lg:rounded-tl-2xl lg:border-t lg:border-l border-white/[0.06]">
          {!hideSideFilters && (
            <FilterPanel
              activeModule={activeModule}
              filters={filters}
              setFilters={setFilters}
              catalogs={dataset?.filterCatalogs}
              counts={scopeCounts}
              onReset={() => setFilters(INITIAL_FILTERS)}
              collapsed={filterPanelCollapsed}
            />
          )}

          <main className="flex-1 p-3 min-w-0 min-h-0 flex flex-col overflow-y-auto lg:overflow-hidden">
            {loading ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-200">
                <RefreshCw className="w-7 h-7 animate-spin text-[#38BDF8]" />
                <p className="text-sm font-medium">
                  Procesando CONVERSIONES META 4 - V3 y bases académicas PUCP...
                </p>
              </div>
            ) : (
              <>
                {activeModule === 'executive' && (
                  <ExecutiveSummaryView
                    cohorts={filteredCohorts}
                    monthlySnapshots={filteredMonthly}
                    onNavigate={module => {
                      if (module === 'semaforo') {
                        setSemaforoMes('ACUMULADO');
                        setSemaforoTematica('ALL');
                      }
                      if (module === 'investment') setFilters(prev => ({ ...prev, budgetScope: 'all' }));
                      if (module === 'profitability') setFilters(prev => ({ ...prev, roiScope: 'all' }));
                      setActiveModule(module);
                    }}
                    onSelectTheme={tematica => {
                      setSemaforoMes('ACUMULADO');
                      setSemaforoTematica(tematica || 'ALL');
                      setActiveModule('semaforo');
                    }}
                  />
                )}
                {activeModule === 'semaforo' && (
                  <SemaforoView
                    cohorts={dataset?.cohorts || []}
                    monthlySnapshots={dataset?.monthlySnapshots || []}
                    catalogs={dataset?.filterCatalogs}
                    selectedMes={semaforoMes}
                    onSelectMes={setSemaforoMes}
                    selectedTematica={semaforoTematica}
                    onSelectTematica={setSemaforoTematica}
                    onSelectProduct={handleOpenProductDetail}
                  />
                )}
                {activeModule === 'product_detail' && (
                  <ProductDetailView
                    productCode={selectedProductCode || dataset?.cohorts?.[0]?.codificacion}
                    selectedMes={semaforoMes}
                    onSelectMes={setSemaforoMes}
                    onSelectProduct={code => handleOpenProductDetail(code, semaforoMes, productDetailOrigin)}
                    onBack={() => setActiveModule(productDetailOrigin || 'semaforo')}
                    backLabel={productDetailOrigin === 'investment' ? 'Control de Inversión' : 'Semáforo'}
                    cohorts={dataset?.cohorts || []}
                    monthlySnapshots={dataset?.monthlySnapshots || []}
                  />
                )}
                {activeModule === 'acquisition' && (
                  <AcquisitionView
                    cohorts={filteredCohorts}
                    campaigns={filteredCampaigns}
                    monthlySnapshots={filteredMonthly}
                    catalogs={dataset?.filterCatalogs}
                    filters={filters}
                    setFilters={setFilters}
                    onResetFilters={() => setFilters(INITIAL_FILTERS)}
                    onSelectProduct={handleOpenCampaignProductDetail}
                    showPortfolioMetrics={filters.canal === 'ALL' && !filters.search.trim()}
                  />
                )}
                {activeModule === 'campaign_detail' && (
                  <CampaignProductDetailView
                    productCode={selectedProductCode || dataset?.cohorts?.[0]?.codificacion}
                    cohorts={dataset?.cohorts || []}
                    campaigns={dataset?.campaigns || []}
                    monthlySnapshots={dataset?.monthlySnapshots || []}
                    onSelectProduct={handleOpenCampaignProductDetail}
                    onBack={() => setActiveModule('acquisition')}
                  />
                )}
                {activeModule === 'profitability' && (
                  <ProfitabilityView
                    cohorts={filteredCohorts}
                    allCohorts={dataset?.cohorts || []}
                    monthlySnapshots={dataset?.monthlySnapshots || []}
                    catalogs={dataset?.filterCatalogs}
                    filters={filters}
                    setFilters={setFilters}
                    onResetFilters={() => setFilters(INITIAL_FILTERS)}
                  />
                )}
                {activeModule === 'investment' && (
                  <InvestmentControlView
                    cohorts={filteredCohorts}
                    allCohorts={dataset?.cohorts || []}
                    catalogs={dataset?.filterCatalogs}
                    filters={filters}
                    setFilters={setFilters}
                    onResetFilters={() => setFilters(INITIAL_FILTERS)}
                    onSelectProduct={code => handleOpenProductDetail(code, 'ACUMULADO', 'investment')}
                  />
                )}
                {activeModule === 'performance' && (
                  <ProgramPerformanceView
                    filteredHistory={filteredHistory}
                  />
                )}
                {activeModule === 'meta' && (
                  <MetaAdsView
                    activeYear={activeYear}
                    onGoToSettings={() => setActiveModule('settings')}
                  />
                )}
                {activeModule === 'settings' && (
                  <SettingsView
                    onDatasetUpdated={(nextDs, nextCfg) => {
                      if (nextDs) setDataset(enrichDatasetIfNeeded(nextDs));
                      if (nextCfg) setConfig(nextCfg);
                    }}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>

      <DataSourcesModal
        isOpen={sourcesModalOpen}
        onClose={() => setSourcesModalOpen(false)}
        config={config}
        sourceMeta={dataset?.sourceMeta}
        auditFindings={dataset?.auditFindings}
        syncHistory={syncHistory}
        onSaveConfig={handleSaveConfig}
        onUploadExcel={handleUploadExcel}
      />
    </div>
  );
}
