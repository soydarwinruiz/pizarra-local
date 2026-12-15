'use strict';
const $=id=>document.getElementById(id);
const token=location.hash.slice(1);
const bytes=new Uint8Array(12);crypto.getRandomValues(bytes);
const client=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
let last=-1,blobUrl=null,stopped=false,allowNotes=false;
function headers(extra={}){return {...extra,Authorization:'Bearer '+token,'X-Client-Id':client};}
function state(text){$('status').textContent=text;}
function closeRoom(message){
  stopped=true;allowNotes=false;$('contribution').hidden=true;$('board').hidden=true;$('board').removeAttribute('src');
  $('waiting').hidden=false;$('waiting').textContent=message;
  if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=null;}
  state(message);
}
async function tick(){
  if(stopped)return;
  try{
    const r=await fetch('/api/state',{headers:headers(),cache:'no-store',signal:AbortSignal.timeout(7000)});
    if(r.status===401||r.status===403||r.status===410){closeRoom('La sala no está disponible. Pide un enlace nuevo al docente.');return;}
    if(!r.ok)throw Error('No se pudo conectar');
    const d=await r.json();
    $('title').textContent=d.title+' · Aula';state('Conectado a la sala');
    allowNotes=d.allowNotes===true;$('contribution').hidden=!allowNotes;
    if(d.hasImage&&d.revision!==last){
      const im=await fetch('/api/image',{headers:headers(),cache:'no-store',signal:AbortSignal.timeout(7000)});
      if(!im.ok)throw Error('No se recibió la pizarra');
      const next=URL.createObjectURL(await im.blob()),old=blobUrl;
      blobUrl=next;$('board').src=next;$('board').hidden=false;$('waiting').hidden=true;last=d.revision;
      if(old)URL.revokeObjectURL(old);
    }
  }catch{state('Conexión interrumpida. Comprobando la red local…');}
  finally{if(!stopped)setTimeout(tick,3000);}
}
$('noteForm').addEventListener('submit',async e=>{
  e.preventDefault();if(stopped||!allowNotes)return;
  const b=$('send'),text=$('text').value.trim();if(!text)return;
  b.disabled=true;$('feedback').textContent='Enviando…';
  try{
    const r=await fetch('/api/note',{method:'POST',headers:headers({'Content-Type':'application/json'}),body:JSON.stringify({name:$('name').value,text}),signal:AbortSignal.timeout(7000)});
    const d=await r.json();
    if(!r.ok)throw Error(d.error||'No se envió');
    $('feedback').textContent='Aporte enviado para revisión.';$('text').value='';
  }catch(e){$('feedback').textContent=e.message||'No se pudo enviar. Intenta de nuevo.';}
  finally{b.disabled=false;}
});
if(!/^[a-f0-9]{48}$/.test(token))closeRoom('Abre el enlace completo que te comparte el docente.');else tick();
