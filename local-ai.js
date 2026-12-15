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
async function inspectFile(file,kind,platform=process.platform,root=null){
  if(!['engine','model'].includes(kind))throw Error('Tipo de archivo no válido');
  const resolved=await fsp.realpath(file),name=path.basename(resolved).toLowerCase(),st=await fsp.stat(resolved);
  if(!st.isFile()||!st.size)throw Error('El archivo está vacío o no es un archivo');
  if(kind==='engine'&&name!==engineName(platform))throw Error('Selecciona '+engineName(platform));
  if(kind==='model'){
    if(!name.endsWith('.gguf'))throw Error('Selecciona un archivo .gguf completo, no un ZIP ni una descarga parcial');
    const fd=await fsp.open(resolved,'r');const header=Buffer.alloc(4);let bytesRead;
    try{({bytesRead}=await fd.read(header,0,4,0));}finally{await fd.close();}
    if(bytesRead!==4||header.toString('ascii')!=='GGUF'||st.size<=1024)throw Error('El archivo no tiene una cabecera GGUF válida o está incompleto');
  }
  const base=root?await fsp.realpath(root):path.dirname(resolved);
  if(!inside(base,resolved))throw Error('El archivo está fuera de la carpeta autorizada');
  return {file:resolved,root:base,size:st.size,mtime:st.mtimeMs,label:path.relative(base,resolved)};
}
async function inspectFolder(folder,{platform=process.platform,expandKnown=true}={}){
  const selected=await fsp.realpath(folder);
  if(!(await fsp.stat(selected)).isDirectory())throw Error('Selecciona una carpeta');
  if(path.parse(selected).root===selected)throw Error('Selecciona la carpeta de la IA, no toda la unidad');
  const parent=path.dirname(selected),leaf=path.basename(selected).toLowerCase();
  // Tiza guarda el motor y los GGUF en carpetas hermanas bajo ia-local.
  const root=expandKnown&&path.basename(parent).toLowerCase()==='ia-local'&&(/^(motor(?:-|$)|archivos$|modelos$)/.test(leaf))?parent:selected;
  const engines=[],models=[],invalid=[];let count=0,limited=false;
  async function walk(dir,depth){
    if(depth>5||limited)return;
    let entries;try{entries=await fsp.readdir(dir,{withFileTypes:true});}catch{if(dir===root)throw Error('No se puede abrir la carpeta');return;}
    for(const e of entries){
      if(++count>6000){limited=true;break;}
      if(e.isSymbolicLink())continue;
      const file=path.join(dir,e.name);
      if(e.isDirectory()){if(!['node_modules','.git','cache','respaldos'].includes(e.name.toLowerCase()))await walk(file,depth+1);continue;}
      if(!e.isFile())continue;
      const name=e.name.toLowerCase();
      if(name!==engineName(platform)&&!name.endsWith('.gguf'))continue;
      const kind=name===engineName(platform)?'engine':'model';
      try{const item=await inspectFile(file,kind,platform,root);(kind==='engine'?engines:models).push(item);}
      catch(e){if(invalid.length<15)invalid.push({name:path.basename(file),reason:String(e.message||e).slice(0,160)});}
    }
  }
  await walk(root,0);
  engines.sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true}));
  models.sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true}));
  return {root,selected,engines,models,invalid,limited};
}
async function validateSelection(cfg,platform=process.platform){
  if(!cfg||typeof cfg.root!=='string'||!cfg.engine||!cfg.model)throw Error('Selecciona primero el motor y el archivo GGUF');
  for(const key of ['engine','model']){
    const item=cfg[key],current=await inspectFile(item.file,key,platform,item.root||cfg.root);
    if(current.file!==item.file||current.size!==item.size||current.mtime!==item.mtime)throw Error('Los archivos de IA cambiaron. Vuelve a seleccionar y autorizar el motor y el modelo.');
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
  function scanState(){
    return {root:scan.root,selected:scan.selected||scan.root,engines:scan.engines.map((x,i)=>({index:i,label:x.label,path:x.file})),models:scan.models.map((x,i)=>({index:i,label:x.label,path:x.file,bytes:x.size})),invalid:scan.invalid||[],limited:!!scan.limited,engineIndex:scan.engineIndex||0,modelIndex:scan.modelIndex||0};
  }
  async function discover(folder){
    if(job)throw Error('Cancela la generación antes de cambiar la carpeta');
    scan=await inspectFolder(folder,{platform});
    return scanState();
  }
  async function chooseFile(kind,file){
    if(job)throw Error('Cancela la generación antes de cambiar los archivos');
    const item=await inspectFile(file,kind,platform);
    if(!scan){
      scan={root:config?.root||path.dirname(item.file),engines:[],models:[],invalid:[],limited:false};
      // Preserve the other previously authorized file if it is still valid.
      if(config)for(const k of ['engine','model'])try{
        const old=await inspectFile(config[k].file,k,platform,config[k].root||config.root);
        if(old.size===config[k].size&&old.mtime===config[k].mtime)scan[k==='engine'?'engines':'models'].push(old);
      }catch{}
    }
    const list=kind==='engine'?scan.engines:scan.models,found=list.findIndex(x=>x.file===item.file);
    const index=found<0?(list.push(item)-1):found;if(found>=0)list[found]=item;
    scan[kind==='engine'?'engineIndex':'modelIndex']=index;
    scan.invalid=[];return scanState();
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
    try{await validateSelection(config,platform);return {ok:true,installed:true,model:path.basename(config.model.file),folder:config.root,engine:path.basename(config.engine.file),enginePath:config.engine.file,modelPath:config.model.file,busy,running:!!server&&!server.done};}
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
  return {discover,chooseFile,selection,configure,status,generate,cancel,stop};
}
module.exports={createLocalAI,inspectFolder,inspectFile,validateSelection,validateTopic,promptFor,inside};
