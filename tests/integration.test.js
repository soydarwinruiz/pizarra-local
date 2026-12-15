const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('scripts válidos e incluidos en el paquete de escritorio',()=>{
  const html=read('index.html');
  const inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  assert.equal(inline.length,2);
  for(const source of [...inline,read('core.js'),read('features.js'),read('main.js')])new vm.Script(source);
  const files=JSON.parse(read('package.json')).build.files;
  for(const name of ['index.html','main.js','core.js','features.js'])assert.ok(files.includes(name),name);
  assert.ok(html.indexOf('src="core.js"')<html.indexOf('src="features.js"'));
  assert.ok(html.indexOf('src="features.js"')<html.lastIndexOf('<script>'));
  for(const id of ['librarySearch','libraryFilter','boardList','versionsBtn','backupAll','restoreAll','layersPanel','layerList','backgroundSelect','teachMenu','settingsBtn','pdfProgress','pdfCancel','fileLibrary'])assert.ok(html.includes('id="'+id+'"'),id);
});
test('el almacenamiento mantiene el nombre de base y migra sin eliminar tableros',()=>{
  const html=read('index.html');
  assert.ok(html.includes("indexedDB.open('pizarra-local',2)"));
  assert.ok(html.includes("!db.objectStoreNames.contains('boards')"));
  assert.ok(!html.includes('deleteObjectStore('));
  assert.ok(html.includes('tx.oncomplete'));
});

test('menú contextual instalado y conectado al gesto, sin impedir arrastrar',()=>{
  const html=read('index.html'),features=read('features.js');
  assert.ok(html.includes('id="contextMenu"'));
  assert.ok(html.includes('openContextMenu(e.clientX,e.clientY)'));
  assert.ok(html.includes('PizarraCore.rightDragStarted'));
  assert.ok(html.includes("e.key==='F10'"));
  assert.ok(features.includes('PizarraCore.contextEntries'));
  assert.ok(features.includes("contextMenu.addEventListener('click'"));
  assert.ok(features.includes("contextMenu.addEventListener('keydown'"));
  const inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  new vm.Script(inline[0]+'\n'+features+'\n'+inline[1]);
});
