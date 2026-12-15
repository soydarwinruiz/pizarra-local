'use strict';
const fs=require('node:fs'),path=require('node:path');
const MODES=new Set(['mindmap','flow','activity','lesson']);
function parseConnection(data){
  if(!data||data.protocol!==1||!Number.isInteger(data.port)||data.port<1024||data.port>65535||typeof data.token!=='string'||!(/^[a-f0-9]{64}$/.test(data.token)))throw Error('El archivo de conexión de Tiza no es válido');
  return {url:'http://127.0.0.1:'+data.port,token:data.token};
}
function validateTopic(mode,topic){
  if(!MODES.has(mode)||typeof topic!=='string'||!topic.trim()||topic.length>1500)throw Error('Selecciona un recurso y escribe un tema de hasta 1500 caracteres');
  return {mode,topic:topic.trim()};
}
function createTizaClient({appData,fetchImpl=fetch}){
  const file=path.join(appData,'Planeador Docente','ia-local','puente-pizarra.json');let active=null;
  function connection(){
    try{
      if(fs.statSync(file).size>4096)throw Error('Archivo de conexión demasiado grande');
      return parseConnection(JSON.parse(fs.readFileSync(file,'utf8')));
    }catch(e){if(e.code==='ENOENT')throw Error('Abre Tiza 2.10.1 o posterior y activa Ayuda → Compartir IA local con Pizarra Local.');throw e;}
  }
  async function request(route,body,signal){
    const c=connection();
    let r;
    try{
      r=await fetchImpl(c.url+route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+c.token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal,redirect:'error'});
    }catch(e){if(signal.aborted)throw Error('Solicitud cancelada o agotó el tiempo de espera');throw Error('No se pudo conectar con Tiza. Comprueba que esté abierto y que el permiso siga activo.');}
    let text='';const decoder=new TextDecoder();
    for await(const chunk of r.body){text+=decoder.decode(chunk,{stream:true});if(text.length>160000)throw Error('Respuesta demasiado extensa');}
    text+=decoder.decode();
    let d;try{d=JSON.parse(text);}catch{throw Error('Tiza respondió con un formato no válido');}
    if(!r.ok)throw Error(typeof d.error==='string'?d.error.slice(0,300):'Tiza rechazó la solicitud');
    return d;
  }
  async function status(){
    try{
      const d=await request('/status',null,AbortSignal.timeout(5000));
      if(d.protocol!==1)throw Error('Actualiza Tiza a una versión compatible');
      return {ok:true,installed:!!d.installed,model:String(d.model||'').slice(0,80),busy:!!d.busy||!!active};
    }catch(e){return {ok:false,error:String(e.message||e).slice(0,300)};}
  }
  async function generate(mode,topic){
    if(active)throw Error('Ya hay una generación en curso');
    const input=validateTopic(mode,topic),control=new AbortController();active=control;
    try{
      const d=await request('/generate',input,AbortSignal.any([control.signal,AbortSignal.timeout(20*60*1000)]));
      if(typeof d.result!=='string'||!d.result.trim()||d.result.length>64000)throw Error('El modelo no produjo un recurso válido');
      return d.result;
    }finally{if(active===control)active=null;}
  }
  function cancel(){if(!active)return false;active.abort();return true;}
  return {status,generate,cancel};
}
module.exports={createTizaClient,parseConnection,validateTopic};
