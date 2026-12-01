import React, { useState, useMemo } from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown, Download, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { exportRowsToCsv } from '../utils/formatters.js';

export default function DataTable({
  title,
  subtitle,
  columns,
  rows,
  defaultSortKey,
  defaultSortDir = 'desc',
  exportFilename = 'reporte-pucp-meta-ads',
  maxHeight = '460px',
  fillHeight = false,
  localSearchPlaceholder = 'Filtrar en esta tabla...'
}) {
  const [sortKey, setSortKey] = useState(defaultSortKey || columns[0]?.key);
  const [sortDir, setSortDir] = useState(defaultSortDir);
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [tableQuery, setTableQuery] = useState('');

  const filteredRows = useMemo(() => {
    if (!tableQuery.trim()) return rows;
    const q = tableQuery.trim().toLowerCase();
    return rows.filter(r =>
      columns.some(c => {
        const val = r[c.key];
        return val !== null && val !== undefined && String(val).toLowerCase().includes(q);
      })
    );
  }, [rows, columns, tableQuery]);

  const sortedRows = useMemo(() => {
    if (!sortKey) return filteredRows;
    const col = columns.find(c => c.key === sortKey);
    return [...filteredRows].sort((a, b) => {
      const va = col?.sortValue ? col.sortValue(a) : a[sortKey];
      const vb = col?.sortValue ? col.sortValue(b) : b[sortKey];
      if (va === vb) return 0;
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      return sortDir === 'asc'
        ? String(va).localeCompare(String(vb), 'es')
        : String(vb).localeCompare(String(va), 'es');
    });
  }, [filteredRows, sortKey, sortDir, columns]);

  const totalItems = sortedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const visibleRows = sortedRows.slice(startIdx, startIdx + pageSize);

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
    setPage(1);
  };

  return (
    <div className={`dashboard-card shadow-xs flex flex-col overflow-hidden text-white ${fillHeight ? 'flex-1 min-h-0' : ''}`}>
      {/* Cabecera compacta de la tabla */}
      <div className="px-4 py-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 bg-[#0F1733]/90 shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-white">{title}</h3>
            <span className="text-xs font-mono-num px-2 py-0.5 rounded-full bg-[#121A36]/85 border border-white/[0.08] text-sky-200">
              {totalItems} reg.
            </span>
          </div>
          {subtitle && <p className="text-xs text-slate-300 mt-0.5">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={tableQuery}
              onChange={e => {
                setTableQuery(e.target.value);
                setPage(1);
              }}
              placeholder={localSearchPlaceholder}
              className="pl-8 pr-3 py-1.5 text-xs border border-white/[0.08] rounded-lg bg-[#121A36]/85 text-white placeholder:text-slate-400 focus:outline-none focus:border-[#38BDF8] w-48 sm:w-56"
            />
          </div>
          <button
            type="button"
            onClick={() => exportRowsToCsv(exportFilename, columns, sortedRows)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-[#0B265A] hover:btn-glow-primary border border-white/[0.08] rounded-lg transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
        </div>
      </div>

      {/* Área scrolleable con Sticky Header */}
      <div
        className={`overflow-auto ${fillHeight ? 'flex-1 min-h-0' : ''}`}
        style={fillHeight ? undefined : { maxHeight }}
      >
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10 shadow-[0_1px_0_0_#173A7A]">
            <tr>
              {columns.map(col => {
                const isActive = sortKey === col.key;
                const isMetaCol = col.isMeta;
                return (
                  <th
                    key={col.key}
                    onClick={() => handleSort(col.key)}
                    className={`px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider select-none cursor-pointer transition whitespace-nowrap ${
                      isMetaCol
                        ? 'bg-[#0C3573] text-sky-200 hover:bg-[#10428C] border-b-2 border-[#38BDF8]'
                        : 'bg-[#121A36]/85 text-slate-300 hover:bg-[#0B265A]'
                    } ${col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'}`}
                    title={isMetaCol ? 'Indicador proveniente de Meta Ads' : undefined}
                  >
                    <div
                      className={`inline-flex items-center gap-1 ${
                        col.align === 'right' ? 'justify-end' : col.align === 'center' ? 'justify-center' : 'justify-start'
                      }`}
                    >
                      <span>{col.header}</span>
                      {isMetaCol && (
                        <span className="text-[9px] px-1 py-0.2 rounded btn-glow-primary text-white font-bold">
                          META
                        </span>
                      )}
                      {isActive ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="w-3 h-3 text-[#22D3EE]" />
                        ) : (
                          <ArrowDown className="w-3 h-3 text-[#22D3EE]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-35" />
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#173A7A]/70 text-xs text-slate-200">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-10 text-center text-slate-400">
                  No se encontraron registros con los criterios actuales.
                </td>
              </tr>
            ) : (
              visibleRows.map((row, idx) => (
                <tr
                  key={row.id || row.codificacion || row.nombreCampana || idx}
                  className="hover:bg-[#0B265A]/80 transition-colors"
                >
                  {columns.map(col => (
                    <td
                      key={col.key}
                      className={`px-3 py-2.5 ${
                        col.isMeta ? 'btn-glow-primary/[0.06]' : ''
                      } ${col.mono ? 'font-mono-num' : ''} ${
                        col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                      } ${col.className || ''}`}
                    >
                      {col.render ? col.render(row) : row[col.key]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Paginación ergonómica en la base */}
      <div className="px-4 py-2.5 border-t border-white/[0.06] bg-[#121A36]/85 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
        <div className="flex items-center gap-3">
          <span>
            Mostrando{' '}
            <strong className="font-mono-num text-white">
              {totalItems === 0 ? 0 : startIdx + 1} - {Math.min(startIdx + pageSize, totalItems)}
            </strong>{' '}
            de <strong className="font-mono-num text-white">{totalItems}</strong> elementos
          </span>
          <div className="hidden sm:flex items-center gap-1 border-l border-white/[0.08] pl-3">
            <span>Filas:</span>
            {[25, 50, 100, 200].map(sz => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  setPageSize(sz);
                  setPage(1);
                }}
                className={`px-1.5 py-0.5 rounded font-mono-num cursor-pointer ${
                  pageSize === sz
                    ? 'btn-glow-primary text-white font-semibold'
                    : 'hover:bg-[#0B265A] text-slate-300'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/[0.08] bg-[#0F1733]/90 text-white disabled:opacity-40 hover:bg-[#0B265A] cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Anterior
          </button>
          <span className="px-2 font-mono-num text-white">
            Página {safePage} de {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/[0.08] bg-[#0F1733]/90 text-white disabled:opacity-40 hover:bg-[#0B265A] cursor-pointer disabled:cursor-not-allowed"
          >
            Siguiente
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
