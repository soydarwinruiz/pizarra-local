/* Utilidades independientes del DOM: se usan en el navegador y las pruebas. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PizarraCore = api;
})(globalThis, function () {
  'use strict';
  function pageRange(input, total, limit = 300) {
    if (!Number.isSafeInteger(total) || total < 1) throw Error('PDF sin páginas');
    const text = String(input).trim().toLowerCase();
    if (text === 'todas' || text === 'all' || text === '*') {
      if (total > limit) throw Error('Selecciona hasta ' + limit + ' páginas por importación');
      return Array.from({length: total}, (_, i) => i + 1);
    }
    if (!text) throw Error('Indica una página o intervalo');
    const pages = new Set();
    for (const part of text.split(',')) {
      const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
      if (!m) throw Error('Intervalo no válido: ' + part);
      const a = Number(m[1]), b = Number(m[2] || m[1]);
      if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 1 || b < a || b > total) throw Error('Página fuera de rango: ' + part);
      for (let i = a; i <= b; i++) {
        pages.add(i);
        if (pages.size > limit) throw Error('Selecciona hasta ' + limit + ' páginas');
      }
    }
    return [...pages].sort((a,b) => a-b);
  }
  // Parches inversos: conservan únicamente objetos modificados y, cuando cambia, el orden.
  function inverse(before, after) {
    const prev = new Map(before.map(i => [i.id, i]));
    const next = new Map(after.map(i => [i.id, i]));
    const entries = [];
    for (const [id, item] of prev) if (!next.has(id) || JSON.stringify(item) !== JSON.stringify(next.get(id))) entries.push([id, item]);
    for (const id of next.keys()) if (!prev.has(id)) entries.push([id, null]);
    const a = before.map(i => i.id), b = after.map(i => i.id);
    return {entries, order: a.length === b.length && a.every((id,i) => id === b[i]) ? null : a};
  }
  function apply(items, patch) {
    const out = new Map(items.map(i => [i.id,i]));
    for (const [id, item] of patch.entries) item === null ? out.delete(id) : out.set(id, JSON.parse(JSON.stringify(item)));
    return (patch.order || [...out.keys()]).map(id => out.get(id)).filter(Boolean);
  }
  function combine(first, next) {
    const m = new Map(next.entries);
    for (const [id, item] of first.entries) m.set(id, item);
    return {entries: [...m], order: first.order || next.order};
  }
  function active(board) { return !!board && !board.trashedAt && !board.archivedAt; }
  function normalizeSearch(value) { return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  return {pageRange, inverse, apply, combine, active, normalizeSearch};
});