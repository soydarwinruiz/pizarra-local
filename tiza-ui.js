/* Cliente Núcleo IA, nombre visible y actualizaciones oficiales. */
'use strict';
const aiApi=window.PizarraAI,updateApi=window.PizarraUpdates;
let tizaJob=null,tizaResult=null,tizaConnected=false,tizaStatusEpoch=0,localAiChoosing=false;
function appDisplayName(){try{return localStorage.getItem('pizarra-display-name')||'Trazo';}catch{return 'Trazo';}}
function refreshAppDisplayName(){const name=appDisplayName();document.title=S.board?(S.board.name+' · '+name):name;document.querySelectorAll('[data-brand-name]').forEach(el=>el.textContent=name);$('#brandHome').title='Acerca de '+name;$('#brandHome').setAttribute('aria-label','Acerca de '+name);}
async function changeAppDisplayName(){if(S.presenting)return;closeMenus();const value=await askText('Nombre visible de la aplicación',appDisplayName());if(value===null)return;const name=value.trim().slice(0,45);if(!name){toast('Escribe un nombre');return;}try{localStorage.setItem('pizarra-display-name',name);refreshAppDisplayName();toast('Nombre visible actualizado');}catch(e){toast('No se pudo guardar el nombre');}}
function showAppAbout(){closeMenus();const modal=$('#modal');modal.replaceChildren();const title=document.createElement('h2');title.textContent=appDisplayName();const mark=document.createElement('img');mark.src='brand/logo.svg';mark.alt='';mark.width=72;mark.height=72;const p=document.createElement('p');p.textContent='Crea, enseña y conecta ideas. Pizarra infinita local. Tus tableros permanecen en este equipo.';const version=document.createElement('p');version.textContent='Edición de escritorio';if(updateApi)updateApi.info().then(s=>{version.textContent='Versión '+s.current;}).catch(()=>{});const buttons=document.createElement('div');buttons.className='btns';for(const [text,fn] of [['Cambiar nombre',()=>{closeModal();changeAppDisplayName();}],['Cerrar',closeModal]]){const b=document.createElement('button');b.className='bt';b.textContent=text;b.onclick=fn;buttons.append(b);}modal.append(mark,title,p,version,buttons);$('#modalBg').classList.add('open');}
function tizaMessage(text){$('#tizaStatus').textContent=text;}
function tizaControls(){
  const busy=!!tizaJob||localAiChoosing;
  $('#tizaGenerate').disabled=!aiApi||!tizaConnected||busy||!S.board||!$('#tizaTopic').value.trim();
  $('#tizaCancel').disabled=!tizaJob;
  for(const id of ['tizaConnect','coreDiscover','coreChoose','coreSave','coreUrl','coreKey','coreModel'])$('#'+id).disabled=!aiApi||busy;
  $('#tizaMode').disabled=busy;$('#tizaTopic').disabled=busy;
  $('#tizaPreview').hidden=!tizaResult;
  $('#tizaInsert').disabled=!tizaResult||tizaResult.owner!==S.board||busy;
}
function renderCoreState(state){
  if(!state)return;
  tizaConnected=state.ok&&state.installed&&!state.busy;
  $('#coreConnection').textContent=(state.source==='manual'?'Conexión manual':'Conexión por archivo')+'\n'+(state.baseUrl||state.descriptor||'')+(state.model?'\nModelo: '+state.model:'');
  if(state.source==='manual'&&state.baseUrl)$('#coreUrl').value=state.baseUrl;
  tizaMessage(state.ok?(state.busy?'Solicitud en curso.':'Conectado al Núcleo IA · '+state.model+' · sin Internet'):(state.error||'Inicia el Núcleo IA y comprueba la conexión.'));
}
async function checkTiza(){
  if(tizaJob||localAiChoosing)return;
  const epoch=++tizaStatusEpoch;
  if(!aiApi){tizaConnected=false;tizaMessage('El Núcleo IA está disponible en la aplicación de escritorio.');tizaControls();return;}
  tizaConnected=false;localAiChoosing=true;tizaMessage('Comprobando el Núcleo IA…');tizaControls();
  try{
    const state=await aiApi.status();if(epoch===tizaStatusEpoch&&!tizaJob)renderCoreState(state);
  }catch(e){if(epoch===tizaStatusEpoch)tizaMessage(e.message);}
  finally{localAiChoosing=false;tizaControls();}
}
function openTizaPanel(){
  if(S.presenting)return;
  closeMenus();$('#updatePanel').classList.remove('open');$('#lanPanel').classList.remove('open');
  $('#tizaPanel').classList.toggle('open');
  if($('#tizaPanel').classList.contains('open'))checkTiza();
  tizaControls();
}
function renderTizaResult(resource){
  $('#tizaPreviewTitle').textContent=resource.title;
  const list=$('#tizaPreviewNodes');list.replaceChildren();
  const nodes=resource.nodes;
  for(const node of nodes){
    const li=document.createElement('li');
    const parent=nodes.find(n=>n.id===node.parent);
    li.textContent=(parent?parent.text.slice(0,40)+' → ':'')+node.text;
    list.append(li);
  }
}
async function generateTiza(){
  if(tizaJob||localAiChoosing||!aiApi||!S.board||!tizaConnected||switchingBoard||libraryBusy||S.presenting)return;
  const mode=$('#tizaMode').value,topic=$('#tizaTopic').value.trim();if(!topic)return;
  const owner=S.board,job={owner,cancelled:false};tizaJob=job;tizaResult=null;tizaControls();
  tizaMessage('Solicitud enviada al Núcleo IA. Puede esperar en la cola compartida. Puedes cancelar tu solicitud.');
  try{
    const raw=await aiApi.generate(mode,topic);
    if(tizaJob!==job||job.cancelled||S.board!==owner)return;
    const resource=PizarraCore.parseAiResource(raw);
    tizaResult={resource,mode,owner};renderTizaResult(resource);
    tizaMessage('Borrador listo. Revísalo antes de insertar.');
  }catch(e){if(tizaJob===job&&!job.cancelled)tizaMessage('No se pudo generar: '+String(e.message||e).slice(0,300));}
  finally{if(tizaJob===job){tizaJob=null;tizaControls();}}
}
function cancelTizaGeneration(clearResult=false){
  if(tizaJob){const job=tizaJob;job.cancelled=true;localAiChoosing=true;aiApi?.cancel().catch(()=>{}).finally(()=>{if(tizaJob===job)tizaJob=null;localAiChoosing=false;checkTiza();tizaControls();});tizaMessage('Cancelando tu solicitud; el Núcleo IA continúa disponible.');}
  if(clearResult){tizaResult=null;$('#tizaPreviewNodes').replaceChildren();}
  tizaControls();
}
function insertTizaResource(){
  const r=tizaResult;if(!r||r.owner!==S.board||switchingBoard||libraryBusy||S.presenting)return;
  commitEdit();const layout=PizarraCore.layoutAiResource(r.resource),center=viewCenter();
  const ox=center.x-layout.width/2,oy=center.y-layout.height/2,colors=['#dce8ff','#d9f0d6','#fff4ca','#e8ddff','#dff2ef'];
  const nodes=new Map(),edges=[];
  for(const n of layout.nodes){
    const i=mk('shape',{x:ox+n.x,y:oy+n.y,w:n.w,h:n.h,shape:'round',fill:colors[n.depth%colors.length],stroke:'#64748b',strokeWidth:2,text:n.text,color:'#243247',fontSize:'auto',align:'center',valign:'middle',layerName:n.text.slice(0,80)});
    nodes.set(n.id,i);
  }
  for(const n of layout.nodes)if(n.parent!==null){
    const a=nodes.get(n.parent),b=nodes.get(n.id);
    edges.push(mk('connector',{from:{id:a.id,x:a.x+a.w/2,y:a.y+a.h},to:{id:b.id,x:b.x+b.w/2,y:b.y},style:r.mode==='mindmap'?'curved':'elbow',stroke:'#64748b',strokeWidth:2,startArrow:false,endArrow:r.mode==='flow',text:''}));
  }
  const frame=mk('frame',{x:ox-40,y:oy-55,w:layout.width+80,h:layout.height+100,title:r.resource.title,fill:'#fff'});
  const list=[frame,...edges,...nodes.values()];
  mutate(()=>{addItems(list);S.sel=new Set(list.map(i=>i.id));});setToolQuiet('select');tizaResult=null;$('#tizaPanel').classList.remove('open');tizaControls();zoomToSelection();toast('Recurso editable insertado');
}
$('#aiTizaBtn').onclick=openTizaPanel;
$('#tizaClose').onclick=()=>$('#tizaPanel').classList.remove('open');
$('#tizaConnect').onclick=checkTiza;
async function connectCore(action){
  if(localAiChoosing||tizaJob||!aiApi)return;
  localAiChoosing=true;++tizaStatusEpoch;tizaControls();
  try{const state=await action();if(state){tizaResult=null;renderCoreState(state);}}
  catch(e){tizaMessage('No se pudo conectar: '+String(e.message||e).slice(0,300));}
  finally{localAiChoosing=false;tizaControls();}
}
$('#coreDiscover').onclick=()=>connectCore(()=>aiApi.discover());
$('#coreChoose').onclick=()=>connectCore(()=>aiApi.chooseDescriptor());
$('#coreSave').onclick=()=>connectCore(async()=>{
  const address=$('#coreUrl').value.trim(),key=$('#coreKey').value,model=$('#coreModel').value.trim();
  try{return await aiApi.configureManual(address,key,model);}
  finally{$('#coreKey').value='';}
});
$('#tizaTopic').oninput=tizaControls;
$('#tizaGenerate').onclick=generateTiza;
$('#tizaCancel').onclick=()=>cancelTizaGeneration();
$('#tizaInsert').onclick=insertTizaResource;
$('#brandHome').onclick=showAppAbout;
tizaControls();refreshAppDisplayName();

let updateState=null,updateBusy=false,lastNotified='';
const releasePage='https://github.com/soydarwinruiz/pizarra-local/releases';
function renderUpdate(state){
  if(!state)return;updateState=state;
  const phase=state.phase,available=!!state.canRecover||['available','downloading','ready','verifying'].includes(phase);
  $('#updateCurrent').textContent='Versión instalada: '+state.current+(state.portable?' · Portable':'');
  const labels={idle:'Todavía no se han consultado las versiones.',checking:'Buscando actualizaciones en GitHub…',current:'Ya tienes la versión más reciente disponible.',available:'Nueva versión '+state.version+(state.prerelease?' (preliminar)':'')+' · '+Math.round(state.size/1048576)+' MB.',downloading:'Descargando '+state.version+' · '+state.progress+'%',verifying:'Verificando el archivo descargado…',ready:'Descarga verificada. '+(state.portable?'Guarda el nuevo ejecutable sin reemplazar el que está abierto.':'Puedes instalarla después de guardar tu trabajo.'),error:state.error||'No se pudo completar la actualización.',unsupported:state.error||'Usa la página de descargas.'};
  $('#updateStatus').textContent=(labels[phase]||phase)+(phase==='available'&&state.error?' '+state.error:'');
  $('#updateProgress').hidden=phase!=='downloading'&&phase!=='ready';$('#updateProgress').value=state.progress||0;
  $('#updateCheck').disabled=updateBusy||['checking','downloading','ready','verifying'].includes(phase);
  $('#updateDownload').hidden=!state.canRecover;$('#updateDownload').disabled=updateBusy;$('#updateDownload').textContent=phase==='error'?'Reintentar descarga':'Descargar';
  for(const id of ['updateBrowser','updateImport']){$('#'+id).hidden=!state.canRecover;$('#'+id).disabled=updateBusy;}
  $('#updateCancel').hidden=phase!=='downloading';
  $('#updateInstall').hidden=phase!=='ready';$('#updateInstall').disabled=updateBusy;
  $('#updateInstall').textContent=state.portable?'Guardar nuevo portable':'Instalar y cerrar';
  const badge=$('#updateBtn');badge.classList.toggle('has-update',available);
  badge.title=available?'Actualización '+state.version+' disponible':'Buscar actualizaciones';
  badge.setAttribute('aria-label',badge.title);
  if(phase==='available'&&state.version!==lastNotified){lastNotified=state.version;toast('Nueva versión '+state.version+' disponible. Abre Actualizaciones (⇪).');}
}
async function updateAction(action){
  if(!updateApi||updateBusy)return;
  updateBusy=true;if(updateState)renderUpdate(updateState);
  try{
    const result=await updateApi[action]();
    if(['check','download','importLocal'].includes(action)&&result)renderUpdate(result);
    if(action==='savePortable'&&result?.ok)toast('Nueva versión portable guardada.');
  }catch(e){$('#updateStatus').textContent='No se completó la operación: '+String(e.message||e).slice(0,300);toast('No se pudo completar la actualización.');}
  finally{updateBusy=false;
    // Do not erase a transient error from the install/save dialog.
    if(updateState){$('#updateCheck').disabled=['checking','downloading','ready','verifying'].includes(updateState.phase);for(const id of ['updateInstall','updateDownload','updateBrowser','updateImport'])$('#'+id).disabled=false;}
  }
}
function openUpdatePanel(check=false){
  if(S.presenting)return;
  closeMenus();$('#lanPanel').classList.remove('open');$('#tizaPanel').classList.remove('open');
  if(check)$('#updatePanel').classList.add('open');else $('#updatePanel').classList.toggle('open');
  if(!updateApi){$('#updateCurrent').textContent='Edición HTML';$('#updateStatus').textContent='Descarga las versiones de escritorio desde GitHub.';$('#updateCheck').disabled=true;return;}
  updateApi.info().then(state=>{renderUpdate(state);if((check||state.phase==='idle')&&!updateBusy)updateAction('check');}).catch(e=>{$('#updateStatus').textContent=e.message;});
}
$('#updateBtn').onclick=()=>openUpdatePanel();
$('#updateClose').onclick=()=>$('#updatePanel').classList.remove('open');
$('#updateCheck').onclick=()=>updateAction('check');
$('#updateDownload').onclick=()=>updateAction('download');
$('#updateBrowser').onclick=()=>updateAction('browserDownload');
$('#updateImport').onclick=()=>updateAction('importLocal');
$('#updateCancel').onclick=()=>updateApi?.cancel().catch(()=>{});
$('#updateInstall').onclick=()=>updateAction(updateState?.portable?'savePortable':'install');
$('#updatePage').onclick=()=>{if(updateApi)updateApi.page().catch(e=>toast(e.message));else window.open(releasePage,'_blank','noopener');};
if(updateApi){updateApi.onState(renderUpdate);updateApi.info().then(renderUpdate).catch(()=>{});}
