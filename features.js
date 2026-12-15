/* Biblioteca, preferencias y herramientas de aula. Sin servicios externos. */
'use strict';
let libraryRender = 0, libraryBusy = false, pdfJob = null, presMode = 'pan', presPoint = null;
const checkpointTimes = new Map();
const libraryQuery = () => PizarraCore.normalizeSearch($('#librarySearch').value.trim());
async function renderBoardList() {
  const seq = ++libraryRender, mode = $('#libraryFilter').value, query = libraryQuery();
  try {
    const all = await Store.all();
    if (seq !== libraryRender) return;
    const rows = all.filter(b => {
      if (mode === 'trash') { if (!b.trashedAt) return false; }
      else if (mode === 'archive') { if (b.trashedAt || !b.archivedAt) return false; }
      else if (!PizarraCore.active(b) || (mode === 'favorites' && !b.favorite)) return false;
      return !query || PizarraCore.normalizeSearch([b.name,b.folder,b.tags,(b.items || []).map(i => (i.text || '') + ' ' + (i.title || '')).join(' ')].join(' ')).includes(query);
    }).sort((a,b) => (a.folder || '').localeCompare(b.folder || '') || (b.updated || 0) - (a.updated || 0));
    let folder = null;
    $('#boardList').innerHTML = rows.map(b => {
      const folderLabel = b.folder || 'Sin carpeta';
      const header = folderLabel !== folder ? '<div class="lib-folder">' + esc(folderLabel) + '</div>' : '';
      folder = folderLabel;
      const btn = (act, label, title) => '<button class="tb" data-bact="' + act + '" title="' + title + '" aria-label="' + title + '">' + label + '</button>';
      const actions = mode === 'trash' ? btn('restore','↶','Restaurar') + btn('purge','✕','Eliminar definitivamente') :
        mode === 'archive' ? btn('restore','↶','Desarchivar') + btn('trash','🗑','Enviar a papelera') :
        btn('fav',b.favorite ? '★' : '☆','Favorito') + btn('meta','⋯','Nombre, carpeta y etiquetas') + btn('dup','⧉','Duplicar') + btn('archive','▣','Archivar') + btn('trash','🗑','Enviar a papelera');
      return header + '<div class="brow ' + (S.board?.id === b.id ? 'cur' : '') + '" data-id="' + esc(b.id) + '"><div class="nm"><b>' + esc(b.name || 'Sin título') + '</b><small>' + (b.items || []).length + ' elementos · ' + new Date(b.updated || Date.now()).toLocaleDateString() + '</small></div>' + actions + '</div>';
    }).join('') || '<small>No hay tableros en esta vista.</small>';
  } catch (e) { $('#boardList').textContent = 'Error al leer la biblioteca: ' + e.message; }
}
async function switchAfterArchive(id) {
  if (S.board?.id !== id) return;
  if(typeof cancelTizaGeneration==='function')cancelTizaGeneration(true);
  if(typeof stopLanSharing==='function')await stopLanSharing();
  clearTimeout(saveTimer); saveTimer = null; clearTimeout(viewSaveT);
  S.board = null; S.items = []; S.assets = {}; S.sel.clear(); reindex();
  updateWorkspaceButton();if(homeVisible()){$('#boardName').value='';document.title=appDisplayName()+' · Mis proyectos';requestRender();return;}
  const next = (await Store.all()).filter(PizarraCore.active).sort((a,b) => b.updated-a.updated)[0];
  if (next) await openBoard(next.id); else await newBoard('Nuevo tablero');
}
async function boardLibraryAction(id,action) {
  if(libraryBusy||switchingBoard)return;
  libraryBusy = true;
  try {
    let b = await Store.get(id); if (!b) return;
    if (!action) {
      if (!PizarraCore.active(b)) { toast('Restaura el tablero antes de abrirlo'); return; }
      if (await openBoard(id)) $('#sidebar').classList.remove('open');
      return;
    }
    if (action === 'meta') {
      const name = await askText('Nombre del tablero', b.name); if (name === null) return;
      const folder = await askText('Carpeta (vacío = sin carpeta)', b.folder || ''); if (folder === null) return;
      const tags = await askText('Etiquetas separadas por comas', b.tags || ''); if (tags === null) return;
      if (S.board?.id === id) { if (!await prepareClose()) return; b = S.board; }
      else b = await Store.get(id);
      Object.assign(b, {name: name.trim() || 'Sin título', folder: folder.trim(), tags: tags.trim()});
      if (S.board?.id === id) { $('#boardName').value = b.name; document.title = b.name + ' · ' + appDisplayName(); await saveNow(); } else await Store.put(b);
    } else if (action === 'fav') {
      if (S.board?.id === id) { S.board.favorite = !S.board.favorite; await saveNow(); }
      else { b.favorite = !b.favorite; await Store.put(b); }
    } else if (action === 'dup') {
      if (S.board?.id === id) { if (!await prepareClose()) return; b = S.board; }
      const copy = clone(b); copy.id = uid(); copy.name += ' (copia)'; copy.updated = Date.now(); delete copy.trashedAt; delete copy.archivedAt;
      await Store.put(copy); toast('Tablero duplicado');
    } else if (action === 'archive' || action === 'trash') {
      if (action === 'trash' && !confirm('¿Enviar «' + b.name + '» a la papelera? Puedes restaurarlo.')) return;
      if (S.board?.id === id) { if (!await prepareClose()) return; b = clone(S.board); }
      b[action === 'archive' ? 'archivedAt' : 'trashedAt'] = Date.now();
      await Store.put(b); await switchAfterArchive(id);
      toast(action === 'archive' ? 'Tablero archivado' : 'Tablero en la papelera');
    } else if (action === 'restore') {
      delete b.trashedAt; delete b.archivedAt; b.updated = Date.now(); await Store.put(b);
      $('#libraryFilter').value = 'active'; toast('Tablero restaurado');
    } else if (action === 'purge') {
      if (!b.trashedAt || !confirm('Eliminar definitivamente «' + b.name + '» y sus versiones. ¿Continuar?')) return;
      await Store.purge(id); toast('Eliminado definitivamente');
    }
  } catch (err) { toast('No se completó la operación: ' + err.message); }
  finally { libraryBusy = false; renderBoardList();if(homeVisible())renderHome(); }
}
$('#boardList').addEventListener('click', e=>{const row=e.target.closest('.brow');if(row)boardLibraryAction(row.dataset.id,e.target.closest('[data-bact]')?.dataset.bact);});
$('#librarySearch').addEventListener('input', renderBoardList);
$('#libraryFilter').addEventListener('change', renderBoardList);
async function exportLibrary() {
  if (!await prepareClose()) return;
  try {
    const boards = await Store.all(), versions = await Store.allVersions();
    download(new Blob([JSON.stringify({app:'pizarra-local-library',version:1,boards,versions,exported:new Date().toISOString()})],{type:'application/json'}),'PizarraLocal-copia-' + new Date().toISOString().slice(0,10) + '.json');
    toast('Copia de biblioteca preparada');
  } catch(e) { toast('No se pudo preparar la copia: ' + e.message); }
}
async function importLibrary(file) {
  try {
    if (file.size > 150 * 1024 * 1024) throw Error('La copia supera 150 MB');
    const d = JSON.parse(await file.text());
    if (d.app !== 'pizarra-local-library' || d.version !== 1 || !Array.isArray(d.boards) || !Array.isArray(d.versions || [])) throw Error('Copia no válida');
    if (d.boards.length > 1000 || (d.versions || []).length > 5000) throw Error('Copia demasiado grande');
    const ids = new Map(), clean = b => {
      validateBoardImport({name:b.name,items:b.items,assets:b.assets,version:1});
      const out = {id:uid(),name:b.name || 'Sin título',items:b.items,assets:b.assets || {},view:null,created:Date.now(),updated:Date.now()};
      for (const k of ['folder','tags','background']) if (typeof b[k] === 'string') out[k] = b[k].slice(0,500);
      for (const k of ['archivedAt','trashedAt']) if (Number.isFinite(b[k]) && b[k]>0) out[k]=b[k];
      out.workspace=PizarraCore.normalizeWorkspace(b.workspace);
      out.favorite=!!b.favorite;
      return out;
    };
    const boards = d.boards.map(b => { if (typeof b.id !== 'string' || ids.has(b.id)) throw Error('Identificador de tablero repetido o inválido'); const c = clean(b); c.name += ' (restaurado)'; ids.set(b.id,c.id); return c; });
    const versions = (d.versions || []).map(v => {
      if (!ids.has(v.boardId) || !v.board) throw Error('Versión sin tablero');
      const board = clean(v.board); board.id = ids.get(v.boardId);
      return {id:uid(),boardId:board.id,label:String(v.label || 'Versión').slice(0,200),created:Number.isFinite(v.created) ? v.created : Date.now(),board};
    });
    if (!confirm('Restaurar ' + boards.length + ' tableros como copias nuevas, sin sobrescribir los actuales?')) return;
    await Store.putBundle(boards,versions);
    toast('Biblioteca restaurada como copias'); renderBoardList();if(homeVisible())renderHome();
  } catch(e) { toast('No se pudo restaurar: ' + e.message); }
}
$('#backupAll').onclick = exportLibrary;
$('#restoreAll').onclick = () => $('#fileLibrary').click();
$('#fileLibrary').onchange = async e => { const f=e.target.files[0]; e.target.value=''; if(f) await importLibrary(f); };
async function checkpoint(board, label, automatic=false) {
  const version = {id:uid(),boardId:board.id,label:label || 'Punto de restauración',created:Date.now(),board:clone(board)};
  await Store.addVersion(version);
  checkpointTimes.set(board.id,Date.now());
  if (!automatic) toast('Punto de restauración guardado');
}
function maybeCheckpoint(board) {
  if (!Store.db) return;
  const now=Date.now(), prev=checkpointTimes.get(board.id) || 0;
  if (now-prev<15*60*1000) return;
  checkpointTimes.set(board.id,now);
  checkpoint(board,'Autoguardado',true).catch(e=>console.warn('No se guardó el punto de restauración',e));
}
async function showVersions() {
  if (!S.board) return;
  if (!await prepareClose()) return;
  const id = S.board.id, list = (await Store.versions(id)).sort((a,b)=>b.created-a.created);
  $('#modal').innerHTML = '<h2>Historial de versiones</h2><p>La restauración crea una copia nueva. Se conservan hasta 8 puntos automáticos y 20 manuales por tablero.</p><div class="btns"><button class="bt" id="makeVersion">Guardar punto ahora</button><button class="bt" id="closeVersions">Cerrar</button></div><hr>' +
    (list.map(v=>'<div class="version-row"><span>'+esc(v.label)+' · '+esc(new Date(v.created).toLocaleString())+'</span><button class="bt" data-version="'+esc(v.id)+'">Restaurar copia</button></div>').join('') || '<p>Aún no hay puntos de restauración.</p>');
  $('#modalBg').classList.add('open');
  $('#closeVersions').onclick=closeModal;
  $('#makeVersion').onclick=async()=>{closeModal();const label=await askText('Nombre del punto de restauración','Versión manual');if(label===null||S.board?.id!==id)return;try{if(await prepareClose()){await checkpoint(S.board,label.trim()||'Versión manual');await showVersions();}}catch(e){toast('No se pudo guardar: '+e.message);}};
  $('#modal').querySelectorAll('[data-version]').forEach(btn=>btn.onclick=async()=>{const v=list.find(x=>x.id===btn.dataset.version);if(!v)return;try{const copy=clone(v.board);copy.id=uid();copy.name+=' (versión restaurada)';copy.updated=Date.now();delete copy.trashedAt;delete copy.archivedAt;await Store.put(copy);closeModal();await openBoard(copy.id);renderBoardList();}catch(e){toast('No se pudo restaurar: '+e.message);}});
}
$('#versionsBtn').onclick=()=>showVersions().catch(e=>toast('Error: '+e.message));

/* Capas: visibilidad individual, bloqueo, nombre y orden. */
function renderLayers() {
  if (!$('#layersPanel').classList.contains('open')) return;
  const query=PizarraCore.normalizeSearch($('#layerSearch').value), items=[...S.items].reverse().filter(i=>PizarraCore.normalizeSearch([i.layerName,i.text,i.title,TYPE_NAMES[typeKey(i)]].join(' ')).includes(query));
  $('#layerList').innerHTML=items.map(i=>'<div class="layer-row '+(S.sel.has(i.id)?'chosen':'')+'" data-layer="'+esc(i.id)+'"><button class="bt layer-name" data-la="select" title="Seleccionar">'+esc(i.layerName || i.title || (i.text || '').slice(0,40) || TYPE_NAMES[typeKey(i)] || i.type)+'</button><button class="bt" data-la="hide" title="Mostrar / ocultar">'+(i.hidden?'○':'◉')+'</button><button class="bt" data-la="lock" title="Bloquear / desbloquear">'+(i.locked?'🔒':'🔓')+'</button><button class="bt" data-la="rename" title="Nombrar">✎</button><button class="bt" data-la="up" title="Subir">↑</button><button class="bt" data-la="down" title="Bajar">↓</button></div>').join('')||'<small>Sin objetos.</small>';
}
$('#layersBtn').onclick=()=>{$('#layersPanel').classList.toggle('open');renderLayers();};
$('#layersClose').onclick=()=>$('#layersPanel').classList.remove('open');
$('#layerSearch').oninput=renderLayers;
$('#layerList').onclick=async e=>{
  const row=e.target.closest('[data-layer]'), btn=e.target.closest('[data-la]');if(!row||!btn)return;
  commitEdit();const it=byId(row.dataset.layer);if(!it)return;
  const act=btn.dataset.la;
  if(act==='select'){if(it.hidden){toast('Muestra primero esta capa');return;}S.sel=new Set([it.id]);updatePanel();requestRender();renderLayers();return;}
  if(act==='rename'){const n=await askText('Nombre de capa',it.layerName||'');if(n!==null&&byId(it.id)===it)mutate(()=>{it.layerName=n.trim();});}
  else if(act==='hide')mutate(()=>{it.hidden=!it.hidden;if(it.hidden)S.sel.delete(it.id);});
  else if(act==='lock')mutate(()=>{it.locked=!it.locked;});
  else if(act==='up'||act==='down')mutate(()=>{const p=S.items.indexOf(it),q=p+(act==='up'?1:-1);if(q>=0&&q<S.items.length)[S.items[p],S.items[q]]=[S.items[q],S.items[p]];});
  renderLayers();
};

/* Preferencias: dispositivos y teclas de herramientas. */
const defaultKeys={select:'v',hand:'h',sticky:'n',text:'t',shape:'r',ellipse:'o',connector:'l',pen:'p',highlighter:'m',eraser:'e',frame:'f',emoji:'s',comment:'c',image:'i',grid:'g'};
let userKeys={...defaultKeys}, inputMode='auto';
try{
  const cfg=JSON.parse(localStorage.getItem('pizarra-controls')||'{}');
  if(['auto','mouse','touchpad'].includes(cfg.mode))inputMode=cfg.mode;
  if(cfg.keys&&Object.keys(defaultKeys).every(k=>/^[a-z0-9]$/.test(cfg.keys[k]))&&new Set(Object.keys(defaultKeys).map(k=>cfg.keys[k])).size===Object.keys(defaultKeys).length)userKeys={...cfg.keys};
}catch{}
function updateShortcutLabels(){
  for(const tool of TOOLS){if(typeof tool!=='object'||!userKeys[tool.id])continue;const b=document.querySelector('[data-tool="'+tool.id+'"]');if(!b)continue;const key=userKeys[tool.id].toUpperCase();b.title=tool.name+' ('+key+')';if(b.querySelector('.kbd'))b.querySelector('.kbd').textContent=key;}
}
function runToolShortcut(k,e){
  const action=Object.keys(defaultKeys).find(a=>userKeys[a]===k);if(!action)return false;
  e.preventDefault();
  if(action==='image')$('#fileImg').click();
  else if(action==='grid')toggleGrid();
  else if(action==='shape'||action==='ellipse'){S.defaults.shape.shape=action==='ellipse'?'ellipse':'rect';setTool('shape');}
  else setTool(action);
  return true;
}
function showControls(){
  $('#modal').innerHTML='<h2>Controles y navegación</h2><label>Dispositivo <select id="inputMode"><option value="auto">Automático (comportamiento clásico)</option><option value="mouse">Mouse: rueda para zoom</option><option value="touchpad">Touchpad: dos dedos para desplazar, Ctrl/pinza para zoom</option></select></label><h3>Atajos de herramientas (una letra o número)</h3><div class="shortcut-grid">'+Object.keys(defaultKeys).map(k=>'<label>'+esc(TYPE_NAMES[k]||({select:'Selección',hand:'Mano',ellipse:'Elipse',image:'Imagen/PDF',grid:'Cuadrícula'}[k]||k))+'<input maxlength="1" data-key="'+k+'" value="'+esc(userKeys[k])+'"></label>').join('')+'</div><div class="btns"><button class="bt on" id="controlsSave">Guardar</button><button class="bt" id="controlsReset">Restablecer</button><button class="bt" id="controlsClose">Cancelar</button></div>';
  $('#inputMode').value=inputMode;$('#modalBg').classList.add('open');
  $('#controlsClose').onclick=closeModal;
  $('#controlsReset').onclick=()=>{$('#inputMode').value='auto';$('#modal').querySelectorAll('[data-key]').forEach(i=>i.value=defaultKeys[i.dataset.key]);};
  $('#controlsSave').onclick=()=>{const keys={};for(const el of $('#modal').querySelectorAll('[data-key]'))keys[el.dataset.key]=el.value.toLowerCase();const vals=Object.values(keys);if(vals.some(k=>!/^[a-z0-9]$/.test(k))||new Set(vals).size!==vals.length){toast('Utiliza teclas únicas de una letra o número');return;}const mode=$('#inputMode').value;try{localStorage.setItem('pizarra-controls',JSON.stringify({mode,keys}));inputMode=mode;userKeys=keys;updateShortcutLabels();closeModal();toast('Controles guardados');}catch(e){toast('No se guardaron los controles: '+e.message);}};
}
$('#settingsBtn').onclick=showControls;
updateShortcutLabels();

/* Fondo del tablero, independiente de los objetos. */
const boardBackgrounds=['dots','grid','ruled','music','plain'];
function drawBoardGrid(W,H,vx,vy,z){
  if(!S.grid)return;
  const style=boardBackgrounds.includes(S.board?.background)?S.board.background:'dots';
  if(style==='plain')return;
  let g=GRID;while(g*z<14)g*=5;
  const x0=((vx% (g*z))+(g*z))%(g*z),y0=((vy%(g*z))+(g*z))%(g*z),step=g*z;
  ctx.save();ctx.fillStyle=ctx.strokeStyle=S.dark?'rgba(255,255,255,.14)':'rgba(0,0,0,.16)';ctx.lineWidth=1;ctx.beginPath();
  if(style==='dots'){for(let x=x0;x<=W;x+=step)for(let y=y0;y<=H;y+=step)ctx.rect(x-.6,y-.6,1.2,1.2);ctx.fill();}
  else if(style==='music'){const space=step*.65,period=space*8,base=((vy%period)+period)%period;for(let y=base-period;y<H;y+=period)for(let i=0;i<5;i++){ctx.moveTo(0,y+i*space);ctx.lineTo(W,y+i*space);}ctx.stroke();}
  else{for(let y=y0;y<=H;y+=step){ctx.moveTo(0,y);ctx.lineTo(W,y);}if(style==='grid')for(let x=x0;x<=W;x+=step){ctx.moveTo(x,0);ctx.lineTo(x,H);}ctx.stroke();}
  ctx.restore();
}
$('#backgroundSelect').onchange=()=>{if(!S.board)return;S.board.background=$('#backgroundSelect').value;S.grid=true;$('#gridBtn').classList.add('active');savePrefs();scheduleSave();requestRender();};

/* Recursos editables: se crean con los objetos de la pizarra. */
function insertClassroom(kind){
  if(!S.board)return;
  const items=[], center=viewCenter();
  const shape=(x,y,w,h,text='',fill='#fff',s='rect',stroke='#374151')=>{const i=mk('shape',{x,y,w,h,shape:s,text,fill,stroke,strokeWidth:2,fontSize:18});items.push(i);return i;};
  const text=(x,y,t,w=180,size=16)=>{const i=mk('text',{x,y,w,text:t,fontSize:size,color:'#263244',align:'center'});items.push(i);return i;};
  const line=(x,y,X,Y,arrow=false,stroke='#64748b')=>items.push(mk('connector',{from:{x,y},to:{x:X,y:Y},style:'straight',startArrow:false,endArrow:arrow,stroke,strokeWidth:2}));
  if(kind==='table'){
    const rows=Number($('#tableRows').value),cols=Number($('#tableCols').value);
    if(!Number.isInteger(rows)||!Number.isInteger(cols)||rows<1||rows>15||cols<1||cols>12){toast('Máximo 15 filas y 12 columnas');return;}
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)shape(c*145,r*66,145,66,r===0?'Encabezado '+(c+1):'',r===0?'#dce8ff':'#fff');
  }else if(kind==='cartesian'){
    shape(0,0,420,420,'','#fff','rect','#94a3b8');
    for(let x=10;x<=410;x+=40)line(x,10,x,410,false,'#dbe4ee');
    for(let y=10;y<=410;y+=40)line(10,y,410,y,false,'#dbe4ee');
    line(10,210,415,210,true,'#1e293b');line(210,410,210,5,true,'#1e293b');
    for(let n=-4;n<=4;n++){if(n!==0){text(195+n*40,215,String(n),30,11);text(170,199-n*40,String(n),35,11);}}
    text(390,218,'x',24,14);text(215,0,'y',24,14);text(0,-42,'Plano cartesiano',420,22);
  }else if(kind==='ruler'){
    shape(0,0,520,85,'','#fff4ca');
    for(let j=0;j<=50;j++){const x=10+j*10;line(x,6,x,j%5===0?39:22,false,'#475569');if(j%5===0)text(x-14,42,String(j/5),28,12);}
    text(0,-38,'Regla de unidades del tablero (no escala física)',520,18);
  }else if(kind==='protractor'){
    const cx=210,cy=220,r=190;
    for(let deg=0;deg<180;deg+=3){const a=Math.PI*deg/180,b=Math.PI*(deg+3)/180;line(cx+r*Math.cos(a),cy-r*Math.sin(a),cx+r*Math.cos(b),cy-r*Math.sin(b));}
    line(20,220,400,220,false,'#1e293b');
    for(let deg=0;deg<=180;deg+=10){const a=Math.PI*deg/180;line(cx+r*Math.cos(a),cy-r*Math.sin(a),cx+(r-14)*Math.cos(a),cy-(r-14)*Math.sin(a));if(deg%30===0)text(cx+(r-35)*Math.cos(a)-17,cy-(r-35)*Math.sin(a)-9,String(deg)+'°',34,11);}
    shape(cx-4,cy-4,8,8,'','#263244','ellipse');text(0,-10,'Transportador (modelo editable)',420,18);
  }else if(kind==='fractions'){
    for(let r=0;r<4;r++){const n=r+2;for(let c=0;c<n;c++)shape(c*360/n,r*64,360/n,53,'1/'+n,c%2===0?'#dce8ff':'#fff6cc');}
    text(0,-40,'Fracciones equivalentes',360,22);
  }else if(kind==='lesson'){
    const f=mk('frame',{x:0,y:0,w:1000,h:640,title:'Clase · Tema',fill:'#fff'});items.push(f);
    text(50,45,'Objetivo de aprendizaje',900,32);
    shape(50,115,275,450,'Inicio','#dce8ff');shape(360,115,275,450,'Desarrollo','#fff4c4');shape(670,115,275,450,'Cierre y evaluación','#d9f0d6');
  }else if(kind==='science'){
    shape(0,0,240,85,'Pregunta','#dce8ff','round');shape(0,145,240,85,'Hipótesis','#fff4ca','round');shape(0,290,240,85,'Experimento','#d9f0d6','round');shape(0,435,240,85,'Conclusión','#e8ddff','round');
    for(let i=0;i<3;i++)line(120,i*145+85,120,(i+1)*145,true);
  }else return;
  const b=unionBounds(items.map(bounds)); const dx=center.x-b.x-b.w/2,dy=center.y-b.y-b.h/2;
  mutate(()=>{const copies=cloneItems(items,dx,dy);addItems(copies);S.sel=new Set(copies.map(i=>i.id));});setTool('select');zoomToSelection();closeMenus();
}
$('#teachBtn').onclick=e=>openMenu('#teachMenu',e.currentTarget);
$('#teachMenu').onclick=e=>{const b=e.target.closest('[data-lesson]');if(b)insertClassroom(b.dataset.lesson);};

/* Puntero láser y foco visual durante la exposición. La tinta queda en el tablero. */
function setPresentationMode(mode){
  presMode=mode;presPoint=null;
  for(const b of $('#presUI').querySelectorAll('[data-pres]'))b.classList.toggle('active',b.dataset.pres===mode);
  canvas.style.cursor=mode==='ink'?'crosshair':mode==='pan'?'grab':'none';requestRender();
}
$('#presUI').addEventListener('click',e=>{const b=e.target.closest('[data-pres]');if(b&&S.presenting)setPresentationMode(b.dataset.pres);});
function drawPresentationOverlay(){
  if(!S.presenting||!presPoint||!['laser','spotlight'].includes(presMode))return;
  ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);
  if(presMode==='laser'){ctx.fillStyle='#f43f5e';ctx.shadowColor='#f43f5e';ctx.shadowBlur=10;ctx.beginPath();ctx.arc(presPoint.x,presPoint.y,5,0,Math.PI*2);ctx.fill();}
  else{ctx.fillStyle='rgba(0,0,0,.62)';ctx.beginPath();ctx.rect(0,0,innerWidth,innerHeight);ctx.arc(presPoint.x,presPoint.y,Math.min(150,innerWidth/5),0,Math.PI*2);ctx.fill('evenodd');}
  ctx.restore();
}


/* Menú contextual: clic derecho sin arrastre. Opera sobre el mismo motor de
   edición, historial, selección y guardado que las demás herramientas. */
const contextMenu=$('#contextMenu');
let contextTarget=null;
function focusCanvas(){canvas.focus({preventScroll:true});}
function closeContextMenu(restoreFocus=false){
  contextMenu.classList.remove('open');contextTarget=null;
  if(restoreFocus)focusCanvas();
}
function contextClipboardAvailable(){return !!(navigator.clipboard?.read||navigator.clipboard?.readText);}
function openContextFromKeyboard(){
  const list=selectedItems(),b=list.length?unionBounds(list.map(bounds)):null;
  const p=b?toScreen(b.x+b.w/2,b.y+b.h/2):{x:innerWidth/2,y:innerHeight/2};
  openContextMenu(clamp(p.x,8,innerWidth-8),clamp(p.y,8,innerHeight-8),true);
}
function openContextMenu(x,y,keepSelection=false){
  if(!S.board||switchingBoard||libraryBusy||$('#modalBg').classList.contains('open'))return;
  closeMenus();commitEdit();
  const at=toWorld(x,y);
  const target=S.presenting||S.crop?null:hitItem(at);
  if(!S.presenting&&!S.crop){
    S.painter=false;setToolQuiet('select');
    if(!keepSelection){if(target&&!S.sel.has(target.id))S.sel=expandGroups([target.id]);else if(!target)S.sel.clear();}
    updatePanel();requestRender();
  }
  const list=selectedItems(),presentation=!!S.presenting;
  const groups=PizarraCore.contextEntries(list,{
    presentation,crop:!!S.crop,firstFrame:S.presenting?.i===0,lastFrame:!!S.presenting&&S.presenting.i===S.presenting.frames.length-1,
    clip:!!clip,systemClipboard:contextClipboardAvailable(),undo:!!undoStack.length,redo:!!redoStack.length,
    hasItems:S.items.some(i=>!i.hidden),grid:S.grid,style:!!styleClip
  });
  contextTarget={board:S.board,at,anchorId:target?.id||null};
  const title=presentation?'Presentación':S.crop?'Recortar imagen':list.length>1?list.length+' elementos seleccionados':list.length===1?(TYPE_NAMES[typeKey(list[0])]||'Objeto'):'Lienzo';
  const heading=document.createElement('div');heading.className='ctx-title';heading.textContent=title;
  contextMenu.replaceChildren(heading);
  const frag=document.createDocumentFragment();
  for(const section of groups){
    const g=document.createElement('div');g.className='ctx-group';g.textContent=section.label;g.setAttribute('role','presentation');frag.append(g);
    for(const a of section.entries){
      const b=document.createElement('button');b.type='button';b.className='mi'+(a.id==='del'?' ctx-danger':'');b.dataset.contextAction=a.id;b.disabled=a.disabled;b.setAttribute('role','menuitem');
      const label=document.createElement('span');label.textContent=a.label;b.append(label);
      if(a.key){const k=document.createElement('span');k.className='ctx-key';k.textContent=a.key;b.append(k);}
      frag.append(b);
    }
  }
  contextMenu.append(frag);contextMenu.classList.add('open');contextMenu.scrollTop=0;
  contextMenu.style.right='auto';contextMenu.style.bottom='auto';
  contextMenu.style.left=Math.max(8,Math.min(x,innerWidth-contextMenu.offsetWidth-8))+'px';
  contextMenu.style.top=Math.max(8,Math.min(y,innerHeight-contextMenu.offsetHeight-8))+'px';
  const first=contextMenu.querySelector('button:not(:disabled)');if(first)first.focus({preventScroll:true});
}
function contextCopy(cut=false){
  if(cut&&selectedItems().some(i=>i.locked))return;
  const text=doCopy();if(text===null)return;
  // Keep the complete editable object data in the internal clipboard, even
  // when a browser denies access to its system clipboard.
  try{navigator.clipboard?.writeText?.(text)?.catch(()=>{});}catch{}
  if(cut)deleteSelection();
  toast(cut?'Cortado':'Copiado');
}
async function contextPaste(at,owner){
  if(!owner||S.board!==owner)return;
  const cb=navigator.clipboard;
  let text=null,readOk=false;
  try{
    if(cb?.read){
      const data=await cb.read();
      if(S.board!==owner)return;
      for(const item of data){
        const type=item.types.find(t=>t.startsWith('image/'));
        if(type){
          const blob=await item.getType(type);
          if(S.board!==owner)return;
          addImageFile(blob,at);return;
        }
      }
      for(const item of data)if(item.types.includes('text/plain')){
        text=await (await item.getType('text/plain')).text();break;
      }
      readOk=true;
    }
  }catch{}
  if(!readOk&&cb?.readText)try{text=await cb.readText();readOk=true;}catch{}
  if(S.board!==owner)return;
  if(clip&&(!readOk||text===clip.text)){pasteClip(at);toast('Objetos pegados');return;}
  if(readOk&&text?.trim()){pasteTextAt(text,at);toast('Texto pegado');return;}
  if(readOk&&!text&&clip){pasteClip(at);return;}
  toast('No se pudo leer el portapapeles. Usa Ctrl+V para pegar.');
}
function insertContextObject(kind,at){
  const p={x:at.x,y:at.y};if(S.snap){p.x=Math.round(p.x/GRID)*GRID;p.y=Math.round(p.y/GRID)*GRID;}
  const before=snapshot();
  const props=kind==='sticky'?{x:p.x-100,y:p.y-100}:kind==='text'?{x:p.x,y:p.y-16}:kind==='frame'?{x:p.x-400,y:p.y-300,w:800,h:600,title:'Marco '+(S.items.filter(i=>i.type==='frame').length+1)}:{x:p.x-80,y:p.y-55,w:160,h:110,shape:'rect',text:''};
  const it=mk(kind,props);setToolQuiet('select');addItems([it]);S.sel=new Set([it.id]);updatePanel();requestRender();
  if(kind==='text'||kind==='sticky')startEdit(it,before);
  else{pushUndo(before);changed();}
}
function contextComment(at,anchorId){
  const before=snapshot(),anchor=byId(anchorId);
  const it={id:uid(),type:'comment',x:at.x,y:at.y,thread:[],resolved:false};
  if(anchor&&anchor.type!=='comment')it.on=anchor.id;
  if(!S.showComments){S.showComments=true;$('#clShow').checked=true;}
  addItems([it]);S.sel=new Set([it.id]);setToolQuiet('select');requestRender();openCommentPop(it.id,{isNew:true,before});
}
function contextHide(){
  const list=selectedItems();if(!list.length)return;
  mutate(()=>{for(const it of list){it.hidden=true;S.sel.delete(it.id);}});
  toast('Oculto. Puedes mostrarlo de nuevo desde Capas.');
}
function contextConnector(action){
  const it=selectedItems()[0];if(!it||it.type!=='connector'||it.locked)return;
  mutate(()=>{if(action==='reverse'){[it.from,it.to]=[it.to,it.from];}
    else it.style=action;});
}
contextMenu.addEventListener('contextmenu',e=>e.preventDefault());
contextMenu.addEventListener('click',async e=>{
  const b=e.target.closest('[data-context-action]'),target=contextTarget;
  if(!b||b.disabled||!target)return;
  const a=b.dataset.contextAction;closeContextMenu(true);
  if(S.board!==target.board)return;
  try{
    const sel=selectedItems(),one=sel[0];
    switch(a){
      case 'copy':contextCopy();break;
      case 'cut':contextCopy(true);break;
      case 'paste':await contextPaste(target.at,target.board);break;
      case 'undo':undo();break;case 'redo':redo();break;case 'all':selectAll();break;
      case 'edit':startEdit(one);break;
      case 'openComment':if(one?.type==='comment')openCommentPop(one.id);break;
      case 'newSticky':insertContextObject('sticky',target.at);break;
      case 'newText':insertContextObject('text',target.at);break;
      case 'newShape':insertContextObject('shape',target.at);break;
      case 'newFrame':insertContextObject('frame',target.at);break;
      case 'newComment':contextComment(target.at,target.anchorId);break;
      case 'insertFile':$('#fileImg').click();break;
      case 'fit':zoomToFit();break;case 'zoom100':$('#zoomPct').onclick();break;
      case 'grid':toggleGrid();break;
      case 'layers':$('#layersPanel').classList.add('open');renderLayers();break;
      case 'save':commitEdit();if(await saveNow())toast('Guardado');break;
      case 'exportBoard':exportPNG(false);break;
      case 'hide':contextHide();break;
      case 'straight':case 'elbow':case 'curved':case 'reverse':contextConnector(a);break;
      case 'cropApply':applyCrop();break;case 'cropCancel':endCrop();break;case 'cropReset':$('#cropReset').onclick();break;
      case 'prev':if(S.presenting)goFrame(S.presenting.i-1);break;
      case 'next':if(S.presenting)goFrame(S.presenting.i+1);break;
      case 'laser':case 'spotlight':case 'ink':if(S.presenting)setPresentationMode(a);break;
      case 'hand':if(S.presenting)setPresentationMode('pan');break;
      case 'exit':if(S.presenting)exitPresent();break;
      case 'dup':case 'del':case 'lock':case 'front':case 'back':case 'group':case 'ungroup':
      case 'rot90':case 'rotm90':case 'rot0':case 'alignL':case 'alignC':case 'alignR':case 'alignT':case 'alignM':case 'alignB':case 'distH':case 'distV':
      case 'crop':case 'uncrop':case 'natsize':case 'copystyle':case 'pastestyle':case 'zoomsel':case 'pngsel':doAction(a);break;
    }
  }catch(err){toast('No se completó la acción: '+(err.message||err));}
});
contextMenu.addEventListener('keydown',e=>{
  const buttons=[...contextMenu.querySelectorAll('button:not(:disabled)')];
  if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();e.stopPropagation();closeContextMenu(true);return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();
  if(!buttons.length)return;
  const i=buttons.indexOf(document.activeElement),next=e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
  buttons[next].focus();
});
window.addEventListener('resize',()=>closeContextMenu());
window.addEventListener('blur',()=>closeContextMenu());


/* Espacio de trabajo: una mesa delimitada, no un objeto del tablero. */
function workspaceRect(){
  try{return PizarraCore.normalizeWorkspace(S.board?.workspace);}catch{return null;}
}
function updateWorkspaceButton(){
  const b=$('#workspaceBtn'),page=workspaceRect();
  b.classList.toggle('active',!!page);
  b.setAttribute('aria-pressed',String(!!page));
  b.title=page?'Espacio de trabajo · '+page.w+' × '+page.h+' px':'Dimensiones del espacio de trabajo · Infinito';
  b.setAttribute('aria-label',b.title);
}
function drawWorkspaceBase(page,W,H,vx,vy,z){
  const x=vx+page.x*z,y=vy+page.y*z,w=page.w*z,h=page.h*z;
  ctx.save();ctx.fillStyle=S.dark?'#10151f':'#dce2ea';ctx.fillRect(0,0,W,H);
  ctx.fillStyle=S.dark?'#1b1b1f':'#fff';ctx.fillRect(x,y,w,h);
  ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();drawBoardGrid(W,H,vx,vy,z);ctx.restore();
}
function drawWorkspaceEdge(page,W,H,vx,vy,z){
  const x=vx+page.x*z,y=vy+page.y*z,w=page.w*z,h=page.h*z;
  ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.strokeStyle=S.dark?'#a8b4cf':'#64748b';ctx.lineWidth=1;ctx.strokeRect(x,y,w,h);
  if(x<W&&x+w>0&&y>30&&y<H+20){ctx.fillStyle=S.dark?'#bdc9e3':'#475569';ctx.font='12px system-ui';ctx.textBaseline='bottom';ctx.fillText(page.w+' × '+page.h+' px',Math.max(4,x),y-5);}
  ctx.restore();
}
function workspacePrintCSS(page){
  return '@page{size:'+page.w+'px '+page.h+'px;margin:0}html,body{margin:0;padding:0}section{width:'+page.w+'px;height:'+page.h+'px;break-after:page}section:last-child{break-after:auto}img{display:block;width:100%;height:100%;object-fit:contain}';
}
function fitWorkspace(){const p=workspaceRect();if(p)animateView(viewFor(p,95,2));else zoomToFit();}
const WORKSPACE_PRESETS={a3:[297,420,'mm'],a4:[210,297,'mm'],a5:[148,210,'mm'],letter:[8.5,11,'in'],legal:[8.5,14,'in'],wide:[1920,1080,'px'],classic:[1600,1200,'px'],square:[1080,1080,'px']};
function showWorkspaceSettings(){
  if(!S.board||S.presenting||switchingBoard||libraryBusy)return;
  closeMenus();commitEdit();const owner=S.board,previous=workspaceRect();
  $('#modal').innerHTML='<div class="workspace-dialog"><h2>Dimensiones del espacio de trabajo</h2><label>Modo<select id="wsMode"><option value="infinite">Lienzo infinito</option><option value="fixed">Espacio con dimensiones</option></select></label><div id="wsFixed"><label>Formato<select id="wsPreset"><option value="custom">Personalizado</option><option value="a3">A3</option><option value="a4">A4</option><option value="a5">A5</option><option value="letter">Carta</option><option value="legal">Oficio / legal (8.5 × 14 in)</option><option value="wide">Pantalla 16:9 (1920 × 1080)</option><option value="classic">Pantalla 4:3 (1600 × 1200)</option><option value="square">Cuadrado (1080 × 1080)</option></select></label><div class="workspace-fields"><label>Ancho<input id="wsWidth" type="number" min="0" step="any"></label><label>Alto<input id="wsHeight" type="number" min="0" step="any"></label></div><label>Unidad<select id="wsUnit"><option value="px">Píxeles (px)</option><option value="mm">Milímetros (mm)</option><option value="cm">Centímetros (cm)</option><option value="in">Pulgadas (in)</option></select></label><div class="btns"><button class="bt" id="wsPortrait">Vertical</button><button class="bt" id="wsLandscape">Horizontal</button><button class="bt" id="wsContent">Ajustar medidas al contenido</button></div><label>Posición<select id="wsPosition"><option value="previous">Mantener centro actual de la hoja</option><option value="content">Centrar sobre el contenido</option><option value="view">Centrar en la vista</option></select></label></div><div class="workspace-preview"><div id="workspacePreviewPaper"></div></div><p class="workspace-error" id="wsError" role="status"></p><p class="workspace-note">El exterior sigue siendo editable y no se borra. PNG, SVG y PDF completos se recortan al espacio definido; las selecciones, los PDF por marco y las copias editables conservan su propio alcance. Las unidades físicas se convierten a 96 px por pulgada.</p><div class="btns"><button class="bt on" id="wsApply">Aplicar</button><button class="bt" id="wsCancel">Cancelar</button><button class="bt" id="wsFit">Ver espacio actual</button></div></div>';
  $('#wsMode').value=previous?'fixed':'infinite';
  const initial=previous?PizarraCore.workspaceDisplay(previous):{width:1920,height:1080,unit:'px'};
  let unit=initial.unit;
  const setFields=(w,h,u)=>{$('#wsWidth').value=String(Number(w.toFixed(5)));$('#wsHeight').value=String(Number(h.toFixed(5)));$('#wsUnit').value=u;unit=u;};
  setFields(initial.width,initial.height,initial.unit);
  $('#wsPosition').value=previous?'previous':'content';$('#wsPosition').querySelector('option[value=previous]').disabled=!previous;
  function size(){return PizarraCore.workspaceSize(Number($('#wsWidth').value),Number($('#wsHeight').value),$('#wsUnit').value);}
  function preview(){
    const fixed=$('#wsMode').value==='fixed',paper=$('#workspacePreviewPaper');
    $('#wsFixed').hidden=!fixed;paper.classList.toggle('infinite',!fixed);$('#wsApply').disabled=false;$('#wsError').textContent='';
    if(!fixed){paper.style.width='90%';paper.style.height='130px';paper.textContent='Lienzo infinito';return;}
    try{const p=size(),scale=Math.min(210/p.w,136/p.h);paper.style.width=Math.max(12,p.w*scale)+'px';paper.style.height=Math.max(12,p.h*scale)+'px';paper.textContent=p.w+' × '+p.h+' px';}
    catch(e){paper.style.width='120px';paper.style.height='90px';paper.textContent='Medidas inválidas';$('#wsError').textContent=e.message;$('#wsApply').disabled=true;}
  }
  $('#wsMode').onchange=preview;
  $('#wsPreset').onchange=()=>{const p=WORKSPACE_PRESETS[$('#wsPreset').value];if(p)setFields(...p);preview();};
  for(const id of ['wsWidth','wsHeight'])$('#'+id).oninput=()=>{$('#wsPreset').value='custom';preview();};
  $('#wsUnit').onchange=()=>{const next=$('#wsUnit').value,f=PizarraCore.WORKSPACE_UNITS[unit]/PizarraCore.WORKSPACE_UNITS[next];setFields(Number($('#wsWidth').value)*f,Number($('#wsHeight').value)*f,next);preview();};
  function orient(vertical){const w=Number($('#wsWidth').value),h=Number($('#wsHeight').value);if((vertical&&w>h)||(!vertical&&h>w))setFields(h,w,unit);preview();}
  $('#wsPortrait').onclick=()=>orient(true);$('#wsLandscape').onclick=()=>orient(false);
  $('#wsContent').onclick=()=>{const b=contentBounds();if(!b){$('#wsError').textContent='No hay contenido que ajustar.';return;}setFields(Math.max(16,Math.ceil(b.w+100)),Math.max(16,Math.ceil(b.h+100)),'px');$('#wsPreset').value='custom';$('#wsPosition').value='content';preview();};
  $('#wsCancel').onclick=closeModal;
  $('#wsFit').onclick=()=>{closeModal();fitWorkspace();};
  $('#wsApply').onclick=()=>{
    if(S.board!==owner||switchingBoard||libraryBusy)return closeModal();
    try{
      if($('#wsMode').value==='infinite')owner.workspace=null;
      else{const p=size(),b=$('#wsPosition').value==='previous'?previous:$('#wsPosition').value==='content'?contentBounds():null;const center=b?{x:b.x+b.w/2,y:b.y+b.h/2}:viewCenter();owner.workspace=PizarraCore.placeWorkspace(p,center);}
      closeModal();updateWorkspaceButton();scheduleSave();requestRender();if(owner.workspace)fitWorkspace();toast(owner.workspace?'Dimensiones guardadas':'Lienzo infinito restaurado');
    }catch(e){$('#wsError').textContent=e.message;}
  };
  $('#modalBg').classList.add('open');preview();
}
$('#workspaceBtn').onclick=showWorkspaceSettings;
updateWorkspaceButton();

/* Exportar PDF estático sin depender del cuadro de impresión del sistema.
   La salida no es un archivo editable: el JSON sigue siendo el original. */
function pdfPageJPEG(box,items,fill='#fff'){
  if(!box||!Number.isFinite(box.w)||!Number.isFinite(box.h)||box.w<=0||box.h<=0)throw Error('Dimensiones de página inválidas.');
  const physicalScale=Math.min(1,32000/Math.max(box.w,box.h));
  const scale=Math.min(2,8000/Math.max(box.w,box.h),Math.sqrt(16000000/(box.w*box.h)));
  const cv=document.createElement('canvas');cv.width=Math.max(1,Math.floor(box.w*scale));cv.height=Math.max(1,Math.floor(box.h*scale));
  const c=cv.getContext('2d'),saved=S.view,ed=S.editingId,crop=S.crop;
  try{
    c.fillStyle=fill;c.fillRect(0,0,cv.width,cv.height);
    const sx=cv.width/box.w,sy=cv.height/box.h;
    S.view={x:-box.x*sx,y:-box.y*sy,z:Math.min(sx,sy)};S.editingId=null;S.crop=null;
    c.setTransform(sx,0,0,sy,-box.x*sx,-box.y*sy);drawItems(c,items,null);
    const raw=cv.toDataURL('image/jpeg',.94).split(',')[1];if(!raw)throw Error('No se pudo rasterizar la página.');
    const bytes=Uint8Array.from(atob(raw),v=>v.charCodeAt(0));
    return {width:box.w*physicalScale,height:box.h*physicalScale,imageWidth:cv.width,imageHeight:cv.height,jpeg:bytes};
  }finally{S.view=saved;S.editingId=ed;S.crop=crop;cv.width=cv.height=1;}
}
async function exportStaticPDF(byFrame=false){
  if(!S.board)return;
  commitEdit();const owner=S.board,name=safeName()+'.pdf';
  const all=S.items.filter(i=>!i.hidden&&i.type!=='comment'),page=workspaceRect(),frames=byFrame?all.filter(i=>i.type==='frame'):[],pages=[];
  if(byFrame&&!frames.length)return toast('Crea al menos un marco para exportar páginas');
  if(!byFrame&&!page&&!all.length)return toast('El tablero está vacío');
  if(frames.length>100)return toast('Exporta como máximo 100 marcos por PDF');
  try{
    // Wait for image decoding before producing the static document.
    const jobs=all.filter(i=>i.type==='image').map(i=>getImg(i.asset)).filter(Boolean);
    await Promise.all(jobs.map(img=>img.decode().catch(()=>{throw Error('Una imagen no pudo cargarse.');})));
    if(S.board!==owner)return toast('El tablero cambió; vuelve a exportar.');
    if(byFrame){for(const fr of frames)pages.push(pdfPageJPEG(rect(fr),all.filter(i=>i.type!=='frame'),fr.fill||'#fff'));}
    else{const b0=page||unionBounds(all.map(bounds));const box=page||{x:b0.x-40,y:b0.y-70,w:b0.w+80,h:b0.h+110};pages.push(pdfPageJPEG(box,all,'#fff'));}
    const pdf=PizarraCore.rasterPDF(pages);download(new Blob([pdf],{type:'application/pdf'}),name);toast('PDF estático exportado');
  }catch(e){toast('No se pudo exportar PDF: '+e.message);}
}


/* Home de proyectos: usa los mismos registros, acciones y copias de la biblioteca. */
let homeFilter='recent',homeRenderSeq=0,homeBusy=false;
function homeVisible(){return document.body.classList.contains('home-visible');}
function setHomeInert(on){
  // Dialogs and update panel remain available above Home; all editor controls are inert.
  for(const el of document.body.children){
    if(['projectHome','modalBg','toast','updatePanel','fileJson','fileLibrary','fileTemplate'].includes(el.id)||el.tagName==='SCRIPT')continue;
    el.inert=on;
  }
}
function hideHome(){
  if(!homeVisible())return;
  $('#projectHome').hidden=true;document.body.classList.remove('home-visible');setHomeInert(false);
  $('#updatePanel').classList.remove('open');document.title=S.board?S.board.name+' · '+appDisplayName():appDisplayName();requestRender();
}
async function showHome(save=true){
  if(homeBusy||switchingBoard||libraryBusy)return false;
  homeBusy=true;
  try{
    if(S.presenting)exitPresent();if(S.crop)endCrop();closeCommentPop();commitEdit();
    if(save&&S.board&&!await prepareClose())return false;
    if(pdfJob)pdfJob.cancelled=true;
    if(typeof cancelTizaGeneration==='function')cancelTizaGeneration(true);
    if(typeof stopLanSharing==='function')await stopLanSharing();
    closeMenus();closeContextMenu();closeSearch();
    for(const id of ['sidebar','layersPanel','lanPanel','tizaPanel','updatePanel'])$('#'+id).classList.remove('open');
    if($('#modalBg').classList.contains('open'))closeModal();
    $('#projectHome').hidden=false;document.body.classList.add('home-visible');setHomeInert(true);
    document.title=appDisplayName()+' · Mis proyectos';await renderHome();$('#homeSearch').focus({preventScroll:true});return true;
  }catch(e){toast('No se pudo abrir Inicio: '+e.message);return false;}
  finally{homeBusy=false;}
}
function projectIcon(fixed){
  return fixed?'<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="18" y="8" width="28" height="48" rx="2"/><path d="M24 21h16M24 28h16M24 35h12M24 42h16"/></svg>':'<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="7" y="11" width="50" height="42" rx="4"/><rect x="14" y="18" width="14" height="12" rx="2"/><rect x="36" y="33" width="14" height="12" rx="2"/><path d="M28 24h15v9M20 37h9m-9 5h9"/></svg>';
}
function projectAction(act,label){const b=document.createElement('button');b.type='button';b.className='bt';b.dataset.haction=act;b.textContent=label;return b;}
async function renderHome(){
  if(!homeVisible())return;
  const seq=++homeRenderSeq;
  try{
    const all=await Store.all();if(seq!==homeRenderSeq||!homeVisible())return;
    const active=all.filter(PizarraCore.active),base=homeFilter==='trash'?all.filter(b=>b.trashedAt):homeFilter==='archive'?all.filter(b=>b.archivedAt&&!b.trashedAt):homeFilter==='favorites'?active.filter(b=>b.favorite):active;
    const folder=$('#homeFolder'),prior=folder.value,folders=[...new Set(base.map(b=>String(b.folder||'')).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    folder.replaceChildren(new Option('Todas las carpetas',''));for(const name of folders)folder.add(new Option(name,name));folder.value=folders.includes(prior)?prior:'';
    const q=PizarraCore.normalizeSearch($('#homeSearch').value.trim()),sort=$('#homeSort').value;
    let rows=base.filter(b=>(!folder.value||b.folder===folder.value)&&(!q||PizarraCore.normalizeSearch([b.name,b.folder,b.tags].join(' ')).includes(q)));
    rows.sort((a,b)=>sort==='name'?String(a.name||'').localeCompare(String(b.name||''),'es'):sort==='created'?(b.created||0)-(a.created||0):(b.updated||0)-(a.updated||0));
    if(homeFilter==='recent'&&!q&&!folder.value){rows=rows.slice(0,12);}
    $('#homeStatus').textContent=rows.length+' proyectos mostrados · '+active.length+' activos';
    $('#homeResume').disabled=!S.board||!active.some(b=>b.id===S.board.id);
    for(const b of document.querySelectorAll('[data-hfilter]'))b.setAttribute('aria-pressed',String(b.dataset.hfilter===homeFilter));
    const grid=$('#homeCards');grid.replaceChildren();
    for(const b of rows){
      let page=null;try{page=PizarraCore.normalizeWorkspace(b.workspace);}catch{}
      const card=document.createElement('article');card.className='project-card'+(b.id===S.board?.id?' current':'');card.dataset.project=b.id;
      const open=document.createElement('button');open.type='button';open.className='project-open';open.dataset.haction='open';open.disabled=!PizarraCore.active(b);open.setAttribute('aria-label','Abrir '+(b.name||'Sin título'));
      const art=document.createElement('div');art.className='project-art';art.innerHTML=projectIcon(!!page);
      const format=document.createElement('span');format.className='project-format';format.textContent=page?page.w+' × '+page.h+' px':'Lienzo infinito';art.append(format);
      const meta=document.createElement('div');meta.className='project-meta';const name=document.createElement('strong');name.textContent=b.name||'Sin título';name.title=name.textContent;
      const group=document.createElement('small');group.textContent=(b.folder||'Sin carpeta')+(b.tags?' · '+b.tags:'');
      const updated=document.createElement('small');updated.textContent=(b.items||[]).length+' elementos · '+new Date(b.updated||b.created||Date.now()).toLocaleDateString('es');
      meta.append(name,group,updated);open.append(art,meta);card.append(open);
      const actions=document.createElement('div');actions.className='project-actions';
      const list=b.trashedAt?[['restore','Restaurar'],['purge','Eliminar definitivamente']]:b.archivedAt?[['restore','Desarchivar'],['trash','Papelera']]:[['fav',b.favorite?'Quitar favorito':'Favorito'],['meta','Organizar'],['dup','Duplicar'],['archive','Archivar'],['trash','Papelera']];
      for(const [act,label] of list)actions.append(projectAction(act,label));card.append(actions);grid.append(card);
    }
    if(!rows.length){const empty=document.createElement('div');empty.className='home-empty';empty.textContent=q?'No hay proyectos que coincidan con la búsqueda.':homeFilter==='active'||homeFilter==='recent'?'No hay proyectos activos. Crea uno nuevo o importa un proyecto.':'No hay proyectos en esta vista.';grid.append(empty);}
  }catch(e){if(seq===homeRenderSeq)$('#homeStatus').textContent='No se pudo cargar la biblioteca: '+e.message;}
}
$('#homeCards').addEventListener('click',async e=>{
  const button=e.target.closest('[data-haction]'),card=button?.closest('[data-project]');if(!card||homeBusy||libraryBusy)return;
  homeBusy=true;
  try{await boardLibraryAction(card.dataset.project,button.dataset.haction==='open'?undefined:button.dataset.haction);}
  finally{homeBusy=false;if(homeVisible())renderHome();}
});
for(const b of document.querySelectorAll('[data-hfilter]'))b.onclick=()=>{homeFilter=b.dataset.hfilter;renderHome();};
$('#homeSearch').oninput=renderHome;$('#homeFolder').onchange=renderHome;$('#homeSort').onchange=renderHome;
$('#homeNew').onclick=async()=>{if(homeBusy||libraryBusy)return;homeBusy=true;try{await newBoard();}finally{homeBusy=false;if(homeVisible())renderHome();}};
$('#homeResume').onclick=()=>{if(S.board&&!homeBusy&&!libraryBusy)hideHome();};
$('#homeImport').onclick=()=>$('#fileJson').click();$('#homeBackup').onclick=exportLibrary;$('#homeRestore').onclick=()=>$('#fileLibrary').click();
$('#homeTheme').onclick=()=>$('#themeBtn').click();$('#homeUpdates').onclick=()=>openUpdatePanel(true);$('#homeAbout').onclick=showHomeAbout;
function showHomeAbout(){showAppAbout();}
