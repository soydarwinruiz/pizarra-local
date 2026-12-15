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

test('clic derecho distingue un clic de un arrastre',()=>{
  assert.equal(C.rightDragStarted(0,0),false);
  assert.equal(C.rightDragStarted(2,3),false);
  assert.equal(C.rightDragStarted(3,4),true);
  assert.equal(C.rightDragStarted(-10,0),true);
});
const actions=(items,state={})=>C.contextEntries(items,state).flatMap(g=>g.entries);
const find=(items,state,id)=>actions(items,state).find(x=>x.id===id);
test('menú contextual vacío y portapapeles',()=>{
  assert.ok(find([],{},'newSticky'));
  assert.equal(find([],{},'paste').disabled,true);
  assert.equal(find([],{clip:true},'paste').disabled,false);
  assert.equal(find([],{systemClipboard:true},'paste').disabled,false);
  assert.equal(find([],{},'del'),undefined);
});
test('menú específico por objeto y protección de bloqueo',()=>{
  const image={id:'a',type:'image',locked:true,crop:{w:.5}};
  assert.equal(find([image],{},'crop').disabled,true);
  assert.equal(find([image],{},'cut').disabled,true);
  assert.equal(find([image],{},'del').disabled,true);
  assert.equal(find([image],{},'lock').label,'Desbloquear');
  assert.equal(find([{id:'b',type:'connector'}],{},'reverse').disabled,false);
  assert.ok(find([{id:'c',type:'text'}],{},'edit'));
  assert.equal(find([{id:'c',type:'text',hidden:true}],{},'newText').disabled,false);
});
test('selección múltiple, presentación y recorte',()=>{
  const three=[{type:'text'},{type:'shape'},{type:'image'}];
  assert.equal(find(three,{},'group').disabled,false);
  assert.equal(find(three,{},'distH').disabled,false);
  assert.equal(find(three.slice(0,2),{},'distH').disabled,true);
  assert.equal(find(three,{presentation:true,firstFrame:true},'prev').disabled,true);
  assert.equal(find(three,{presentation:true},'del'),undefined);
  assert.ok(find(three,{crop:true},'cropApply'));
});
