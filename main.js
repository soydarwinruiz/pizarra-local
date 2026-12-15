// Trazo — envoltorio de escritorio (Electron)
const {app, BrowserWindow, Menu, shell, dialog, ipcMain} = require('electron');
const path = require('path');
const {pathToFileURL}=require('node:url');
const {createLanService}=require('./lan.js');
const {createLocalAI}=require('./local-ai.js');
const {sharedRoot}=require('./nucleo-ia');
const {createUpdater}=require('./updater.js');
const fs=require('node:fs');
// Preserve the exact data/profile identity of installed Pizarra Local versions.
const legacyData=path.join(app.getPath('appData'),'Pizarra Local');
const alternateData=path.join(app.getPath('appData'),'pizarra-local');
const profile=fs.existsSync(legacyData)?legacyData:fs.existsSync(alternateData)?alternateData:legacyData;
fs.mkdirSync(profile,{recursive:true});
app.setPath('userData',profile);
app.setPath('sessionData',profile);
if(process.platform==='win32')app.setAppUserModelId('local.pizarra.app');
const localAI=createLocalAI({configDir:app.getPath('userData'),root:sharedRoot(app.getPath('appData'))});
let aiChoosing=false,aiConfiguring=false,updateChoosing=false;
const portable=!!process.env.PORTABLE_EXECUTABLE_DIR;
let updateTimer=null,installBusy=false;
const updater=createUpdater({
  current:app.getVersion(),portable,supported:app.isPackaged&&process.platform==='win32',
  cacheDir:path.join(app.getPath('userData'),'actualizaciones'),
  // Node fetch: verify explicit HTTPS redirects and official GitHub asset hashes.
  fetchImpl:(...args)=>fetch(...args),
  notify:state=>{if(win&&!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('pizarra-update:state',state);}
});

let win;
const lan=createLanService();
const editorURL=pathToFileURL(path.join(__dirname,'index.html')).href;
function hostOnly(handler){
  return (event,...args)=>{
    if(!win||win.isDestroyed()||event.sender!==win.webContents||event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==editorURL)throw Error('Acceso no autorizado');
    return handler(...args);
  };
}
const lanHandlers={
  interfaces:()=>lan.interfaces(),
  start:(address,notes,title)=>lan.start(address,notes,title),
  stop:id=>lan.stop(id),
  status:id=>lan.status(id),
  publish:(id,data,title)=>lan.publish(id,data,title),
  resolve:(id,noteId)=>lan.resolveNote(id,noteId)
};
for(const [name,handler] of Object.entries(lanHandlers))ipcMain.handle('pizarra-lan:'+name,hostOnly(handler));
const aiHandlers={
  status:()=>localAI.status(),
  choose:async()=>{
    if(aiChoosing||aiConfiguring)throw Error('Ya hay una selección de carpeta en curso');
    aiChoosing=true;
    try{
      const state=await localAI.status();if(state.busy)throw Error('Cancela la generación antes de elegir otra carpeta');
      const hint=path.join(app.getPath('appData'),'Planeador Docente','ia-local');
      const result=await dialog.showOpenDialog(win,{title:'Carpeta con llama.cpp y el modelo GGUF',properties:['openDirectory'],defaultPath:state.folder||(fs.existsSync(hint)?hint:app.getPath('documents'))});
      if(result.canceled||!result.filePaths.length)return null;
      return await localAI.discover(result.filePaths[0]);
    }finally{aiChoosing=false;}
  },
  chooseFile:async(kind)=>{
    if(!['engine','model'].includes(kind))throw Error('Tipo de archivo inválido');
    if(aiChoosing||aiConfiguring)throw Error('Ya hay una selección de archivos en curso');
    aiChoosing=true;
    try{
      const state=await localAI.status();if(state.busy)throw Error('Cancela la generación antes de elegir archivos');
      const base=path.join(app.getPath('appData'),'Planeador Docente','ia-local');
      const hint=kind==='model'?path.join(base,'archivos'):base;
      const existing=kind==='model'?state.modelPath:state.enginePath;
      const result=await dialog.showOpenDialog(win,{title:kind==='model'?'Selecciona el modelo GGUF':'Selecciona llama-server',properties:['openFile'],defaultPath:existing||(fs.existsSync(hint)?hint:app.getPath('documents')),filters:kind==='model'?[{name:'Modelo GGUF',extensions:['gguf']}]:process.platform==='win32'?[{name:'Ejecutable llama-server',extensions:['exe']}]:[{name:'Archivos',extensions:['*']}]});
      if(result.canceled||!result.filePaths.length)return null;
      return await localAI.chooseFile(kind,result.filePaths[0]);
    }finally{aiChoosing=false;}
  },
  findExisting:async()=>{
    if(aiChoosing||aiConfiguring)throw Error('Ya hay una búsqueda en curso');
    aiChoosing=true;
    try{
      const hint=path.join(app.getPath('appData'),'Planeador Docente','ia-local');
      if(!fs.existsSync(hint))throw Error('No se encontró la carpeta habitual. Selecciona el motor y el modelo manualmente.');
      return await localAI.discover(hint);
    }finally{aiChoosing=false;}
  },
  configure:async(engineIndex,modelIndex)=>{
    if(aiChoosing||aiConfiguring)throw Error('Ya hay una selección de carpeta en curso');
    aiConfiguring=true;
    try{
      const cfg=localAI.selection(engineIndex,modelIndex);
      const answer=await dialog.showMessageBox(win,{type:'warning',buttons:['Cancelar','Autorizar motor y modelo'],defaultId:0,cancelId:0,message:'¿Confiar en este motor local?',detail:'La pizarra ejecutará este programa instalado en tu equipo. Autoriza únicamente archivos obtenidos de una fuente de confianza.\nMotor: '+cfg.engine.file+'\nModelo: '+cfg.model.file+'\nNo se copiarán ni se modificarán los archivos.'});
      if(answer.response!==1)return null;
      return await localAI.configure(cfg);
    }finally{aiConfiguring=false;}
  },
  generate:(mode,topic)=>{if(aiChoosing||aiConfiguring)throw Error('Termina la configuración de IA primero');return localAI.generate(mode,topic);},
  cancel:()=>localAI.cancel(),
  stop:()=>localAI.stop()
};
for(const [name,handler] of Object.entries(aiHandlers))ipcMain.handle('pizarra-ai:'+name,hostOnly(handler));
const updateHandlers={
  info:()=>updater.info(),
  check:()=>updater.check(),
  download:()=>updater.download(),
  cancel:()=>updater.cancel(),
  page:()=>shell.openExternal(updater.page),
  browserDownload:async()=>{
    const url=updater.downloadUrl();
    if(!url)throw Error('Busca una actualización disponible primero');
    await shell.openExternal(url);return {ok:true};
  },
  importLocal:async()=>{
    if(updateChoosing)throw Error('Ya hay una selección de archivo en curso');
    updateChoosing=true;
    try{
      if(!updater.downloadUrl())throw Error('Busca una actualización disponible primero');
      const result=await dialog.showOpenDialog(win,{title:'Seleccionar instalador descargado de GitHub para verificar',properties:['openFile'],defaultPath:app.getPath('downloads'),filters:[{name:'Ejecutable Windows',extensions:['exe']}]});
      if(result.canceled||!result.filePaths.length)return null;
      return await updater.importLocal(result.filePaths[0]);
    }finally{updateChoosing=false;}
  },
  install:async()=>{
    if(installBusy||portable)throw Error('Esta operación no está disponible en modo portable');
    installBusy=true;
    try{
      const {asset,file}=await updater.verified();
      const result=await dialog.showMessageBox(win,{type:'question',buttons:['Ahora no','Instalar y cerrar Pizarra'],defaultId:0,cancelId:0,message:'Instalar Trazo '+asset.version+'?',detail:'El archivo coincide con el tamaño y SHA-256 publicados en el repositorio oficial. Pizarra guardará el tablero y cerrará la sala Wi-Fi. El instalador puede mostrar una advertencia de Windows porque no tiene firma de código.'});
      if(result.response!==1)return {ok:false,cancelled:true};
      if(!await win.webContents.executeJavaScript('typeof prepareClose === "function" && prepareClose()'))throw Error('No se pudo confirmar el guardado. Exporta una copia antes de volver a intentar.');
      await localAI.stop();await lan.stop();
      const verified=await updater.verified();
      const error=await shell.openPath(verified.file);if(error)throw Error(error);
      app.quit();return {ok:true};
    }finally{installBusy=false;}
  },
  savePortable:async()=>{
    if(!portable||installBusy)throw Error('Esta operación requiere la versión portable');
    installBusy=true;
    try{
      const {asset,file}=await updater.verified();
      const choice=await dialog.showSaveDialog(win,{title:'Guardar nueva versión portable',defaultPath:path.join(process.env.PORTABLE_EXECUTABLE_DIR||app.getPath('downloads'),asset.name),filters:[{name:'Aplicación Windows',extensions:['exe']}]});
      if(choice.canceled||!choice.filePath)return {ok:false,cancelled:true};
      const verified=await updater.verified();
      await fs.promises.copyFile(verified.file,choice.filePath,fs.constants.COPYFILE_EXCL);
      shell.showItemInFolder(choice.filePath);return {ok:true};
    }finally{installBusy=false;}
  }
};
for(const [name,handler] of Object.entries(updateHandlers))ipcMain.handle('pizarra-update:'+name,hostOnly(handler));



function run(js) {
  const homeSafe=["newBoard()","showHome()","exportLibrary()","openUpdatePanel(true)","changeAppDisplayName()","showHelp()","showAppAbout()","document.getElementById('fileJson').click()","document.getElementById('themeBtn').click()"];
  const guarded=homeSafe.includes(js)?js:'if(typeof homeVisible==="function"&&homeVisible()){toast("Abre un proyecto para usar esta herramienta");}else{'+js+'}';
  if (win && !win.isDestroyed()) win.webContents.executeJavaScript(guarded).catch(() => {});
}
// Los atajos de edición los gestiona la propia página (registerAccelerator: false);
// el menú solo los muestra. Si el foco está en un campo de texto se usa la acción nativa; si no, la de la pizarra.
const typing = "(document.activeElement && (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.isContentEditable))";

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 500,
    title: 'Trazo',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#f2f2f2',
    show: false,
    webPreferences: {contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload:path.join(__dirname,'preload.js')}
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'index.html'));
  const endLan=()=>lan.stop().catch(()=>{});
  win.webContents.on('render-process-gone',()=>{endLan();localAI.stop().catch(()=>{});});
  win.webContents.on('did-start-navigation',(_event,url,isInPlace,isMainFrame)=>{if(isMainFrame&&!isInPlace)endLan();});
  win.on('closed',()=>{endLan();localAI.stop().catch(()=>{});clearInterval(updateTimer);updateTimer=null;});
  if(app.isPackaged&&process.platform==='win32'){
    win.webContents.once('did-finish-load',()=>{setTimeout(()=>{if(win&&!win.isDestroyed())updater.check();},4000);});
    clearInterval(updateTimer);updateTimer=setInterval(()=>updater.check(),6*60*60*1000);updateTimer.unref?.();
  }
  let closing=false,allowClose=false;
  win.on('close', async e=>{
    if(allowClose)return;
    e.preventDefault();if(closing)return;closing=true;
    try{
      const ok=await win.webContents.executeJavaScript('typeof prepareClose === "function" && prepareClose()');
      if(!ok){
        const answer=await dialog.showMessageBox(win,{type:'warning',buttons:['Volver a la pizarra','Salir sin confirmar el guardado'],defaultId:0,cancelId:0,message:'No se pudo confirmar el guardado. Puedes volver a intentar o exportar una copia.'});
        if(answer.response!==1)return;
      }
      await localAI.stop();await lan.stop();allowClose=true;win.close();
    }catch(err){
      if(!win.isDestroyed())dialog.showMessageBox(win,{type:'error',message:'No se pudo confirmar el guardado.',detail:String(err.message||err)});
    }finally{closing=false;}
  });

  // Enlaces externos en el navegador del sistema; ventanas en blanco (imprimir/PDF) dentro de la app.
  win.webContents.setWindowOpenHandler(({url}) => {
    if (/^https?:|^mailto:/i.test(url)) { shell.openExternal(url); return {action: 'deny'}; }
    if (url !== 'about:blank') return {action: 'deny'};
    return {action: 'allow', overrideBrowserWindowOptions: {width: 1000, height: 800, autoHideMenuBar: true, webPreferences:{nodeIntegration:false, contextIsolation:true, sandbox:true}}};
  });
  // Nunca navegar fuera de la pizarra (p. ej. al soltar un archivo fuera del lienzo).
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); }
  });
  // Pedir siempre dónde guardar las exportaciones.
  win.webContents.session.on('will-download', (e, item) => {
    const p = dialog.showSaveDialogSync(win, {defaultPath: item.getFilename()});
    if (p) item.setSavePath(p); else item.cancel();
  });
}

const isMac = process.platform === 'darwin';
const template = [
  ...(isMac ? [{role: 'appMenu', label: 'Trazo'}] : []),
  {
    label: 'Archivo',
    submenu: [
      {label: 'Nuevo tablero…', accelerator: 'CmdOrCtrl+N', click: () => run('newBoard()')},
      {label: 'Inicio de proyectos', accelerator: 'CmdOrCtrl+O', click: () => run('showHome()')},
      {label: 'Biblioteca lateral', click: () => run("document.getElementById('sidebar').classList.add('open'); renderBoardList()")},
      {type: 'separator'},
      {label: 'Importar tablero (.json)…', click: () => run("document.getElementById('fileJson').click()")},
      {label: 'Guardar copia (.json)…', click: () => run('exportJSON()')},
      {label: 'Copia completa de biblioteca…', click: () => run('exportLibrary()')},
      {label: 'Historial de versiones', click: () => run('showVersions()')},
      {type: 'separator'},
      {label: 'Exportar como PNG…', click: () => run('exportPNG(false)')},
      {label: 'Exportar selección como PNG…', click: () => run('exportPNG(true)')},
      {label: 'Exportar como SVG…', click: () => run('exportSVG()')},
      {label: 'Exportar PDF estático…', click: () => run('exportStaticPDF(false)')},
      {label: 'PDF: una página por marco…', click: () => run('exportStaticPDF(true)')},
      {label: 'Imprimir…', accelerator: 'CmdOrCtrl+P', click: () => run('printPDF()')},
      {type: 'separator'},
      {label: 'Insertar imagen…', click: () => run("document.getElementById('fileImg').click()")},
      {type: 'separator'},
      isMac ? {role: 'close', label: 'Cerrar ventana'} : {role: 'quit', label: 'Salir'}
    ]
  },
  {
    label: 'Editar',
    submenu: [
      {label: 'Deshacer', accelerator: 'CmdOrCtrl+Z', registerAccelerator: false, click: () => run(`${typing} ? document.execCommand('undo') : undo()`)},
      {label: 'Rehacer', accelerator: 'CmdOrCtrl+Shift+Z', registerAccelerator: false, click: () => run(`${typing} ? document.execCommand('redo') : redo()`)},
      {type: 'separator'},
      {role: 'cut', label: 'Cortar'},
      {role: 'copy', label: 'Copiar'},
      {role: 'paste', label: 'Pegar'},
      {label: 'Duplicar', accelerator: 'CmdOrCtrl+D', registerAccelerator: false, click: () => run('duplicateSelection()')},
      {label: 'Seleccionar todo', accelerator: 'CmdOrCtrl+A', registerAccelerator: false, click: () => run(`${typing} ? document.execCommand('selectAll') : selectAll()`)},
      {type: 'separator'},
      {label: 'Buscar…', accelerator: 'CmdOrCtrl+F', registerAccelerator: false, click: () => run('openSearch()')}
    ]
  },
  {
    label: 'Ver',
    submenu: [
      {label: 'Dimensiones del espacio de trabajo…', click: () => run('showWorkspaceSettings()')},
      {label: 'Ajustar vista al espacio', click: () => run('fitWorkspace()')},
      {label: 'Ver todo', click: () => run('zoomToFit()')},
      {label: 'Zoom 100 %', click: () => run("document.getElementById('zoomPct').onclick()")},
      {label: 'Acercar', click: () => run('zoomAt(innerWidth/2, innerHeight/2, 1.25)')},
      {label: 'Alejar', click: () => run('zoomAt(innerWidth/2, innerHeight/2, 0.8)')},
      {type: 'separator'},
      {label: 'Comentarios', click: () => run("document.getElementById('commentsBtn').click()")},
      {label: 'Sala Wi-Fi…', click: () => run('openLanPanel()')},
      {label: 'Mis plantillas…', click: () => run('showTemplateBank()')},
      {label: 'Núcleo IA compartido…', click: () => run('openTizaPanel()')},
      {label: 'Modo oscuro', click: () => run("document.getElementById('themeBtn').click()")},
      {label: 'Presentar marcos', accelerator: 'F5', click: () => run('present()')},
      {type: 'separator'},
      {role: 'togglefullscreen', label: 'Pantalla completa'}
    ]
  },
  {
    label: 'Ayuda',
    submenu: [
      {label: 'Buscar actualizaciones…', click: () => run('openUpdatePanel(true)')},
      {label: 'Nombre visible de la aplicación…', click: () => run('changeAppDisplayName()')},
      {label: 'Atajos de teclado', click: () => run('showHelp()')},
      {role: 'toggleDevTools', label: 'Herramientas de desarrollo'},
      {type: 'separator'},
      {label: 'Acerca de la aplicación', click: () => run('showAppAbout()')}
    ]
  }
];

// Una sola instancia: si se abre de nuevo, enfocar la ventana existente.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('before-quit',()=>{localAI.cancel();updater.cancel();clearInterval(updateTimer);lan.stop().catch(()=>{});});
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
}
