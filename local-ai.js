'use strict';
// Only a directory chosen in the native file dialog can be approved.
// Model and executable are used in place; never modify the source directory.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),crypto=require('node:crypto');
const {createClient}=require('./nucleo-ia');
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
function promptFor({mode,topic}){
  return [{role:'system',content:'Eres un asistente didáctico. Responde en español únicamente con JSON válido: {"titulo":"título breve","nodos":[{"id":"n1","texto":"contenido breve","padre":null},{"id":"n2","texto":"contenido breve","padre":"n1"}]}. Crea de 4 a 16 nodos, una raíz inicial, padres antes de hijos, identificadores únicos, sin ciclos. Texto de cada nodo hasta 180 caracteres. No incluyas Markdown ni código.'},{role:'user',content:'Crea un '+MODES[mode]+' sobre este tema: '+JSON.stringify(topic)}];
}
async function limitedJson(r,max=180000){
  let text='';const decoder=new TextDecoder();
  for await(const chunk of r.body){text+=decoder.decode(chunk,{stream:true});if(text.length>max)throw Error('Respuesta demasiado extensa');}
  return JSON.parse(text+decoder.decode());
}
function createLocalAI({configDir,platform=process.platform,root=path.join(configDir,'nucleo-ia'),client=null}){
  const configFile=path.join(configDir,'ia-independiente.json');
  const nucleo=client||createClient({root});
  let scan=null,config=null,job=null;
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
  async function configure(cfg){
    if(job)throw Error('Cancela la generación antes de cambiar el modelo');
    await validateSelection(cfg,platform);
    await fsp.mkdir(configDir,{recursive:true});
    const temp=configFile+'.'+crypto.randomUUID()+'.tmp';
    try{await fsp.writeFile(temp,JSON.stringify(cfg),{flag:'wx',mode:0o600});await fsp.rename(temp,configFile);}
    finally{await fsp.rm(temp,{force:true}).catch(()=>{});}
    config=cfg;return status();
  }
  async function status(){
    const busy=!!job;
    try{
      await validateSelection(config,platform);const n=await nucleo.status();
      return {ok:true,installed:true,model:path.basename(config.model.file),folder:config.root,engine:path.basename(config.engine.file),enginePath:config.engine.file,modelPath:config.model.file,busy,running:n.running&&n.model===path.basename(config.model.file),sharedBusy:!!n.busy,queued:n.queued||0,maintenance:!!n.maintenance,brokerPid:n.pid||null};
    }catch(e){return {ok:false,installed:false,busy,folder:config?.root||'',error:String(e.message||e).slice(0,300)};}
  }
  async function generate(mode,topic){
    if(job)throw Error('Ya hay una generación en curso');
    const input=validateTopic(mode,topic),ctl=new AbortController();job=ctl;
    const signal=AbortSignal.any([ctl.signal,AbortSignal.timeout(20*60*1000)]);
    try{
      await validateSelection(config,platform);
      const e=config.engine,m=config.model,selection={engine:e.file,model:m.file,engineSize:e.size,engineMtime:e.mtime,modelSize:m.size,modelMtime:m.mtime};
      const r=await nucleo.chat(selection,{model:'local',stream:false,max_tokens:2300,messages:promptFor(input)},signal);
      const result=await limitedJson(r);if(!r.ok)throw Error(result.error||'Núcleo IA respondió HTTP '+r.status);
      const choice=result.choices?.[0];
      if(choice?.finish_reason==='length')throw Error('La respuesta quedó incompleta. Prueba con un tema más breve.');
      const text=choice?.message?.content;
      if(typeof text!=='string'||!text.trim()||text.length>64000)throw Error('El modelo no generó un recurso válido');
      signal.throwIfAborted();return text;
    }catch(e){if(signal.aborted)throw Error('Generación cancelada o tiempo agotado');throw e;}
    finally{if(job===ctl)job=null;}
  }
  function cancel(){if(!job)return false;job.abort();return true;}
  async function stop(){cancel();return nucleo.stopIfIdle();}
  return {discover,chooseFile,selection,configure,status,generate,cancel,stop};
}
module.exports={createLocalAI,inspectFolder,inspectFile,validateSelection,validateTopic,promptFor,inside};
