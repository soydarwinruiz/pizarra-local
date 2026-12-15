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
  for(const source of [...inline,read('core.js'),read('features.js'),read('advanced.js'),read('main.js'),read('preload.js'),read('lan.js'),read('guest/guest.js'),read('tiza-client.js'),read('local-ai.js'),read('nucleo-ia.js'),read('updater.js'),read('tiza-ui.js')])new vm.Script(source);
  const files=JSON.parse(read('package.json')).build.files;
  for(const name of ['index.html','main.js','core.js','features.js','advanced.js','preload.js','lan.js','guest/**/*','nucleo-ia.js','local-ai.js','updater.js','tiza-ui.js','brand/**/*'])assert.ok(files.includes(name),name);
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

test('la sala está integrada al escritorio y solo comparte con consentimiento',()=>{
  const html=read('index.html'),main=read('main.js'),advanced=read('advanced.js'),preload=read('preload.js');
  for(const id of ['lanBtn','lanPanel','lanInterface','lanStart','lanStop','lanLink','lanNotes','lanNotice'])assert.ok(html.includes('id="'+id+'"'),id);
  assert.ok(html.includes("await stopLanSharing()"));
  assert.ok(main.includes('event.senderFrame.url!==editorURL'));
  assert.ok(main.includes('contextIsolation: true, nodeIntegration: false, sandbox: true'));
  assert.ok(preload.includes("exposeInMainWorld('PizarraLAN'"));
  assert.ok(advanced.includes("confirm('¿Compartir todo el contenido visible"));
  assert.ok(advanced.includes("S.board!==lanOwner"));
  assert.ok(advanced.includes("i=>!i.hidden&&i.type!=='comment'"));
});

test('banco de plantillas independiente y con acceso desde el menú',()=>{
  const html=read('index.html'),advanced=read('advanced.js'),features=read('features.js');
  assert.ok(html.includes('id="templateBankBtn"'));
  assert.ok(html.includes('id="fileTemplate"'));
  assert.ok(html.includes('src="advanced.js"'));
  assert.ok(advanced.includes("indexedDB.open('pizarra-templates',1)"));
  assert.ok(advanced.includes('PizarraCore.instantiateTemplate'));
  const inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  new vm.Script(inline[0]+'\n'+features+'\n'+advanced+'\n'+inline[1]);
});

test('IA y actualizaciones integradas sin acceso al tablero ni URLs arbitrarias',()=>{
  const html=read('index.html'),main=read('main.js'),ui=read('tiza-ui.js'),features=read('features.js'),advanced=read('advanced.js'),preload=read('preload.js');
  for(const id of ['aiTizaBtn','tizaPanel','tizaGenerate','tizaInsert','updateBtn','updatePanel','updateDownload','updateInstall'])assert.ok(html.includes('id="'+id+'"'),id);
  assert.ok(ui.includes('aiApi.generate(mode,topic)'));
  assert.ok(ui.includes('PizarraCore.parseAiResource'));
  assert.ok(ui.includes('PizarraCore.layoutAiResource'));
  assert.ok(main.includes('await updater.verified()'));
  assert.ok(main.includes('prepareClose()'));
  assert.ok(main.includes('updater.check(),6*60*60*1000'));
  assert.ok(preload.includes("exposeInMainWorld('PizarraAI'"));
  assert.ok(preload.includes("exposeInMainWorld('PizarraUpdates'"));
  const inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  new vm.Script(inline[0]+'\n'+features+'\n'+advanced+'\n'+ui+'\n'+inline[1]);
});

test('Núcleo compartido con selección nativa y nombre visible compatible con actualizaciones',()=>{
  const html=read('index.html'),main=read('main.js'),ui=read('tiza-ui.js'),local=read('local-ai.js'),pkg=JSON.parse(read('package.json'));
  for(const id of ['localAiBrowse','localAiConfig','localAiEngine','localAiModel','localAiApply','localAiStop'])assert.ok(html.includes('id="'+id+'"'),id);
  assert.ok(main.includes("require('./local-ai.js')"));
  assert.ok(!main.includes('createTizaClient'));
  assert.ok(main.includes("properties:['openDirectory']"));
  assert.ok(main.includes('Autorizar motor y modelo'));
  const nucleo=read('nucleo-ia.js');
  assert.ok(main.includes("sharedRoot(app.getPath('appData'))"));
  assert.ok(local.includes('nucleo.chat(selection,'));
  assert.ok(!local.includes('spawnImpl('));
  assert.ok(nucleo.includes("'--host',HOST"));
  assert.ok(nucleo.includes('shell:false'));
  assert.ok(main.includes('updater.importLocal('));assert.ok(main.includes('updater.downloadUrl()'));
  assert.ok(html.includes('id="updateBrowser"'));assert.ok(html.includes('id="updateImport"'));
  assert.ok(ui.includes("updateAction('importLocal')"));
  assert.ok(ui.includes('pizarra-display-name'));
  assert.equal(pkg.build.appId,'local.pizarra.app');
  assert.equal(pkg.productName,'Trazo');
});

test('selector manual de GGUF y detección de instalación conocida',()=>{
  const html=read('index.html'),main=read('main.js'),ui=read('tiza-ui.js'),pre=read('preload.js');
  for(const id of ['localAiFind','localAiPickEngine','localAiPickModel','localAiDiagnostic','localAiEnginePath','localAiModelPath'])assert.ok(html.includes('id="'+id+'"'),id);
  assert.ok(main.includes("properties:['openFile']"));assert.ok(main.includes("extensions:['gguf']"));
  assert.ok(ui.includes("aiApi.chooseFile('model')"));
  assert.ok(pre.includes("pizarra-ai:findExisting"));
});

test('identidad Trazo completa, perfil anterior y actualizaciones de transición',()=>{
  const pkg=JSON.parse(read('package.json')),html=read('index.html'),main=read('main.js'),guest=read('guest/index.html'),workflow=read('.github/workflows/build.yml');
  assert.equal(pkg.productName,'Trazo');assert.equal(pkg.build.productName,'Trazo');assert.equal(pkg.build.nsis.shortcutName,'Trazo');
  assert.equal(pkg.build.appId,'local.pizarra.app');
  assert.ok(main.includes("app.setPath('userData',profile)"));
  assert.ok(main.includes("app.setPath('sessionData',profile)"));
  assert.ok(main.includes("path.join(app.getPath('appData'),'Pizarra Local')"));
  assert.ok(main.indexOf("app.setPath('userData',profile)")<main.indexOf('createLocalAI({configDir:'));
  assert.ok(html.includes('id="brandHome"'));assert.ok(html.includes('src="brand/logo.svg"'));assert.ok(guest.includes('src="/logo.svg"'));
  assert.ok(workflow.includes('Pizarra.Local.Setup.$v.exe'));assert.ok(workflow.includes('PizarraLocal-$v-portable.exe'));
  const png=fs.readFileSync(path.join(root,'icon.png'));assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),512);
});

test('barra superior monocroma, agrupada y de una sola fila',()=>{
  const html=read('index.html'),bar=html.slice(html.indexOf('<div id="topRight"'),html.indexOf('<div id="toolbar"'));
  const ids=['undoBtn','redoBtn','searchBtn','workspaceBtn','layersBtn','commentsBtn','teachBtn','timerBtn','presentBtn','lanBtn','aiTizaBtn','exportBtn','themeBtn','updateBtn','settingsBtn','helpBtn'];
  assert.equal((bar.match(/class="toolbar-group"/g)||[]).length,5);
  for(const id of ids){
    const button=bar.match(new RegExp('<button[^>]*id="'+id+'"[^>]*>[\\s\\S]*?<\\/button>'))?.[0];
    assert.ok(button,id);
    assert.match(button,/class="trazo-icon"/);
    assert.match(button,/stroke="currentColor"/);
    assert.match(button,/stroke-width="1\.8"/);
    assert.match(button,/aria-label="/);
    assert.doesNotMatch(button,/[\u{1F300}-\u{1FAFF}]/u);
  }
  assert.ok(html.includes('flex-wrap:nowrap'));
  assert.ok(html.includes('overflow-x:auto'));
  assert.ok(html.includes("$('#timerValue').textContent"));
  assert.ok(!html.includes("b.textContent = '⏱'"));
  assert.ok(html.includes("$('#themeBtn').setAttribute('aria-pressed'"));
});

test('espacio configurable se guarda, restaura y exporta sin perder objetos',()=>{
  const h=read('index.html'),f=read('features.js'),m=read('main.js');
  assert.ok(h.includes('id="workspaceBtn"'));assert.ok(h.includes('workspace:workspaceRect()'));
  assert.ok(h.includes('workspace:PizarraCore.normalizeWorkspace(d.workspace)'));
  assert.ok(f.includes('out.workspace=PizarraCore.normalizeWorkspace(b.workspace)'));
  assert.ok(f.includes('owner.workspace=PizarraCore.placeWorkspace'));
  assert.ok(h.includes('const scale = page?1:'));
  assert.ok(h.includes('workspaceClip'));assert.ok(f.includes('PizarraCore.rasterPDF(pages)'));
  assert.ok(m.includes("run('exportStaticPDF(false)')"));
});

test('Home comparte biblioteca y no modifica el tablero desde el inicio',()=>{
  const h=read('index.html'),f=read('features.js'),ui=read('tiza-ui.js');
  for(const id of ['projectHome','homeCards','homeNew','homeSearch','homeFolder','homeSort','homeResume','homeUpdates'])assert.ok(h.includes('id="'+id+'"'),id);
  assert.ok(f.includes('async function boardLibraryAction(id,action)'));
  assert.ok(f.includes('const all=await Store.all()'));assert.ok(f.includes('el.inert=on'));
  assert.ok(h.includes('await showHome(false)'));assert.ok(ui.includes("$('#brandHome').onclick=()=>showHome()"));
});
