import React from 'react';
import { Filter, Search, RotateCcw } from 'lucide-react';

export default function FilterPanel({
  activeModule,
  filters,
  setFilters,
  catalogs,
  counts,
  onReset,
  collapsed = false
}) {
  if (collapsed) return null;

  const tematicasList = catalogs?.tematicas || [];
  const selectCls =
    'w-full text-[0.71rem] py-1.5 px-2.5 rounded-lg border border-white/[0.12] bg-[#0F1733]/90 text-[#F1F5F9] focus:outline-none focus:border-[#38BDF8] cursor-pointer';

  const activeFilterCount = [
    filters.search,
    filters.tematica !== 'ALL',
    filters.ciclo !== 'ALL',
    ['executive', 'profitability', 'investment', 'performance'].includes(activeModule) && filters.tipo !== 'ALL',
    activeModule === 'acquisition' && filters.canal !== 'ALL',
    activeModule === 'profitability' && filters.roiScope !== 'all',
    activeModule === 'investment' && filters.budgetScope !== 'all',
    activeModule === 'performance' && filters.anio !== 'ALL',
    activeModule === 'performance' && filters.asesor !== 'ALL',
    activeModule === 'performance' && filters.coordinadora !== 'ALL'
  ].filter(Boolean).length;

  return (
    <aside className="w-full lg:w-[13.5rem] shrink-0 dashboard-card border-b lg:border-b-0 p-3 m-0 lg:my-3 lg:ml-3 flex flex-col justify-between gap-2 overflow-y-auto lg:overflow-hidden text-[#F1F5F9]">
      <div className="space-y-2.5">
        {/* Cabecera estilo referencia */}
        <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
          <div className="flex items-center gap-1.5 text-[#F1F5F9]">
            <Filter className="w-3.5 h-3.5 text-[#4DA8EC]" />
            <h2 className="text-[0.71rem] font-bold uppercase tracking-wider">Filter</h2>
          </div>
          <span className="text-[0.65rem] font-mono-num px-2 py-0.5 rounded-[4px] bg-[#2A3250] border border-white/[0.08] text-[#94A3B8] font-semibold">
            {counts?.filtered ?? 0} / {counts?.total ?? 0}
          </span>
        </div>

        {/* Buscador rápido */}
        <div>
          <label className="block text-[0.65rem] font-medium text-[#94A3B8] mb-1">
            Buscar programa o código
          </label>
          <div className="relative">
            <Search className="w-3 h-3 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search}
              onChange={e => setFilters(prev => ({ ...prev, search: e.target.value }))}
              placeholder="Ej. MGPC, QEDU, ISO..."
              className="w-full pl-7 pr-2 py-1 text-[0.71rem] bg-[#252D4A] border border-[#4A5578] rounded-[6px] text-[#F1F5F9] placeholder:text-[#94A3B8]/70 focus:outline-none focus:border-[#4DA8EC]"
            />
          </div>
        </div>

        {/* Filtros Contextuales por Módulo */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-2 pt-2 border-t border-white/[0.06]">
          {/* AÑO: en Productos e Histórico */}
          {activeModule === 'performance' && (
            <div>
              <label className="block text-[0.65rem] font-semibold text-slate-300 mb-1">Año</label>
              <select
                value={filters.anio}
                onChange={e => setFilters(prev => ({ ...prev, anio: e.target.value }))}
                className={selectCls}
              >
                <option value="ALL">Serie 2023–2026</option>
                {(catalogs?.aniosHistoricos || []).map(y => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* TEMÁTICA: selector sobrio institucional en todas las vistas */}
          <div>
            <label className="block text-[0.65rem] font-semibold text-slate-300 mb-1">Temática</label>
            <select
              value={filters.tematica}
              onChange={e => setFilters(prev => ({ ...prev, tematica: e.target.value }))}
              className={selectCls}
            >
              <option value="ALL">Todas las temáticas</option>
              {tematicasList.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* TIPO DE PROGRAMA */}
          {['executive', 'profitability', 'investment', 'performance'].includes(activeModule) && (
            <div>
              <label className="block text-[0.65rem] font-semibold text-slate-300 mb-1">Tipo</label>
              <select
                value={filters.tipo}
                onChange={e => setFilters(prev => ({ ...prev, tipo: e.target.value }))}
                className={selectCls}
              >
                <option value="ALL">Todos los tipos</option>
                {(catalogs?.tipos || []).map(t => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* CICLO LECTIVO */}
          <div>
            <label className="block text-[0.65rem] font-semibold text-slate-300 mb-1">
              Ciclo Lectivo
            </label>
            <select
              value={filters.ciclo}
              onChange={e => setFilters(prev => ({ ...prev, ciclo: e.target.value }))}
              className={selectCls}
            >
              <option value="ALL">Todos los ciclos</option>
              {(catalogs?.ciclos || []).map(c => (
                <option key={c} value={c}>
                  Ciclo {c}
                </option>
              ))}
            </select>
          </div>

          {/* CANAL META ADS: solo en Campañas y Conversión */}
          {activeModule === 'acquisition' && (
            <div>
              <label className="block text-[0.65rem] font-semibold text-slate-300 mb-1">
                Canal Meta Ads
              </label>
              <select
                value={filters.canal}
                onChange={e => setFilters(prev => ({ ...prev, canal: e.target.value }))}
                className={selectCls}
              >
                <option value="ALL">Todos los canales</option>
                {(catalogs?.canalesMeta || []).map(ch => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* SEMÁFORO ROI / ROAS: solo en Rentabilidad */}
          {activeModule === 'profitability' && (
            <div>
              <label className="block text-[0.65rem] font-semibold text-slate-300 mb-1">
                Semáforo ROI / ROAS
              </label>
              <select
                value={filters.roiScope}
                onChange={e => setFilters(prev => ({ ...prev, roiScope: e.target.value }))}
                className={selectCls}
              >
                <option value="all">Todos los retornos</option>
                <option value="roi_green">Verde (ROAS ≥ 10x)</option>
                <option value="roi_red">Rojo (ROAS &lt; 10x)</option>
              </select>
            </div>
          )}

          {/* ESTADO PRESUPUESTO: solo en Control de Inversión */}
          {activeModule === 'investment' && (
            <div>
              <label className="block text-[0.65rem] font-semibold text-slate-300 mb-1">
                Estado Presupuestal
              </label>
              <select
                value={filters.budgetScope}
                onChange={e => setFilters(prev => ({ ...prev, budgetScope: e.target.value }))}
                className={selectCls}
              >
                <option value="all">Todos los estados</option>
                <option value="over_budget">Rojo Sobregiro (&gt;100%)</option>
                <option value="high_exec">Ejecución Alta (85–100%)</option>
                <option value="without_budget">Gasto sin presupuesto</option>
                <option value="in_range">En Rango (&lt;85%)</option>
              </select>
            </div>
          )}

          {/* ASESOR Y COORDINADORA: solo en Productos e Histórico */}
          {activeModule === 'performance' && (
            <>
              <div>
                <label className="block text-[0.65rem] font-semibold text-slate-300 mb-1">
                  Asesor Comercial
                </label>
                <select
                  value={filters.asesor}
                  onChange={e => setFilters(prev => ({ ...prev, asesor: e.target.value }))}
                  className={selectCls}
                >
                  <option value="ALL">Todos los asesores</option>
                  {(catalogs?.asesores || []).map(a => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[0.65rem] font-semibold text-slate-300 mb-1">
                  Coordinadora
                </label>
                <select
                  value={filters.coordinadora}
                  onChange={e => setFilters(prev => ({ ...prev, coordinadora: e.target.value }))}
                  className={selectCls}
                >
                  <option value="ALL">Todas las coordinadoras</option>
                  {(catalogs?.coordinadoras || []).map(co => (
                    <option key={co} value={co}>
                      {co}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Botón luminoso Restablecer Filtros */}
      <button
        type="button"
        onClick={onReset}
        className="w-full py-1.5 px-3 rounded-lg btn-glow-primary text-[0.71rem] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
      >
        <RotateCcw className="w-3 h-3" />
        <span>
          Restablecer Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
        </span>
      </button>
    </aside>
  );
}
