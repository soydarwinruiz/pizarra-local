/* Herramientas avanzadas, sin servicios de nube. */
'use strict';
const lanApi=window.PizarraLAN;
let lanSession=null,lanOwner=null,lanEpoch=0,lanTimer=null,lanLastFrame='',lanStarting=false,lanResolving=false,lanAccepted=new Set(),lanNoteSignature='';
function lanMessage(text){$('#lanStatus').textContent=text;}
function renderLanState(){
  const live=!!lanSession;
  $('#lanSetup').hidden=live;
  $('#lanRunning').hidden=!live;
  $('#lanNotice').classList.toggle('active',live);
  $('#lanBtn').classList.toggle('active',live);
  $('#lanStart').disabled=lanStarting||!lanApi||!$('#lanInterface').value;
  $('#lanRefresh').disabled=lanStarting||!lanApi;
  if(live)$('#lanLink').value=lanSession.url;
}
async function refreshLanInterfaces(){
  if(!lanApi){lanMessage('La sala Wi-Fi requiere la aplicación de escritorio.');renderLanState();return;}
  try{
    const list=await lanApi.interfaces(),select=$('#lanInterface'),previous=select.value;
    select.replaceChildren();
    for(const n of list){const option=document.createElement('option');option.value=n.address;option.textContent=n.name+' — '+n.address;select.append(option);}
    if(list.some(x=>x.address===previous))select.value=previous;
    lanMessage(list.length?'Selecciona la red que comparten los participantes.':'No se detectó una red IPv4 privada. Conecta el equipo al Wi-Fi o Ethernet del aula.');
  }catch(e){lanMessage('No se pudieron consultar las redes: '+e.message);}
  renderLanState();
}
function openLanPanel(){
  if(S.presenting){if(lanSession&&confirm('¿Finalizar la sala Wi-Fi?'))stopLanSharing();return;}
  $('#lanPanel').classList.toggle('open');
  if($('#lanPanel').classList.contains('open')&&!lanSession)refreshLanInterfaces();
  renderLanState();
}
function renderLanNotes(info){
  const notes=info.notes||[];
  $('#lanViewers').textContent=info.viewers+' participantes activos (estimado) · '+notes.length+' aportes pendientes';
  const signature=notes.map(n=>n.id).join('|');if(signature===lanNoteSignature)return;lanNoteSignature=signature;
  const list=$('#lanNotes');list.replaceChildren();
  if(!notes.length){list.textContent='No hay aportes pendientes.';return;}
  for(const n of notes){
    const row=document.createElement('div');row.className='lan-note';
    const who=document.createElement('b');who.textContent=n.name;
    const text=document.createElement('p');text.textContent=n.text;
    const actions=document.createElement('div');actions.className='btns';
    for(const [action,label] of [['accept','Incorporar nota'],['reject','Descartar']]){
      const b=document.createElement('button');b.type='button';b.className='bt'+(action==='accept'?' on':'');b.textContent=label;b.dataset.lanNote=n.id;b.dataset.lanAction=action;actions.append(b);
    }
    row.append(who,text,actions);list.append(row);
  }
}
function lanPreview(){
  const items=S.items.filter(i=>!i.hidden&&i.type!=='comment');
  const cv=document.createElement('canvas');
  if(!items.length){cv.width=800;cv.height=450;const c=cv.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,800,450);c.fillStyle='#64748b';c.font='24px system-ui';c.textAlign='center';c.fillText('Tablero vacío',400,225);return cv.toDataURL('image/jpeg',.75).split(',')[1];}
  const b=unionBounds(items.map(bounds)),pad=35,box={x:b.x-pad,y:b.y-pad-20,w:b.w+pad*2,h:b.h+pad*2+20},scale=Math.min(2,1600/Math.max(box.w,box.h,1));
  cv.width=Math.max(1,Math.ceil(box.w*scale));cv.height=Math.max(1,Math.ceil(box.h*scale));
  const c=cv.getContext('2d'),saved=S.view,ed=S.editingId,crop=S.crop;
  c.fillStyle=S.dark?'#1b1b1f':'#fff';c.fillRect(0,0,cv.width,cv.height);
  try{S.view={x:-box.x*scale,y:-box.y*scale,z:scale};S.editingId=null;S.crop=null;c.setTransform(scale,0,0,scale,-box.x*scale,-box.y*scale);drawItems(c,items,null);}
  finally{S.view=saved;S.editingId=ed;S.crop=crop;}
  let data=cv.toDataURL('image/jpeg',.78).split(',')[1];if(data.length>2700000)data=cv.toDataURL('image/jpeg',.45).split(',')[1];
  cv.width=cv.height=1;return data;
}
async function lanTick(epoch){
  if(!lanSession||epoch!==lanEpoch)return;
  if(S.board!==lanOwner){await stopLanSharing();return;}
  const id=lanSession.id,owner=lanOwner;
  try{
    const data=lanPreview();
    const title=owner.name||'Pizarra Local';
    if(data!==lanLastFrame||lanSession.title!==title){
      await lanApi.publish(id,data,title);
      if(epoch!==lanEpoch||S.board!==owner)return;lanLastFrame=data;
    }
    const info=await lanApi.status(id);
    if(epoch!==lanEpoch||S.board!==owner)return;
    lanSession=info;renderLanNotes(info);lanMessage('Sala activa. Solo quienes tienen el enlace pueden participar. Caduca a las '+new Date(info.expires).toLocaleTimeString()+'.');
  }catch(e){
    if(epoch!==lanEpoch)return;
    await stopLanSharing();lanMessage('Sala finalizada o conexión interrumpida: '+e.message);return;
  }
  if(epoch===lanEpoch&&lanSession)lanTimer=setTimeout(()=>lanTick(epoch),3000);
}
async function startLanSharing(){
  if(!lanApi||lanSession||lanStarting||!S.board||switchingBoard||libraryBusy)return;
  if(!confirm('¿Compartir todo el contenido visible de este tablero en la red local? La conexión HTTP no está cifrada. No compartas datos privados o sensibles.'))return;
  const owner=S.board,address=$('#lanInterface').value,notes=$('#lanAllowNotes').checked,epoch=++lanEpoch;
  lanStarting=true;renderLanState();lanMessage('Iniciando sala…');
  try{
    const result=await lanApi.start(address,notes,owner.name);
    if(epoch!==lanEpoch||S.board!==owner){await lanApi.stop(result.id);return;}
    lanSession=result;lanOwner=owner;lanLastFrame='';lanAccepted.clear();lanNoteSignature='';$('#lanNotes').textContent='No hay aportes pendientes.';
    renderLanState();lanTick(epoch);
  }catch(e){if(epoch===lanEpoch)lanMessage('No se pudo iniciar la sala: '+e.message);}
  finally{lanStarting=false;renderLanState();}
}
async function stopLanSharing(){
  ++lanEpoch;clearTimeout(lanTimer);lanTimer=null;
  const id=lanSession?.id;lanSession=null;lanOwner=null;lanLastFrame='';lanAccepted.clear();lanNoteSignature='';
  $('#lanLink').value='';$('#lanNotes').replaceChildren();renderLanState();
  if(id&&lanApi)try{await lanApi.stop(id);}catch(e){lanMessage('No se pudo confirmar el cierre: '+e.message);return false;}
  if(id)lanMessage('Sala finalizada. Los participantes ya no recibirán nuevas vistas.');
  return true;
}
$('#lanBtn').onclick=openLanPanel;
$('#lanClose').onclick=()=>$('#lanPanel').classList.remove('open');
$('#lanNotice').onclick=()=>{if(lanSession&&confirm('¿Finalizar la sala Wi-Fi?'))stopLanSharing();};
$('#lanInterface').onchange=renderLanState;
$('#lanRefresh').onclick=refreshLanInterfaces;
$('#lanStart').onclick=startLanSharing;
$('#lanStop').onclick=stopLanSharing;
$('#lanCopy').onclick=async()=>{
  const input=$('#lanLink');if(!input.value)return;
  try{await navigator.clipboard.writeText(input.value);toast('Enlace copiado');}
  catch{input.focus();input.select();if(document.execCommand('copy'))toast('Enlace copiado');else toast('Copia el enlace seleccionado con Ctrl+C');}
};
$('#lanNotes').onclick=async e=>{
  const button=e.target.closest('[data-lan-note]'),session=lanSession,owner=lanOwner;
  if(!button||!session||owner!==S.board||lanResolving||switchingBoard||libraryBusy)return;
  const note=session.notes.find(n=>n.id===button.dataset.lanNote);if(!note)return;
  lanResolving=true;button.disabled=true;
  try{
    if(button.dataset.lanAction==='accept'&&!lanAccepted.has(note.id)){
      commitEdit();const b=contentBounds(),c=viewCenter(),x=b?b.x+b.w+50:c.x-110,y=b?b.y:c.y-100;
      const it=mk('sticky',{x,y,w:230,h:170,fill:'#fff9b1',text:note.text,author:note.name});
      mutate(()=>{addItems([it]);S.sel=new Set([it.id]);});lanAccepted.add(note.id);toast('Aporte incorporado como nota editable');zoomToSelection();
    }
    await lanApi.resolveNote(session.id,note.id);
    if(lanSession?.id!==session.id||S.board!==owner)return;
    const info=await lanApi.status(session.id);if(lanSession?.id===session.id&&S.board===owner){lanSession=info;renderLanNotes(info);}
  }catch(e){toast('No se completó la revisión: '+e.message);}
  finally{lanResolving=false;button.disabled=false;}
};
if(!lanApi)$('#lanBtn').title='Sala Wi-Fi: disponible en la app de escritorio';
renderLanState();


/* Banco independiente: no modifica la base de tableros ni su migración. */
let templateDbPromise=null,templateRender=0,templateBusy=false;
const TEMPLATE_MAX=100,TEMPLATE_BYTES=40*1024*1024;
function templateDb(){
  if(templateDbPromise)return templateDbPromise;
  templateDbPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open('pizarra-templates',1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('templates'))req.result.createObjectStore('templates',{keyPath:'id'});};
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();templateDbPromise=null;};resolve(db);};
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('Cierra otras ventanas para abrir las plantillas'));
  }).catch(e=>{templateDbPromise=null;throw e;});
  return templateDbPromise;
}
async function templateAll(){
  const db=await templateDb(),req=db.transaction('templates','readonly').objectStore('templates').getAll();
  return new Promise((res,rej)=>{req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error);});
}
async function templateWrite(fn){
  const db=await templateDb();
  return new Promise((res,rej)=>{
    const tx=db.transaction('templates','readwrite');
    tx.oncomplete=()=>res();tx.onabort=()=>rej(tx.error||Error('Operación cancelada'));tx.onerror=()=>rej(tx.error||Error('No se guardó la plantilla'));
    try{fn(tx.objectStore('templates'));}catch(e){try{tx.abort();}catch{}rej(e);}
  });
}
function cleanTemplate(data){
  if(!data||data.version!==1||typeof data.name!=='string'||!data.name.trim()||!Array.isArray(data.items)||data.items.length<1||data.items.length>10000)throw Error('Plantilla no válida (máximo 10.000 objetos)');
  if(new Blob([JSON.stringify(data)]).size>TEMPLATE_BYTES)throw Error('La plantilla supera 40 MB');
  const assets=validateBoardImport({version:1,name:data.name,items:data.items,assets:data.assets||{}});
  const items=clone(data.items).filter(i=>!i.hidden&&i.type!=='comment');
  if(!items.length)throw Error('No hay objetos visibles en la plantilla');
  const ids=new Set(items.map(i=>i.id)),used=Object.create(null);
  for(const i of items){
    if(i.type==='connector')for(const end of [i.from,i.to]){
      if(end.id&&!ids.has(end.id))delete end.id;
      if(!Number.isFinite(end.x)||!Number.isFinite(end.y)){end.x=0;end.y=0;}
    }
    if(i.type==='image'){
      if(!Object.hasOwn(assets,i.asset))throw Error('Falta una imagen');
      used[i.asset]=assets[i.asset];
    }
  }
  return {version:1,id:uid(),name:data.name.trim().slice(0,120),items,assets:used,created:Date.now(),updated:Date.now()};
}
function captureTemplate(selection){
  const visible=S.items.filter(i=>!i.hidden&&i.type!=='comment');
  let ids=new Set(selection?selectedItems().filter(i=>i.type!=='comment').map(i=>i.id):visible.map(i=>i.id));
  if(selection){
    for(const frame of visible.filter(i=>i.type==='frame'&&ids.has(i.id)))for(const i of visible)if(inside(bounds(i),frame))ids.add(i.id);
    for(const i of visible)if(i.type==='connector'&&ids.has(i.from.id)&&ids.has(i.to.id))ids.add(i.id);
  }
  const items=visible.filter(i=>ids.has(i.id)).map(i=>{
    const copy=clone(i);if(copy.type==='connector')setConnFallback(copy);return copy;
  });
  const assets=Object.create(null);for(const i of items)if(i.type==='image'&&Object.hasOwn(S.assets,i.asset))assets[i.asset]=S.assets[i.asset];
  return {items,assets};
}
async function createTemplate(selection){
  if(templateBusy||!S.board)return;
  const owner=S.board;
  closeModal();commitEdit();
  const captured=captureTemplate(selection);
  if(!captured.items.length){toast(selection?'Selecciona objetos para guardar':'El tablero está vacío');return;}
  const name=await askText('Nombre de la plantilla',selection?'Mi recurso':owner.name);
  if(name===null||!name.trim())return;
  templateBusy=true;
  try{
    if((await templateAll()).length>=TEMPLATE_MAX)throw Error('El banco admite hasta 100 plantillas. Exporta y elimina alguna antes de añadir otra.');
    const tpl=cleanTemplate({version:1,name,items:captured.items,assets:captured.assets});
    await templateWrite(st=>st.add(tpl));toast('Plantilla guardada en el banco');
  }catch(e){toast('No se guardó: '+e.message);}
  finally{templateBusy=false;showTemplateBank();}
}
function insertSavedTemplate(tpl){
  if(!S.board||switchingBoard||libraryBusy)return;
  commitEdit();
  const data=PizarraCore.instantiateTemplate(tpl,uid);
  // Temporarily index the detached copies so connector bounds can resolve to
  // other objects within the template, not the current board's objects.
  const before=snapshot(),oldItems=S.items;
  let box;
  try{S.items=data.items;reindex();box=unionBounds(data.items.map(bounds));}
  finally{S.items=oldItems;reindex();}
  if(!box)throw Error('La plantilla no contiene elementos');
  const center=viewCenter(),dx=center.x-box.x-box.w/2,dy=center.y-box.y-box.h/2;
  for(const i of data.items){
    if(i.type==='connector')for(const end of [i.from,i.to]){end.x=(end.x||0)+dx;end.y=(end.y||0)+dy;}
    else{i.x+=dx;i.y+=dy;}
  }
  Object.assign(S.assets,data.assets);addItems(data.items);S.sel=new Set(data.items.map(i=>i.id));
  pushUndo(before);setToolQuiet('select');changed();closeModal();zoomToSelection();toast('Plantilla insertada como objetos editables');
}
function exportSavedTemplate(tpl){
  const data={app:'pizarra-local-template',version:1,name:tpl.name,items:tpl.items,assets:tpl.assets};
  download(new Blob([JSON.stringify(data)],{type:'application/json'}),tpl.name.replace(/[\\/:*?"<>|]/g,'_')+'.pizarra-plantilla.json');
}
async function importSavedTemplate(file){
  if(templateBusy)return;
  templateBusy=true;
  try{
    if(file.size>TEMPLATE_BYTES)throw Error('La plantilla supera 40 MB');
    const data=JSON.parse(await file.text());if(data.app!=='pizarra-local-template')throw Error('Este archivo no es una plantilla de Pizarra Local');
    if((await templateAll()).length>=TEMPLATE_MAX)throw Error('El banco admite hasta 100 plantillas');
    const tpl=cleanTemplate(data);await templateWrite(st=>st.add(tpl));toast('Plantilla importada');
  }catch(e){toast('No se pudo importar: '+e.message);}
  finally{templateBusy=false;showTemplateBank();}
}
async function showTemplateBank(){
  if(S.presenting)return;
  closeMenus();const seq=++templateRender;
  const modal=$('#modal');
  modal.innerHTML='<h2>Mis plantillas</h2><p>Guarda una selección o todo el tablero visible y reutilízalo en cualquier clase. Las copias nuevas son editables y conservan las conexiones e imágenes.</p><div class="btns"><button class="bt on" id="tplCaptureSel">Guardar selección</button><button class="bt" id="tplCaptureBoard">Guardar tablero</button><button class="bt" id="tplImport">Importar plantilla</button><button class="bt" id="tplClose">Cerrar</button></div><hr><div id="tplList">Cargando…</div><p><small>Las plantillas se guardan en este equipo. Exporta las importantes para respaldarlas; la copia de biblioteca de tableros no incluye este banco.</small></p>';
  $('#modalBg').classList.add('open');
  $('#tplCaptureSel').disabled=!selectedItems().some(i=>i.type!=='comment');
  $('#tplCaptureSel').onclick=()=>createTemplate(true);
  $('#tplCaptureBoard').onclick=()=>createTemplate(false);
  $('#tplImport').onclick=()=>$('#fileTemplate').click();
  $('#tplClose').onclick=closeModal;
  try{
    const all=(await templateAll()).sort((a,b)=>b.updated-a.updated);
    if(seq!==templateRender||!$('#tplList'))return;
    const list=$('#tplList');list.replaceChildren();
    if(!all.length){list.textContent='Todavía no tienes plantillas propias.';return;}
    for(const tpl of all){
      const row=document.createElement('div');row.className='tpl-bank-row';
      const title=document.createElement('div');title.className='tpl-name';const b=document.createElement('b');b.textContent=tpl.name;
      const meta=document.createElement('small');meta.textContent=tpl.items.length+' elementos · '+new Date(tpl.updated).toLocaleDateString();title.append(b,meta);
      const actions=document.createElement('div');actions.className='btns';
      for(const [action,label] of [['insert','Insertar'],['export','Exportar'],['rename','Renombrar'],['delete','Eliminar']]){
        const btn=document.createElement('button');btn.type='button';btn.className='bt'+(action==='insert'?' on':'');btn.textContent=label;
        btn.onclick=async()=>{
          if(templateBusy)return;
          try{
            if(action==='insert'){insertSavedTemplate(tpl);return;}
            if(action==='export'){exportSavedTemplate(tpl);return;}
            if(action==='rename'){
              closeModal();const name=await askText('Nombre de la plantilla',tpl.name);
              if(name&&name.trim()){await templateWrite(st=>st.put({...tpl,name:name.trim().slice(0,120),updated:Date.now()}));toast('Plantilla renombrada');}
            }else if(action==='delete'){
              if(!confirm('¿Eliminar la plantilla «'+tpl.name+'»? No se borrarán los tableros donde la usaste.'))return;
              await templateWrite(st=>st.delete(tpl.id));toast('Plantilla eliminada');
            }
            showTemplateBank();
          }catch(e){toast('No se completó: '+e.message);}
        };actions.append(btn);
      }
      row.append(title,actions);list.append(row);
    }
  }catch(e){if(seq===templateRender&&$('#tplList'))$('#tplList').textContent='No se pudo abrir el banco: '+e.message;}
}
$('#templateBankBtn').onclick=showTemplateBank;
$('#fileTemplate').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)importSavedTemplate(file);};
