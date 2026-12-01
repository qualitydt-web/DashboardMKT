import React from 'react';
import { Search, RotateCcw, SlidersHorizontal } from 'lucide-react';

const QUICK_SCOPES = [
  { id: 'all', label: 'Todos los Programas' },
  { id: 'with_meta', label: 'Con Pauta Meta Ads' },
  { id: 'goal_met', label: 'Meta Cumplida (≥100%)' },
  { id: 'high_conv', label: 'Alta Conversión (≥5%)' },
  { id: 'over_budget', label: 'En Sobregiro' }
];

export default function FilterToolbar({
  filters,
  setFilters,
  catalogs,
  counts,
  onReset
}) {
  const activeFilterCount = [
    filters.search,
    filters.scope !== 'all',
    filters.tipo !== 'ALL',
    filters.ciclo !== 'ALL',
    filters.asesor !== 'ALL',
    filters.coordinadora !== 'ALL'
  ].filter(Boolean).length;

  return (
    <div className="bg-white border-b border-[#e2e8f0] px-4 lg:px-6 py-2.5 flex flex-col gap-2">
      {/* Fila única compacta: Buscador + Quick Scopes + Selectores */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Buscador global + Quick Scopes */}
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px]">
          <div className="relative flex-1 min-w-[210px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search}
              onChange={e => setFilters(prev => ({ ...prev, search: e.target.value }))}
              placeholder="Buscar programa, sigla o código..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#f8fafc] border border-[#d4dce9] rounded-lg focus:bg-white focus:outline-none focus:border-[#0c2d5c] transition"
            />
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {QUICK_SCOPES.map(sc => {
              const active = filters.scope === sc.id;
              const badgeVal = counts?.[sc.id];
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setFilters(prev => ({ ...prev, scope: sc.id }))}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'bg-[#0c2d5c] text-white shadow-xs'
                      : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
                  }`}
                >
                  <span>{sc.label}</span>
                  {badgeVal !== undefined && (
                    <span
                      className={`font-mono-num text-[10px] px-1.5 py-0.2 rounded-full ${
                        active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                      }`}
                    >
                      {badgeVal}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selectores secundarios alineados */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden xl:flex items-center gap-1 text-xs text-[#5a6b80] mr-1">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filtros:</span>
          </div>

          <select
            value={filters.ciclo}
            onChange={e => setFilters(prev => ({ ...prev, ciclo: e.target.value }))}
            className="text-xs py-1.5 px-2.5 rounded-lg border border-[#d4dce9] bg-white text-[#1e293b] focus:outline-none focus:border-[#0c2d5c]"
          >
            <option value="ALL">Ciclo: Todos</option>
            {(catalogs?.ciclos || []).map(c => (
              <option key={c} value={c}>
                Ciclo {c}
              </option>
            ))}
          </select>

          <select
            value={filters.tipo}
            onChange={e => setFilters(prev => ({ ...prev, tipo: e.target.value }))}
            className="text-xs py-1.5 px-2.5 rounded-lg border border-[#d4dce9] bg-white text-[#1e293b] focus:outline-none focus:border-[#0c2d5c]"
          >
            <option value="ALL">Tipo: Todos</option>
            {(catalogs?.tipos || []).map(t => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={filters.asesor}
            onChange={e => setFilters(prev => ({ ...prev, asesor: e.target.value }))}
            className="text-xs py-1.5 px-2.5 rounded-lg border border-[#d4dce9] bg-white text-[#1e293b] focus:outline-none focus:border-[#0c2d5c]"
          >
            <option value="ALL">Asesor: Todos</option>
            {(catalogs?.asesores || []).map(a => (
              <option key={a} value={a}>
                Asesor: {a}
              </option>
            ))}
          </select>

          <select
            value={filters.coordinadora}
            onChange={e => setFilters(prev => ({ ...prev, coordinadora: e.target.value }))}
            className="text-xs py-1.5 px-2.5 rounded-lg border border-[#d4dce9] bg-white text-[#1e293b] focus:outline-none focus:border-[#0c2d5c]"
          >
            <option value="ALL">Coord.: Todas</option>
            {(catalogs?.coordinadoras || []).map(co => (
              <option key={co} value={co}>
                Coord.: {co}
              </option>
            ))}
          </select>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#9b1325] bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpiar ({activeFilterCount})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
