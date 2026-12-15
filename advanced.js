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
  if(!lanApi||lanSession||lanStarting||!S.board)return;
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
  if(!button||!session||owner!==S.board||lanResolving)return;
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
    lanSession=await lanApi.status(session.id);renderLanNotes(lanSession);
  }catch(e){toast('No se completó la revisión: '+e.message);}
  finally{lanResolving=false;button.disabled=false;}
};
if(!lanApi)$('#lanBtn').title='Sala Wi-Fi: disponible en la app de escritorio';
renderLanState();
