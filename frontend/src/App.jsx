import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
  X,
  Sun,
  Moon
} from 'lucide-react';
import FilterPanel from './components/FilterPanel.jsx';
import ExecutiveSummaryView from './components/ExecutiveSummaryView.jsx';
import SemaforoView from './components/SemaforoView.jsx';
import ProductDetailView from './components/ProductDetailView.jsx';
import AcquisitionView from './components/AcquisitionView.jsx';
import ProfitabilityView from './components/ProfitabilityView.jsx';
import InvestmentControlView from './components/InvestmentControlView.jsx';
import ProgramPerformanceView from './components/ProgramPerformanceView.jsx';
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
    subtitle: 'Seguimiento mensual de matrículas y alertas por umbral',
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
    label: 'Rentabilidad',
    title: 'Rentabilidad de Campañas',
    subtitle: 'Ingreso real, margen de pauta y retorno por edición',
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
  matScope: 'all',
  roiScope: 'all',
  budgetScope: 'all',
  asesor: 'ALL',
  coordinadora: 'ALL'
};

export default function App() {
  const [activeModule, setActiveModule] = useState('executive');
  const [semaforoMes, setSemaforoMes] = useState('ACUMULADO');
  const [selectedProductCode, setSelectedProductCode] = useState(null);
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
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('dashmkt-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('dashmkt-theme', theme);
    } catch {
      // almacenamiento no disponible: el tema solo dura la sesión
    }
  }, [theme]);
  const searchInputRef = useRef(null);

  useEffect(() => {
    const onKeyDown = e => {
      if (sourcesModalOpen) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      const isEditing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
      if (isEditing) return;

      if (e.key === '/' && activeModule !== 'semaforo' && activeModule !== 'product_detail') {
        e.preventDefault();
        setFilterPanelCollapsed(false);
        requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }

      const idx = Number.parseInt(e.key, 10);
      if (idx >= 1 && idx <= NAV_MODULES.length && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setActiveModule(NAV_MODULES[idx - 1].id);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sourcesModalOpen, activeModule]);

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
      const res = await fetch('/api/reload', { method: 'POST' });
      const json = await res.json();
      if (json.ok) {
        setDataset(enrichDatasetIfNeeded(json.dataset));
        setSyncHistory(json.syncHistory || []);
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
        if (filters.roiScope !== 'all' && !hasComparableReturn(c)) return false;
        if (filters.roiScope === 'roi_green' && c.roas < 10) return false;
        if (filters.roiScope === 'roi_red' && c.roas >= 10) return false;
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

  const activeFilterPills = useMemo(() => {
    if (isSemaforoFlow) return [];
    return [
      filters.search ? { key: 'search', label: `Buscar: "${filters.search}"`, clear: () => setFilters(prev => ({ ...prev, search: '' })) } : null,
      filters.tematica !== 'ALL' ? { key: 'tematica', label: `Temática: ${filters.tematica}`, clear: () => setFilters(prev => ({ ...prev, tematica: 'ALL' })) } : null,
      filters.ciclo !== 'ALL' ? { key: 'ciclo', label: `Ciclo ${filters.ciclo}`, clear: () => setFilters(prev => ({ ...prev, ciclo: 'ALL' })) } : null,
      ['executive', 'profitability', 'investment', 'performance'].includes(activeModule) && filters.tipo !== 'ALL'
        ? { key: 'tipo', label: `Tipo: ${filters.tipo}`, clear: () => setFilters(prev => ({ ...prev, tipo: 'ALL' })) }
        : null,
      activeModule === 'acquisition' && filters.canal !== 'ALL'
        ? { key: 'canal', label: `Canal: ${filters.canal}`, clear: () => setFilters(prev => ({ ...prev, canal: 'ALL' })) }
        : null,
      activeModule === 'profitability' && filters.roiScope !== 'all'
        ? { key: 'roiScope', label: filters.roiScope === 'roi_green' ? 'ROAS ≥ 10x' : 'ROAS < 10x', clear: () => setFilters(prev => ({ ...prev, roiScope: 'all' })) }
        : null,
      activeModule === 'investment' && filters.budgetScope !== 'all'
        ? { key: 'budgetScope', label: filters.budgetScope, clear: () => setFilters(prev => ({ ...prev, budgetScope: 'all' })) }
        : null,
      activeModule === 'performance' && filters.anio !== 'ALL'
        ? { key: 'anio', label: `Año ${filters.anio}`, clear: () => setFilters(prev => ({ ...prev, anio: 'ALL' })) }
        : null,
      activeModule === 'performance' && filters.asesor !== 'ALL'
        ? { key: 'asesor', label: `Asesor: ${filters.asesor}`, clear: () => setFilters(prev => ({ ...prev, asesor: 'ALL' })) }
        : null,
      activeModule === 'performance' && filters.coordinadora !== 'ALL'
        ? { key: 'coordinadora', label: `Coord.: ${filters.coordinadora}`, clear: () => setFilters(prev => ({ ...prev, coordinadora: 'ALL' })) }
        : null
    ].filter(Boolean);
  }, [filters, activeModule, isSemaforoFlow]);

  const handleToggleTematica = useCallback(tematica => {
    setFilters(prev => ({
      ...prev,
      tematica: prev.tematica === tematica ? 'ALL' : tematica
    }));
  }, []);
  const currentModuleObj =
    activeModule === 'product_detail'
      ? {
          id: 'product_detail',
          label: 'Detalle de Producto',
          title: `Detalle de Producto · ${selectedProductCode || ''}`,
          subtitle: 'Evolución mensual de inversión, CPL, matrícula y presupuesto anual'
        }
      : NAV_MODULES.find(m => m.id === activeModule) || NAV_MODULES[0];

  const handleOpenProductDetail = useCallback((code, mesKey) => {
    setSelectedProductCode(code);
    if (mesKey) setSemaforoMes(mesKey);
    setActiveModule('product_detail');
  }, []);

  const modeLabel =
    config?.activeMode === 'onedrive_desktop'
      ? 'OneDrive Desktop'
      : config?.activeMode === 'gdrive_desktop'
      ? 'Google Drive Desktop'
      : config?.activeMode === 'cloud_url'
      ? 'Cloud URL Sync'
      : 'Excel V2 Local';

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex bg-[var(--bg-app)] text-[var(--text-primary)]">
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/70 lg:hidden"
        />
      )}

      {/* Barra lateral */}
      <aside
        className={`fixed lg:relative inset-y-0 left-0 z-40 bg-[var(--bg-sidebar)] border-r border-[var(--border-card)] flex flex-col justify-between transition-all duration-200 shrink-0 overflow-hidden ${
          sidebarCollapsed ? 'lg:w-[60px]' : 'lg:w-[208px]'
        } ${mobileMenuOpen ? 'translate-x-0 w-[208px]' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="flex flex-col flex-1 min-h-0">
          <div className={`h-14 px-3 border-b border-[var(--border-card)] flex items-center gap-2 ${sidebarCollapsed ? 'justify-center' : 'justify-between'}`}>
            {!sidebarCollapsed && (
              <img
                src="https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQujWXkiPERB38FxR2LF2uye_5V74NB9foBQ09dc1HN3g&s=10"
                alt="Instituto para la Calidad PUCP"
                className="h-8 w-auto max-w-[140px] object-contain shrink-0 mix-blend-screen"
              />
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed(v => !v)}
              className="hidden lg:inline-flex p-1.5 rounded-md text-[#64748B] hover:text-white hover:bg-white/[0.06] cursor-pointer"
              title={sidebarCollapsed ? 'Expandir menú' : 'Compactar menú'}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>

          {!sidebarCollapsed && (
            <div className="px-4 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
              Módulos
            </div>
          )}
          <nav className={`flex-1 px-2 space-y-0.5 overflow-y-auto ${sidebarCollapsed ? 'pt-3' : ''}`}>
            {NAV_MODULES.map((mod, idx) => {
              const Icon = mod.icon;
              const active =
                activeModule === mod.id ||
                (mod.id === 'semaforo' && activeModule === 'product_detail');
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    setActiveModule(mod.id);
                    setMobileMenuOpen(false);
                  }}
                  title={`${mod.label} (atajo: ${idx + 1})`}
                  className={`w-full h-8 flex items-center gap-2.5 px-2.5 rounded-md text-left transition cursor-pointer ${
                    sidebarCollapsed ? 'justify-center' : ''
                  } ${active ? 'nav-item-active' : 'nav-item'}`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#60A5FA]' : 'text-[#64748B]'}`} />
                  {!sidebarCollapsed && <span className="text-[12.5px] font-medium truncate">{mod.label}</span>}

                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-2 border-t border-[var(--border-card)]">
          <button
            type="button"
            onClick={() => setSourcesModalOpen(true)}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md nav-item text-left cursor-pointer transition ${sidebarCollapsed ? 'justify-center' : ''}`}
            title="Fuente de datos: CONVERSIONES META 4 - V2 · Configurar OneDrive / Drive"
          >
            <span className="relative shrink-0">
              <Database className="w-4 h-4 text-[#64748B]" />
              <span
                className={`absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full ${liveConnected ? 'bg-[#34D399]' : 'bg-[#FBBF24]'}`}
              />
            </span>
            {!sidebarCollapsed && (
              <span className="min-w-0 leading-tight">
                <span className="block text-[12px] font-medium text-[#CBD5E1] truncate">Fuente: Meta V2</span>
                <span className="block text-[10.5px] text-[#64748B] truncate">
                  {liveConnected ? 'En vivo' : 'Sin conexión en vivo'} · Configurar
                </span>
              </span>
            )}
          </button>
        </div>
      </aside>

      {/* Contenedor Principal */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <header className="h-14 bg-[var(--bg-topbar)] border-b border-[var(--border-card)] px-3 lg:px-4 flex items-center justify-between gap-3 shrink-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-white/10 text-white"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0 leading-tight">
              <h1 className="text-[14.5px] font-semibold text-white truncate tracking-[-0.01em]">
                {currentModuleObj.title}
              </h1>
              <p className="hidden md:block text-[11.5px] text-[#64748B] truncate">{currentModuleObj.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {dataset?.generatedAt && !lastLiveToast && (
              <span className="hidden xl:inline text-[11.5px] text-[#64748B] mr-1 font-mono-num" title="Última lectura de las fuentes de datos">
                Actualizado{' '}
                {new Date(dataset.generatedAt).toLocaleString('es-PE', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </span>
            )}
            {lastLiveToast && (
              <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 h-[30px] rounded-[7px] bg-emerald-500/10 text-[#34D399] border border-emerald-400/25 text-[11.5px] font-medium">
                {lastLiveToast}
              </span>
            )}

            {!isSemaforoFlow && (
              <button
                type="button"
                onClick={() => setFilterPanelCollapsed(v => !v)}
                className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 h-[30px] rounded-[7px] btn-ghost text-[12px] font-medium transition cursor-pointer ${
                  filterPanelCollapsed ? '' : '!bg-white/[0.06]'
                }`}
                title="Mostrar u ocultar la barra de filtros (atajo / para buscar)"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#94A3B8]" />
                <span>Filtros</span>
                {filterPanelCollapsed && activeFilterPills.length > 0 && (
                  <span className="px-1.5 rounded-full bg-[var(--accent-primary)] text-white text-[10px] font-semibold font-mono-num">
                    {activeFilterPills.length}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setSourcesModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 h-[30px] rounded-[7px] btn-ghost text-[12px] font-medium transition cursor-pointer"
              title="Gestionar fuentes de datos y auditoría"
            >
              <Radio className={`w-3.5 h-3.5 ${liveConnected ? 'text-[#34D399]' : 'text-[#FBBF24]'}`} />
              <span className="hidden sm:inline">{modeLabel}</span>
              <span className="pl-1.5 ml-0.5 border-l border-white/10 text-[#94A3B8] text-[11px] font-mono-num flex items-center gap-1" title="Hallazgos de auditoría">
                <ShieldCheck className="w-3 h-3" />
                {dataset?.auditFindings?.length || 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
              className="inline-flex items-center justify-center w-[30px] h-[30px] rounded-[7px] btn-ghost cursor-pointer transition"
              title={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-[#94A3B8]" /> : <Moon className="w-3.5 h-3.5 text-[#94A3B8]" />}
            </button>

            <button
              type="button"
              onClick={handleManualReload}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 h-[30px] rounded-[7px] btn-glow-primary text-[12px] font-medium transition cursor-pointer disabled:opacity-70"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sincronizar</span>
            </button>
          </div>
        </header>

        {/* Barra de filtros contextual + lienzo */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden dashboard-canvas">
          {!isSemaforoFlow && (
            <FilterPanel
              activeModule={activeModule}
              filters={filters}
              setFilters={setFilters}
              catalogs={dataset?.filterCatalogs}
              counts={scopeCounts}
              onReset={() => setFilters(INITIAL_FILTERS)}
              collapsed={filterPanelCollapsed}
              searchInputRef={searchInputRef}
              activeChips={activeFilterPills}
            />
          )}

          <main className="flex-1 p-3 min-w-0 min-h-0 flex flex-col overflow-y-auto lg:overflow-hidden">
            {filterPanelCollapsed && activeFilterPills.length > 0 && (
              <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-card)] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[#94A3B8] font-semibold text-[10px] uppercase tracking-wide mr-1">
                    Filtros activos ({scopeCounts?.filtered ?? 0}/{scopeCounts?.total ?? 0}):
                  </span>
                  {activeFilterPills.map(pill => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={pill.clear}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--accent-soft)] border border-[#3B82F6]/30 text-[#BFDBFE] hover:text-white text-[11px] font-medium cursor-pointer transition"
                    >
                      <span>{pill.label}</span>
                      <X className="w-3 h-3" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setFilters(INITIAL_FILTERS)}
                  className="text-[11px] font-medium text-[#94A3B8] hover:text-white cursor-pointer shrink-0"
                >
                  Limpiar todo
                </button>
              </div>
            )}

            {loading ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 text-[#94A3B8]">
                <RefreshCw className="w-6 h-6 animate-spin text-[#3B82F6]" />
                <p className="text-sm font-medium">
                  Procesando CONVERSIONES META 4 - V2 y bases académicas PUCP...
                </p>
              </div>
            ) : (
              <div key={activeModule} className="flex-1 min-h-0 flex flex-col animate-view-enter">
                {activeModule === 'executive' && (
                  <ExecutiveSummaryView
                    cohorts={filteredCohorts}
                    monthlySnapshots={filteredMonthly}
                    activeTematica={filters.tematica}
                    onToggleTematica={handleToggleTematica}
                    onNavigate={(module, mesKey) => {
                      if (module === 'semaforo') setSemaforoMes(mesKey || 'ACUMULADO');
                      if (module === 'investment') setFilters(prev => ({ ...prev, budgetScope: 'all' }));
                      if (module === 'profitability') setFilters(prev => ({ ...prev, roiScope: 'all' }));
                      setActiveModule(module);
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
                    onSelectProduct={handleOpenProductDetail}
                  />
                )}
                {activeModule === 'product_detail' && (
                  <ProductDetailView
                    productCode={selectedProductCode || dataset?.cohorts?.[0]?.codificacion}
                    selectedMes={semaforoMes}
                    onSelectMes={setSemaforoMes}
                    onSelectProduct={handleOpenProductDetail}
                    onBack={() => setActiveModule('semaforo')}
                    cohorts={dataset?.cohorts || []}
                    monthlySnapshots={dataset?.monthlySnapshots || []}
                    catalogs={dataset?.filterCatalogs}
                  />
                )}
                {activeModule === 'acquisition' && (
                  <AcquisitionView
                    cohorts={filteredCohorts}
                    campaigns={filteredCampaigns}
                    monthlySnapshots={monthlyEvolutionSnapshots}
                    showPortfolioMetrics={filters.canal === 'ALL'}
                  />
                )}
                {activeModule === 'profitability' && (
                  <ProfitabilityView cohorts={filteredCohorts} />
                )}
                {activeModule === 'investment' && (
                  <InvestmentControlView cohorts={filteredCohorts} />
                )}
                {activeModule === 'performance' && (
                  <ProgramPerformanceView
                    filteredHistory={filteredHistory}
                  />
                )}
              </div>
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
