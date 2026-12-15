'use strict';
// Trazo is only a client. The independent Núcleo IA owns model files,
// llama.cpp, RAM, request queue and server lifecycle.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),crypto=require('node:crypto');
const MODES={mindmap:'mapa mental con conceptos y ramas',flow:'diagrama de flujo secuencial',activity:'actividad educativa con consignas, pasos y evaluación',lesson:'plan de clase con objetivo, inicio, desarrollo, cierre y evaluación'};
function validateTopic(mode,topic){
  if(!Object.hasOwn(MODES,mode)||typeof topic!=='string'||!topic.trim()||topic.length>1500)throw Error('Selecciona un recurso y escribe un tema de hasta 1500 caracteres');
  return {mode,topic:topic.trim()};
}
function normalizeEndpoint(input){
  let u;try{u=new URL(String(input).trim());}catch{throw Error('Escribe la dirección local del Núcleo IA (http://127.0.0.1:PUERTO/v1)');}
  if(u.protocol!=='http:'||!['127.0.0.1','localhost'].includes(u.hostname)||!u.port||u.username||u.password||u.search||u.hash||!['','/','/v1','/v1/'].includes(u.pathname))throw Error('Solo se permite una dirección HTTP de este equipo, con puerto explícito y ruta /v1');
  return 'http://127.0.0.1:'+u.port+'/v1';
}
function normalizeToken(value){
  if(typeof value!=='string'||value.length<16||value.length>512||!(/^[\x21-\x7e]+$/.test(value)))throw Error('La clave local debe tener entre 16 y 512 caracteres sin espacios');
  return value;
}
function normalizeModel(value){
  if(value===undefined||value===null||value==='')return '';
  if(typeof value!=='string'||value.length>200||/[\u0000-\u001f\u007f]/.test(value))throw Error('Identificador de modelo no válido');
  return value;
}
function parseDescriptor(data){
  if(!data||data.protocol!==1)throw Error('Archivo de conexión del Núcleo IA: se requiere protocolo 1');
  let address=data.baseUrl;
  if(address===undefined&&Number.isInteger(data.port)&&data.port>0&&data.port<=65535)address='http://127.0.0.1:'+data.port+'/v1';
  return {baseUrl:normalizeEndpoint(address),token:normalizeToken(data.token),model:normalizeModel(data.model)};
}
async function readSmall(file,max=16000){
  const fd=await fsp.open(file,'r');
  try{const st=await fd.stat();if(!st.isFile()||st.size<1||st.size>max)throw Error('Archivo de configuración no válido');const data=Buffer.alloc(st.size);const {bytesRead}=await fd.read(data,0,st.size,0);if(bytesRead!==st.size)throw Error('Archivo de configuración cambió durante la lectura');return JSON.parse(data.toString('utf8'));}
  finally{await fd.close();}
}
async function limitedJson(r,max=180000){
  if(!r.body)throw Error('El Núcleo IA no devolvió una respuesta');
  const decoder=new TextDecoder();let text='';
  for await(const chunk of r.body){text+=decoder.decode(chunk,{stream:true});if(text.length>max)throw Error('Respuesta del Núcleo IA demasiado extensa');}
  try{return JSON.parse(text+decoder.decode());}catch{throw Error('El Núcleo IA respondió con un formato no válido');}
}
function promptFor({mode,topic}){
  return [{role:'system',content:'Eres un asistente didáctico. Responde en español únicamente con JSON válido: {"titulo":"título breve","nodos":[{"id":"n1","texto":"contenido breve","padre":null},{"id":"n2","texto":"contenido breve","padre":"n1"}]}. Crea de 4 a 16 nodos, una raíz inicial, padres antes de hijos, identificadores únicos, sin ciclos. Texto de cada nodo hasta 180 caracteres. No incluyas Markdown ni código.'},{role:'user',content:'Crea un '+MODES[mode]+' sobre este tema: '+JSON.stringify(topic)}];
}
function selectModel(data,preferred){
  const models=Array.isArray(data?.data)?data.data.filter(x=>x&&typeof x.id==='string'&&x.id.length>0&&x.id.length<=200&&!/[\u0000-\u001f\u007f]/.test(x.id)): [];
  if(!models.length)throw Error('El Núcleo IA no anuncia un modelo. Configura el modelo en el centro de IA.');
  if(preferred){if(!models.some(x=>x.id===preferred))throw Error('El modelo configurado ya no está disponible en el Núcleo IA');return preferred;}
  return models[0].id;
}
function createCoreClient({appData,configDir,fetchImpl=fetch,seal,unseal}){
  const defaultFile=path.join(appData,'Nucleo IA','connection.json'),configFile=path.join(configDir,'nucleo-ia-client.json');
  let config=null,active=null,changing=false,loadError=null;
  try{const st=fs.statSync(configFile);if(st.size>16000)throw Error('Configuración demasiado extensa');config=JSON.parse(fs.readFileSync(configFile,'utf8'));}catch(e){if(e.code!=='ENOENT')loadError='No se pudo leer la configuración. Vuelve a conectar el Núcleo IA.';}
  function source(){return config?.kind==='manual'?'manual':'discovery';}
  async function connection(){
    if(loadError)throw Error(loadError);
    if(config?.kind==='manual'){
      if(typeof unseal!=='function')throw Error('El almacén seguro de claves no está disponible');
      return {baseUrl:normalizeEndpoint(config.baseUrl),token:normalizeToken(unseal(config.secret)),model:normalizeModel(config.model)};
    }
    const file=config?.kind==='descriptor'?config.file:defaultFile;
    try{return parseDescriptor(await readSmall(file));}
    catch(e){if(e.code==='ENOENT')throw Error('No se encontró el Núcleo IA. Inícialo o selecciona su archivo de conexión.');throw e;}
  }
  async function persist(next){
    await fsp.mkdir(configDir,{recursive:true,mode:0o700});const tmp=configFile+'.'+crypto.randomUUID()+'.tmp';
    try{await fsp.writeFile(tmp,JSON.stringify(next),{flag:'wx',mode:0o600});await fsp.rename(tmp,configFile);}
    finally{await fsp.rm(tmp,{force:true}).catch(()=>{});}
    config=next;loadError=null;
  }
  async function configureDescriptor(file){
    if(active||changing)throw Error('Cancela la generación antes de cambiar la conexión');
    changing=true;
    try{
      const resolved=await fsp.realpath(file);
      parseDescriptor(await readSmall(resolved));
      await persist({kind:'descriptor',file:resolved});
    }finally{changing=false;}
    return status();
  }
  async function useDiscovery(){
    if(active||changing)throw Error('Cancela la generación antes de cambiar la conexión');
    changing=true;
    try{await persist({kind:'discovery'});}finally{changing=false;}
    return status();
  }
  async function configureManual(address,token,model=''){
    if(active||changing)throw Error('Cancela la generación antes de cambiar la conexión');
    changing=true;
    try{
      const baseUrl=normalizeEndpoint(address),key=normalizeToken(token),preferred=normalizeModel(model);
      if(typeof seal!=='function')throw Error('No está disponible el almacén seguro de claves. Usa el archivo de conexión del Núcleo IA.');
      const secret=seal(key);if(typeof secret!=='string'||!secret)throw Error('No se pudo proteger la clave');
      await persist({kind:'manual',baseUrl,secret,model:preferred});
    }finally{changing=false;}
    return status();
  }
  async function request(c,route,body,signal){
    let r;
    try{
      r=await fetchImpl(c.baseUrl+route,{method:body?'POST':'GET',redirect:'error',signal,headers:{Authorization:'Bearer '+c.token,'X-Nucleo-Client':'Trazo',Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
    }catch(e){
      if(signal.aborted)throw Error('Solicitud cancelada o tiempo de espera agotado');
      throw Error('No se pudo conectar con el Núcleo IA. Comprueba que esté abierto y escucha en la dirección indicada.');
    }
    if(!r.ok){
      try{await r.body?.cancel();}catch{}
      if(r.status===401||r.status===403)throw Error('El Núcleo IA no autorizó a Trazo. Actualiza la clave o el archivo de conexión.');
      if(r.status===429||r.status===503)throw Error('El Núcleo IA está ocupado o aún está iniciando. Intenta de nuevo.');
      throw Error('El Núcleo IA respondió HTTP '+r.status);
    }
    return limitedJson(r);
  }
  async function status(){
    const initial={busy:!!active,source:source(),baseUrl:config?.kind==='manual'?config.baseUrl:'',descriptor:config?.kind==='descriptor'?config.file:defaultFile};
    try{
      const c=await connection();
      const d=await request(c,'/models',null,AbortSignal.timeout(8000)),model=selectModel(d,c.model);
      return {...initial,ok:true,installed:true,baseUrl:c.baseUrl,model};
    }catch(e){return {...initial,ok:false,installed:false,error:String(e.message||e).slice(0,300)};}
  }
  async function generate(mode,topic){
    if(active||changing)throw Error('Ya hay una generación o cambio de conexión en curso');
    const input=validateTopic(mode,topic),ctl=new AbortController();active=ctl;
    const signal=AbortSignal.any([ctl.signal,AbortSignal.timeout(20*60*1000)]);
    try{
      const c=await connection(),model=selectModel(await request(c,'/models',null,signal),c.model);
      const d=await request(c,'/chat/completions',{model,messages:promptFor(input),temperature:0.3,max_tokens:2300,stream:false},signal);
      signal.throwIfAborted();
      const choice=d.choices?.[0],text=choice?.message?.content;
      if(choice?.finish_reason==='length')throw Error('La respuesta quedó incompleta. Prueba con un tema más breve.');
      if(typeof text!=='string'||!text.trim()||text.length>64000)throw Error('El Núcleo IA no produjo un recurso válido');
      return text.replace(/^\s*<think>[\s\S]*?<\/think>\s*/i,'').trim();
    }finally{if(active===ctl)active=null;}
  }
  function cancel(){if(!active)return false;active.abort();return true;}
  return {status,generate,cancel,configureDescriptor,useDiscovery,configureManual};
}
module.exports={createCoreClient,parseDescriptor,normalizeEndpoint,normalizeToken,validateTopic,selectModel};
