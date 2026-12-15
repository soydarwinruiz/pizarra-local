'use strict';
// Only a directory chosen in the native file dialog can be approved.
// Model and executable are used in place; never modify the source directory.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),net=require('node:net'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const MODES={mindmap:'mapa mental con conceptos y ramas',flow:'diagrama de flujo secuencial',activity:'actividad educativa con consignas, pasos y evaluación',lesson:'plan de clase con objetivo, inicio, desarrollo, cierre y evaluación'};
function validateTopic(mode,topic){
  if(!Object.hasOwn(MODES,mode)||typeof topic!=='string'||!topic.trim()||topic.length>1500)throw Error('Selecciona un recurso y escribe un tema de hasta 1500 caracteres');
  return {mode,topic:topic.trim()};
}
function inside(root,file){const r=path.relative(root,file);return !!r&&!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r);}
function engineName(platform){return platform==='win32'?'llama-server.exe':'llama-server';}
async function inspectFolder(folder,{platform=process.platform}={}){
  const root=await fsp.realpath(folder);
  if(!(await fsp.stat(root)).isDirectory())throw Error('Selecciona una carpeta');
  if(path.parse(root).root===root)throw Error('Selecciona la carpeta de la IA, no toda la unidad');
  const engines=[],models=[];let count=0,limited=false;
  async function walk(dir,depth){
    if(depth>4||limited)return;
    let entries;try{entries=await fsp.readdir(dir,{withFileTypes:true});}catch{if(dir===root)throw Error('No se puede abrir la carpeta');return;}
    for(const e of entries){
      if(++count>4000){limited=true;break;}
      if(e.isSymbolicLink())continue;
      const file=path.join(dir,e.name);
      if(e.isDirectory()){if(!['node_modules','.git','cache','respaldos'].includes(e.name.toLowerCase()))await walk(file,depth+1);continue;}
      if(!e.isFile())continue;
      const name=e.name.toLowerCase();
      if(name!==engineName(platform)&&!name.endsWith('.gguf'))continue;
      const stat=await fsp.stat(file);
      if(!stat.size)continue;
      if(name===engineName(platform))engines.push({file,size:stat.size,mtime:stat.mtimeMs,label:path.relative(root,file)});
      else{
        // A real GGUF starts with its magic number. Reject ZIP, HTML and partial files.
        const fd=await fsp.open(file,'r');let header=Buffer.alloc(4),bytesRead=0;
        try{({bytesRead}=await fd.read(header,0,4,0));}finally{await fd.close();}
        if(bytesRead===4&&header.toString('ascii')==='GGUF'&&stat.size>1024)models.push({file,size:stat.size,mtime:stat.mtimeMs,label:path.relative(root,file)});
      }
    }
  }
  await walk(root,0);
  engines.sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true}));
  models.sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true}));
  // The installer of Tiza stores its engine and downloaded models in subfolders.
  // Never read its database or its settings; the teacher picks the desired model.
  return {root,engines,models,limited};
}
async function validateSelection(cfg,platform=process.platform){
  if(!cfg||typeof cfg.root!=='string'||!cfg.engine||!cfg.model)throw Error('Selecciona primero la carpeta del motor y del modelo');
  const root=await fsp.realpath(cfg.root);
  for(const [key,expected] of [['engine',engineName(platform)],['model','.gguf']]){
    const item=cfg[key],file=await fsp.realpath(item.file),name=path.basename(file).toLowerCase(),st=await fsp.stat(file);
    if(file!==item.file||!inside(root,file)||!st.isFile()||(key==='engine'?name!==expected:!name.endsWith(expected))||st.size!==item.size||st.mtimeMs!==item.mtime)throw Error('Los archivos de IA cambiaron. Vuelve a seleccionar y autorizar la carpeta.');
  }
  return cfg;
}
function freePort(){
  return new Promise((resolve,reject)=>{
    const s=net.createServer();s.unref();s.once('error',reject);
    s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(e=>e?reject(e):resolve(port));});
  });
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function promptFor({mode,topic}){
  return [{role:'system',content:'Eres un asistente didáctico. Responde en español únicamente con JSON válido: {"titulo":"título breve","nodos":[{"id":"n1","texto":"contenido breve","padre":null},{"id":"n2","texto":"contenido breve","padre":"n1"}]}. Crea de 4 a 16 nodos, una raíz inicial, padres antes de hijos, identificadores únicos, sin ciclos. Texto de cada nodo hasta 180 caracteres. No incluyas Markdown ni código.'},{role:'user',content:'Crea un '+MODES[mode]+' sobre este tema: '+JSON.stringify(topic)}];
}
async function limitedJson(r,max=180000){
  let text='';const decoder=new TextDecoder();
  for await(const chunk of r.body){text+=decoder.decode(chunk,{stream:true});if(text.length>max)throw Error('Respuesta demasiado extensa');}
  return JSON.parse(text+decoder.decode());
}
function createLocalAI({configDir,platform=process.platform,fetchImpl=fetch,spawnImpl=spawn,portImpl=freePort}){
  const configFile=path.join(configDir,'ia-independiente.json');
  let scan=null,config=null,job=null,server=null,idle=null;
  try{const st=fs.statSync(configFile);if(st.size<16000)config=JSON.parse(fs.readFileSync(configFile,'utf8'));}catch{}
  async function discover(folder){
    if(job)throw Error('Cancela la generación antes de cambiar la carpeta');
    scan=await inspectFolder(folder,{platform});
    return {root:scan.root,engines:scan.engines.map((x,i)=>({index:i,label:x.label})),models:scan.models.map((x,i)=>({index:i,label:x.label,bytes:x.size})),limited:scan.limited};
  }
  function selection(engineIndex,modelIndex){
    if(!scan||!Number.isInteger(engineIndex)||!Number.isInteger(modelIndex)||!scan.engines[engineIndex]||!scan.models[modelIndex])throw Error('Selecciona el motor y el modelo detectados');
    return {root:scan.root,engine:{...scan.engines[engineIndex]},model:{...scan.models[modelIndex]}};
  }
  async function stopEngine(){
    clearTimeout(idle);idle=null;
    const s=server;server=null;
    if(!s||s.done)return;
    const child=s.child;
    await new Promise(resolve=>{
      let done=false;const finish=()=>{if(!done){done=true;clearTimeout(timer);resolve();}};
      const timer=setTimeout(()=>{try{child.kill('SIGKILL');}catch{}finish();},3500);
      child.once('exit',finish);child.once('error',finish);
      try{child.kill();}catch{finish();}
    });
  }
  async function configure(cfg){
    if(job)throw Error('Cancela la generación antes de cambiar el modelo');
    await validateSelection(cfg,platform);await stopEngine();
    await fsp.mkdir(configDir,{recursive:true});
    const temp=configFile+'.'+crypto.randomUUID()+'.tmp';
    try{await fsp.writeFile(temp,JSON.stringify(cfg),{flag:'wx',mode:0o600});await fsp.rename(temp,configFile);}
    finally{await fsp.rm(temp,{force:true}).catch(()=>{});}
    config=cfg;return status();
  }
  async function status(){
    const busy=!!job;
    try{await validateSelection(config,platform);return {ok:true,installed:true,model:path.basename(config.model.file),folder:config.root,engine:path.basename(config.engine.file),busy,running:!!server&&!server.done};}
    catch(e){return {ok:false,installed:false,busy,folder:config?.root||'',error:String(e.message||e).slice(0,300)};}
  }
  async function ensure(signal){
    signal.throwIfAborted();
    await validateSelection(config,platform);
    if(server&&!server.done)return server;
    await stopEngine();const port=await portImpl();signal.throwIfAborted();
    const token=crypto.randomBytes(32).toString('hex'),exe=config.engine.file,model=config.model.file;
    const env={...process.env};for(const k of Object.keys(env))if(/^LLAMA_(ARG_|API_KEY)/i.test(k))delete env[k];
    if(platform!=='win32')env.LD_LIBRARY_PATH=path.dirname(exe);
    const args=['-m',model,'--host','127.0.0.1','--port',String(port),'-c','8192','--parallel','1','--jinja','--api-key',token,'--reasoning-budget','0'];
    const child=spawnImpl(exe,args,{cwd:path.dirname(exe),windowsHide:true,shell:false,stdio:['ignore','ignore','pipe'],env});
    const s={child,done:false,log:'',url:'http://127.0.0.1:'+port,token};
    server=s;
    child.stderr?.on('data',d=>{s.log=(s.log+String(d)).slice(-1600);});
    child.on('error',e=>{s.done=true;s.log=String(e.message);});
    child.on('exit',()=>{s.done=true;});
    const limit=Date.now()+240000;
    try{
      while(Date.now()<limit){
        signal.throwIfAborted();
        if(s.done)throw Error('El motor no pudo arrancar. Comprueba la versión de llama.cpp, las bibliotecas y la memoria disponible. '+s.log.slice(-220));
        try{
          // /v1/models is protected by the randomly generated API key.
          const r=await fetchImpl(s.url+'/v1/models',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.any([signal,AbortSignal.timeout(2000)]),redirect:'error'});
          if(r.ok&&!s.done){const d=await limitedJson(r,30000);if(Array.isArray(d.data)&&d.data.length)return s;}
        }catch(e){signal.throwIfAborted();}
        await wait(500);
      }
      throw Error('El modelo no terminó de cargar. Cierra otros programas o prueba un modelo más ligero.');
    }catch(e){if(server===s)await stopEngine();throw e;}
  }
  async function generate(mode,topic){
    if(job)throw Error('Ya hay una generación en curso');
    const input=validateTopic(mode,topic),ctl=new AbortController();job=ctl;clearTimeout(idle);
    const signal=AbortSignal.any([ctl.signal,AbortSignal.timeout(20*60*1000)]);
    try{
      const s=await ensure(signal);
      const r=await fetchImpl(s.url+'/v1/chat/completions',{method:'POST',redirect:'error',signal,headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},body:JSON.stringify({model:'local',stream:false,temperature:0.3,max_tokens:2300,chat_template_kwargs:{enable_thinking:false},response_format:{type:'json_object'},messages:promptFor(input)})});
      if(!r.ok)throw Error('El motor local respondió HTTP '+r.status);
      const result=await limitedJson(r),choice=result.choices?.[0];
      if(choice?.finish_reason==='length')throw Error('La respuesta quedó incompleta. Prueba con un tema más breve.');
      const text=choice?.message?.content;
      if(typeof text!=='string'||!text.trim()||text.length>64000)throw Error('El modelo no generó un recurso válido');
      signal.throwIfAborted();return text;
    }catch(e){await stopEngine();if(signal.aborted)throw Error('Generación cancelada o tiempo agotado');throw e;}
    finally{if(job===ctl)job=null;if(server&&!server.done){idle=setTimeout(()=>stopEngine().catch(()=>{}),5*60000);idle.unref?.();}}
  }
  function cancel(){if(!job)return false;job.abort();return true;}
  async function stop(){cancel();await stopEngine();}
  return {discover,selection,configure,status,generate,cancel,stop};
}
module.exports={createLocalAI,inspectFolder,validateSelection,validateTopic,promptFor,inside};
