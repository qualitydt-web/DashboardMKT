import React from 'react';
import { Search, RotateCcw, X } from 'lucide-react';

/**
 * Barra de filtros horizontal y compacta.
 * Muestra solo los filtros que aplican al módulo activo, en una sola línea
 * (se ajusta en pantallas pequeñas), para dejar todo el ancho al contenido.
 */
function FilterSelect({ field, neutral = 'ALL', label, filters, setField, children }) {
  const active = filters[field] !== neutral;
  return (
    <select
      value={filters[field]}
      onChange={setField(field)}
      className={`filter-control min-w-[110px] max-w-[175px] truncate ${active ? 'filter-control-active' : ''}`}
      aria-label={label}
      title={label}
    >
      {children}
    </select>
  );
}

export default function FilterPanel({
  activeModule,
  filters,
  setFilters,
  catalogs,
  counts,
  onReset,
  collapsed = false,
  searchInputRef,
  activeChips = []
}) {
  if (collapsed) return null;

  const tematicasList = catalogs?.tematicas || [];
  const activeFilterCount = activeChips.length;

  const setField = key => e => setFilters(prev => ({ ...prev, [key]: e.target.value }));

  return (
    <div className="shrink-0 flex flex-wrap lg:flex-nowrap items-center gap-2 px-3 py-2 border-b border-[var(--border-card)] bg-[var(--bg-topbar)]">
      {/* Buscador */}
      <div className="relative w-full sm:w-[200px] shrink-0">
        <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          ref={searchInputRef}
          type="text"
          value={filters.search}
          onChange={setField('search')}
          onKeyDown={e => {
            if (e.key === 'Escape' && filters.search) {
              setFilters(prev => ({ ...prev, search: '' }));
            }
          }}
          placeholder="Buscar programa…"
          aria-label="Buscar programa o código"
          className={`filter-control w-full !pl-8 !pr-8 placeholder:text-[#64748B] ${filters.search ? 'filter-control-active' : ''}`}
        />
        {filters.search ? (
          <button
            type="button"
            onClick={() => setFilters(prev => ({ ...prev, search: '' }))}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#94A3B8] hover:text-white hover:bg-white/10 cursor-pointer"
            title="Limpiar búsqueda (Esc)"
          >
            <X className="w-3 h-3" />
          </button>
        ) : (
          <kbd
            className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 px-1.5 rounded border border-white/[0.10] text-[10px] text-[#64748B]"
            title="Atajo: presiona / para buscar"
          >
            /
          </kbd>
        )}
      </div>

      <span className="hidden sm:block w-px h-5 bg-white/[0.08]" aria-hidden="true" />

      {activeModule === 'performance' && (
        <FilterSelect filters={filters} setField={setField} field="anio" label="Año">
          <option value="ALL">Año: 2023–2026</option>
          {(catalogs?.aniosHistoricos || []).map(y => (
            <option key={y} value={String(y)}>
              Año {y}
            </option>
          ))}
        </FilterSelect>
      )}

      <FilterSelect filters={filters} setField={setField} field="tematica" label="Temática">
        <option value="ALL">Todas las temáticas</option>
        {tematicasList.map(t => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </FilterSelect>

      {['executive', 'profitability', 'investment', 'performance'].includes(activeModule) && (
        <FilterSelect filters={filters} setField={setField} field="tipo" label="Tipo de programa">
          <option value="ALL">Todos los tipos</option>
          {(catalogs?.tipos || []).map(t => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </FilterSelect>
      )}

      <FilterSelect filters={filters} setField={setField} field="ciclo" label="Ciclo lectivo">
        <option value="ALL">Todos los ciclos</option>
        {(catalogs?.ciclos || []).map(c => (
          <option key={c} value={c}>
            Ciclo {c}
          </option>
        ))}
      </FilterSelect>

      {activeModule === 'acquisition' && (
        <FilterSelect filters={filters} setField={setField} field="canal" label="Canal Meta Ads">
          <option value="ALL">Todos los canales</option>
          {(catalogs?.canalesMeta || []).map(ch => (
            <option key={ch} value={ch}>
              {ch}
            </option>
          ))}
        </FilterSelect>
      )}

      {activeModule === 'profitability' && (
        <FilterSelect filters={filters} setField={setField} field="roiScope" neutral="all" label="Semáforo ROI / ROAS">
          <option value="all">Todos los retornos</option>
          <option value="roi_green">ROAS ≥ 10x</option>
          <option value="roi_red">ROAS &lt; 10x</option>
        </FilterSelect>
      )}

      {activeModule === 'investment' && (
        <FilterSelect filters={filters} setField={setField} field="budgetScope" neutral="all" label="Estado presupuestal">
          <option value="all">Todos los estados</option>
          <option value="over_budget">Sobregiro (&gt;100%)</option>
          <option value="high_exec">Ejecución alta (85–100%)</option>
          <option value="without_budget">Gasto sin presupuesto</option>
          <option value="in_range">En rango (&lt;85%)</option>
        </FilterSelect>
      )}

      {activeModule === 'performance' && (
        <>
          <FilterSelect filters={filters} setField={setField} field="asesor" label="Asesor comercial">
            <option value="ALL">Todos los asesores</option>
            {(catalogs?.asesores || []).map(a => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect filters={filters} setField={setField} field="coordinadora" label="Coordinadora">
            <option value="ALL">Todas las coordinadoras</option>
            {(catalogs?.coordinadoras || []).map(co => (
              <option key={co} value={co}>
                {co}
              </option>
            ))}
          </FilterSelect>
        </>
      )}

      {/* Resultado + restablecer, alineados a la derecha */}
      <div className="ml-auto flex items-center gap-2 shrink-0">
        <span className="text-[11px] text-[#94A3B8] font-mono-num whitespace-nowrap">
          <span className="text-[#E6EBF2] font-semibold">{counts?.filtered ?? 0}</span> de {counts?.total ?? 0}
        </span>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={onReset}
            className="h-[30px] px-2.5 rounded-[7px] btn-ghost text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
            title="Quitar todos los filtros"
          >
            <RotateCcw className="w-3 h-3" />
            Limpiar ({activeFilterCount})
          </button>
        )}
      </div>
    </div>
  );
}
