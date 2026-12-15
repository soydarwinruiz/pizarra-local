const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
test('intervalos PDF únicos, ordenados y acotados', () => {
  assert.deepEqual(C.pageRange('3, 1-2, 2', 5), [1,2,3]);
  assert.deepEqual(C.pageRange('todas', 3), [1,2,3]);
  for (const x of ['0','4-2','a','1-6','1,']) assert.throws(() => C.pageRange(x, 5));
  assert.throws(() => C.pageRange('todas', 301));
});
test('historial incremental: modificar, añadir, eliminar y reordenar', () => {
  const a = [{id:'a',x:1},{id:'b',x:2}], b = [{id:'b',x:3},{id:'c',x:4}];
  const p = C.inverse(a,b);
  assert.deepEqual(C.apply(b,p),a);
  assert.deepEqual(C.apply(a,C.inverse(b,a)),b);
  const c = [{id:'c',x:5},{id:'b',x:3}];
  assert.deepEqual(C.apply(c,C.combine(p,C.inverse(b,c))),a);
  assert.equal(C.inverse(a,a).entries.length,0);
});
test('clasificación y búsqueda local', () => {
  assert.equal(C.active({id:'a'}),true);
  assert.equal(C.active({trashedAt:1}),false);
  assert.equal(C.active({archivedAt:1}),false);
  assert.equal(C.normalizeSearch('Matemáticas'),'matematicas');
});
