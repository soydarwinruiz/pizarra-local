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

test('plantillas duplican IDs, conexiones, grupos y recursos de imagen',()=>{
  let n=0;
  const template={items:[
    {id:'a',type:'shape',groupId:'g',locked:true},
    {id:'b',type:'image',groupId:'g',asset:'pic'},
    {id:'c',type:'connector',from:{id:'a',x:1,y:2},to:{id:'b',x:3,y:4}},
    {id:'d',type:'connector',from:{id:'externo',x:5,y:6},to:{id:'b',x:7,y:8}}
  ],assets:{pic:'data:image/png;base64,AAA='}};
  const x=C.instantiateTemplate(template,()=>String(++n));
  assert.notEqual(x.items[0].id,'a');
  assert.equal(x.items[0].groupId,x.items[1].groupId);
  assert.equal(x.items[2].from.id,x.items[0].id);
  assert.equal(x.items[2].to.id,x.items[1].id);
  assert.equal(x.items[3].from.id,undefined);
  assert.equal(x.items[0].locked,undefined);
  assert.equal(x.assets[x.items[1].asset],template.assets.pic);
  assert.equal(template.items[0].locked,true);
  assert.throws(()=>C.instantiateTemplate({items:[{id:'a',type:'image',asset:'missing'}],assets:{}},()=>String(++n)));
});

test('IA local: recurso validado y geometría editable',()=>{
  const raw=JSON.stringify({titulo:'Agua',nodos:[{id:'r',texto:'Agua',padre:null},{id:'a',texto:'Ciclo',padre:'r'},{id:'b',texto:'Uso',padre:'r'},{id:'c',texto:'Lluvia',padre:'a'}]});
  const d=C.parseAiResource(raw);assert.equal(d.title,'Agua');assert.equal(d.nodes.length,4);
  const p=C.layoutAiResource(d);assert.equal(p.nodes.length,4);assert.ok(p.width>=500);assert.ok(p.height>400);
  assert.ok(p.nodes.find(n=>n.id==='r').y<p.nodes.find(n=>n.id==='a').y);
  assert.throws(()=>C.parseAiResource('texto sin JSON'));
  for(const nodos of [[{id:'r',texto:'x',padre:'r'},{id:'x',texto:'y',padre:null}],[{id:'r',texto:'x',padre:null},{id:'r',texto:'y',padre:'r'}],[{id:'r',texto:'x',padre:null},{id:'b',texto:'y',padre:null}]])assert.throws(()=>C.parseAiResource(JSON.stringify({titulo:'Prueba',nodos})));
});

test('dimensiones, unidades, posición y compatibilidad del espacio',()=>{
  assert.deepEqual(C.workspaceSize(1920,1080),{w:1920,h:1080,unit:'px'});
  assert.deepEqual(C.workspaceSize(8.5,11,'in'),{w:816,h:1056,unit:'in'});
  assert.deepEqual(C.workspaceSize(210,297,'mm'),{w:794,h:1123,unit:'mm'});
  const p=C.placeWorkspace(C.workspaceSize(1920,1080),{x:100,y:100});
  assert.deepEqual(p,{x:-860,y:-440,w:1920,h:1080,unit:'px'});
  assert.equal(C.normalizeWorkspace(undefined),null);assert.deepEqual(C.normalizeWorkspace(p),p);
  assert.equal(C.workspaceDisplay(p,'in').width,20);
  for(const size of [[0,100],[-1,100],[Infinity,100],[8001,50],[8000,8000]])assert.throws(()=>C.workspaceSize(...size));
  assert.throws(()=>C.normalizeWorkspace({...p,x:Infinity}));assert.throws(()=>C.normalizeWorkspace({...p,unit:'bad'}));
});
test('PDF estático: páginas, dimensiones y tabla de offsets binarios',()=>{
  const jpeg=new Uint8Array([255,216,255,217]),page={width:816,height:1056,imageWidth:816,imageHeight:1056,jpeg};
  const pdf=C.rasterPDF([page,{...page,width:1920,height:1080}]),s=Buffer.from(pdf).toString('latin1');
  assert.match(s,/^%PDF-1\.4/);assert.match(s,/\/Count 2/);assert.match(s,/\/MediaBox \[0 0 612 792\]/);assert.match(s,/\/MediaBox \[0 0 1440 810\]/);
  const xref=Number(/startxref\n(\d+)/.exec(s)[1]);assert.equal(s.slice(xref,xref+4),'xref');
  const lines=s.slice(xref).split('\n');for(let i=1;i<9;i++)assert.equal(s.slice(Number(lines[i+2].slice(0,10)),Number(lines[i+2].slice(0,10))+String(i).length+6),i+' 0 obj');
  assert.throws(()=>C.rasterPDF([]));assert.throws(()=>C.rasterPDF([{...page,jpeg:new Uint8Array([1,2,3,4])}]));
});
