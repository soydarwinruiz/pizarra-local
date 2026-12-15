// Descarga de versiones oficiales, sin ejecutar URLs proporcionadas por el lienzo.
'use strict';
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),crypto=require('node:crypto');
const {Readable,Transform}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const REPO='soydarwinruiz/pizarra-local',PAGE='https://github.com/'+REPO+'/releases',API='https://api.github.com/repos/'+REPO+'/releases?per_page=50';
function parseVersion(s){
  const m=/^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(String(s));return m?m.slice(1).map(Number):null;
}
function compare(a,b){
  const x=parseVersion(a),y=parseVersion(b);if(!x||!y)return null;
  for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;
}
function pickRelease(list,current,portable){
  if(!Array.isArray(list))throw Error('GitHub devolvió un formato no válido');
  if(!parseVersion(current))throw Error('Versión instalada no válida');
  const candidates=[];
  for(const r of list){
    if(!r||r.draft||compare(r.tag_name,current)!==1||!Array.isArray(r.assets))continue;
    const version=parseVersion(r.tag_name).join('.'),tag='v'+version;
    if(r.tag_name!==tag)continue;
    const names=portable?['Trazo-'+version+'-portable.exe','PizarraLocal-'+version+'-portable.exe']:['Trazo.Setup.'+version+'.exe','Pizarra.Local.Setup.'+version+'.exe'];
    for(const name of names){
      const url=PAGE+'/download/'+tag+'/'+name;
      const a=r.assets.find(x=>x&&x.name===name&&x.browser_download_url===url&&Number.isSafeInteger(x.size)&&x.size>0&&x.size<=1024*1024*1024&&typeof x.digest==='string'&&/^sha256:[a-f0-9]{64}$/i.test(x.digest));
      if(!a)continue;
      candidates.push({version,tag,name,url,size:a.size,sha:a.digest.slice(7).toLowerCase(),prerelease:!!r.prerelease,page:PAGE+'/tag/'+tag});break;
    }
  }
  candidates.sort((a,b)=>compare(b.version,a.version));return candidates[0]||null;
}
function allowedDownloadUrl(value){
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com'].includes(u.hostname)&&(!u.port||u.port==='443');}catch{return false;}
}
async function verifyFile(file,asset){
  const stat=await fsp.lstat(file);if(!stat.isFile()||stat.size!==asset.size)throw Error('El archivo descargado no coincide con el tamaño oficial');
  const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))hash.update(chunk);
  if(hash.digest('hex')!==asset.sha)throw Error('La huella SHA-256 no coincide. No se puede instalar.');
  return true;
}
function createUpdater({current,portable,supported,cacheDir,fetchImpl=fetch,notify=()=>{}}){
  let candidate=null,ready=null,working=false,control=null;
  let state={current,portable,supported,phase:'idle',version:null,progress:0,error:null,prerelease:false,size:0};
  const info=()=>({...state});
  function update(patch){state={...state,...patch};try{notify(info());}catch{}return info();}
  async function check(){
    if(working||ready)return info();working=true;
    update({phase:'checking',error:null,version:null,progress:0,prerelease:false,size:0});
    try{
      if(!supported)return update({phase:'unsupported',error:'La instalación dentro de la aplicación está disponible en Windows empaquetado.'});
      const r=await fetchImpl(API,{headers:{Accept:'application/vnd.github+json','User-Agent':'Pizarra-Local-Updater'},signal:AbortSignal.timeout(20000),redirect:'error'});
      if(!r.ok)throw Error('GitHub respondió HTTP '+r.status);
      // La API de GitHub distingue versiones preliminares. Se incluyen las
      // versiones numéricas publicadas porque esta aplicación usa ese canal.
      candidate=pickRelease(await r.json(),current,portable);
      return candidate?update({phase:'available',version:candidate.version,size:candidate.size,prerelease:candidate.prerelease}):update({phase:'current'});
    }catch(e){candidate=null;return update({phase:'error',error:'No se pudo consultar GitHub: '+String(e.message||e).slice(0,180)});}
    finally{working=false;}
  }
  async function download(){
    if(working||ready)return info();
    if(!supported||!candidate)throw Error('Busca una actualización disponible primero');
    working=true;const asset=candidate,ctl=new AbortController();control=ctl;
    let dir=null;update({phase:'downloading',progress:0,error:null});
    try{
      await fsp.mkdir(cacheDir,{recursive:true,mode:0o700});dir=await fsp.mkdtemp(path.join(cacheDir,'version-'));
      const file=path.join(dir,asset.name),r=await fetchImpl(asset.url,{signal:AbortSignal.any([ctl.signal,AbortSignal.timeout(30*60*1000)]),redirect:'follow',headers:{'User-Agent':'Pizarra-Local-Updater'}});
      if(!r.ok||!r.body||!allowedDownloadUrl(r.url))throw Error('No se recibió el instalador desde GitHub');
      const declared=Number(r.headers.get('content-length')||0);if(declared&&declared!==asset.size)throw Error('El tamaño de la descarga no coincide');
      const hash=crypto.createHash('sha256');let bytes=0,last=0;
      const inspect=new Transform({transform(chunk,_enc,done){
        bytes+=chunk.length;if(bytes>asset.size){done(Error('La descarga excede el tamaño publicado'));return;}
        hash.update(chunk);const p=Math.floor(100*bytes/asset.size);
        if(p!==last){last=p;update({progress:p});}done(null,chunk);
      }});
      await pipeline(Readable.fromWeb(r.body),inspect,fs.createWriteStream(file,{flags:'wx',mode:0o600}),{signal:ctl.signal});
      if(bytes!==asset.size||hash.digest('hex')!==asset.sha)throw Error('La descarga no coincide con la huella SHA-256 publicada por GitHub');
      ready={asset,file,dir};return update({phase:'ready',progress:100,error:null});
    }catch(e){
      if(dir)await fsp.rm(dir,{recursive:true,force:true}).catch(()=>{});
      return update({phase:ctl.signal.aborted?'available':'error',progress:0,error:ctl.signal.aborted?'Descarga cancelada':String(e.message||e).slice(0,220)});
    }finally{working=false;if(control===ctl)control=null;}
  }
  function cancel(){if(!control)return false;control.abort();return true;}
  async function verified(){
    if(!ready||state.phase!=='ready')throw Error('Descarga primero la actualización');
    try{await verifyFile(ready.file,ready.asset);return {...ready};}
    catch(e){const dir=ready.dir;ready=null;await fsp.rm(dir,{recursive:true,force:true}).catch(()=>{});update({phase:'error',error:String(e.message||e),progress:0});throw e;}
  }
  return {info,check,download,cancel,verified,page:PAGE};
}
module.exports={createUpdater,parseVersion,compare,pickRelease,allowedDownloadUrl,verifyFile};
