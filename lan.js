'use strict';
const http=require('node:http');
const os=require('node:os');
const net=require('node:net');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');

const MAX_IMAGE=2*1024*1024, MAX_BODY=4096, MAX_PENDING=150, SESSION_MS=3*60*60*1000;
function ipv4Number(ip){
  if(net.isIP(ip)!==4)return null;
  return ip.split('.').reduce((n,p)=>(n*256+Number(p))>>>0,0);
}
function isPrivateIPv4(ip){
  if(net.isIP(ip)!==4)return false;
  const [a,b]=ip.split('.').map(Number);
  return a===10||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===169&&b===254);
}
function sameSubnet(a,b,mask){
  const x=ipv4Number(a),y=ipv4Number(b),m=ipv4Number(mask);
  return x!==null&&y!==null&&m!==null&&m!==0&&(x&m)===(y&m);
}
function listInterfaces(){
  const list=[];
  for(const [name,entries] of Object.entries(os.networkInterfaces())){
    for(const e of entries||[])if(!e.internal&&isPrivateIPv4(e.address)&&ipv4Number(e.netmask))list.push({name,address:e.address,netmask:e.netmask});
  }
  return [...new Map(list.map(i=>[i.address,i])).values()];
}
function cleanText(x,max){
  if(typeof x!=='string')return '';
  return x.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').trim().slice(0,max);
}
function tokenMatches(auth,token){
  if(typeof auth!=='string'||!auth.startsWith('Bearer '))return false;
  const a=Buffer.from(auth.slice(7)),b=Buffer.from(token);
  return a.length===b.length&&crypto.timingSafeEqual(a,b);
}
function jpegFromBase64(data){
  if(typeof data!=='string'||data.length>Math.ceil(MAX_IMAGE*4/3)+4||!(/^[A-Za-z0-9+/]+={0,2}$/.test(data)))throw Error('Imagen de vista previa no válida');
  const b=Buffer.from(data,'base64');
  if(b.length<4||b.length>MAX_IMAGE||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)throw Error('La vista previa debe ser JPEG de hasta 2 MB');
  return b;
}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
async function readBody(req){
  if(Number(req.headers['content-length']||0)>MAX_BODY){const e=Error('Aporte demasiado grande');e.status=413;throw e;}
  const parts=[];let total=0;
  for await(const chunk of req){
    total+=chunk.length;
    if(total>MAX_BODY){const e=Error('Aporte demasiado grande');e.status=413;throw e;}
    parts.push(chunk);
  }
  try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{const e=Error('JSON no válido');e.status=400;throw e;}
}
function createLanService({interfaces=listInterfaces,guestDir=path.join(__dirname,'guest'),now=Date.now}={}){
  let current=null,starting=false;
  const publicFiles=new Map([['/',['index.html','text/html; charset=utf-8']],['/guest.js',['guest.js','application/javascript; charset=utf-8']],['/guest.css',['guest.css','text/css; charset=utf-8']],['/logo.svg',['logo.svg','image/svg+xml']]]);
  const active=id=>!!current&&current.id===id&&!current.closed;
  const requireSession=id=>{if(!active(id))throw Error('La sala ya no está activa');return current;};
  function status(id){
    const s=requireSession(id);
    return {id:s.id,url:s.origin+'/#'+s.token,title:s.title,allowNotes:s.allowNotes,revision:s.revision,expires:s.expires,notes:s.notes.map(n=>({...n})),viewers:[...s.clients.values()].filter(t=>now()-t<15000).length};
  }
  async function stop(id){
    if(!current||(id&&current.id!==id))return false;
    const s=current;current=null;s.closed=true;clearTimeout(s.timer);s.frame=null;s.notes.length=0;s.clients.clear();s.rates.clear();
    await new Promise(resolve=>{s.server.close(()=>resolve());s.server.closeAllConnections?.();});
    return true;
  }
  async function handle(s,req,res){
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
    if(s.closed||now()>=s.expires){json(res,410,{error:'Sala finalizada'});return;}
    const remote=String(req.socket.remoteAddress||'').replace(/^::ffff:/,'');
    if(!sameSubnet(remote,s.address,s.netmask)||req.headers.host!==s.host||(req.headers.origin&&req.headers.origin!==s.origin)){json(res,403,{error:'Acceso fuera de la red de la sala'});return;}
    const url=new URL(req.url,s.origin);
    if(url.origin!==s.origin){json(res,400,{error:'Dirección inválida'});return;}
    const route=url.pathname;
    if(req.method==='GET'&&publicFiles.has(route)){
      const file=s.files.get(route);res.writeHead(200,{'Content-Type':file.type});res.end(file.data);return;
    }
    if(!route.startsWith('/api/')){json(res,404,{error:'No encontrado'});return;}
    if(!tokenMatches(req.headers.authorization,s.token)){json(res,401,{error:'Enlace de acceso incorrecto'});return;}
    if(req.method==='GET'&&route==='/api/state'){
      const client=String(req.headers['x-client-id']||'');
      if(/^[a-zA-Z0-9_-]{8,64}$/.test(client)){
        for(const [k,t] of s.clients)if(now()-t>=15000)s.clients.delete(k);
        if(s.clients.size<200||s.clients.has(client))s.clients.set(client,now());
      }
      json(res,200,{title:s.title,revision:s.revision,hasImage:!!s.frame,allowNotes:s.allowNotes});return;
    }
    if(req.method==='GET'&&route==='/api/image'){
      if(!s.frame){json(res,404,{error:'Aún no hay una imagen'});return;}
      res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':s.frame.length});res.end(s.frame);return;
    }
    if(req.method==='POST'&&route==='/api/note'){
      if(!s.allowNotes){json(res,403,{error:'El docente desactivó los aportes'});return;}
      if(!String(req.headers['content-type']||'').startsWith('application/json')){json(res,415,{error:'Tipo de contenido no válido'});return;}
      const t=now(),old=s.rates.get(remote)||{from:t,count:0},rate=t-old.from>=60000?{from:t,count:0}:old;
      if(rate.count>=12){json(res,429,{error:'Espera un minuto para enviar más aportes'});return;}
      s.rates.set(remote,{from:rate.from,count:rate.count+1});
      if(s.notes.length>=MAX_PENDING){json(res,429,{error:'La bandeja del docente está llena'});return;}
      const body=await readBody(req);
      if(s.closed){json(res,410,{error:'Sala finalizada'});return;}
      if(s.notes.length>=MAX_PENDING){json(res,429,{error:'La bandeja del docente está llena'});return;}
      const name=cleanText(body?.name,50)||'Participante',text=cleanText(body?.text,500);
      if(!text){json(res,400,{error:'Escribe un aporte'});return;}
      s.notes.push({id:crypto.randomUUID(),name,text,created:now()});
      json(res,201,{ok:true});return;
    }
    json(res,404,{error:'No encontrado'});
  }
  async function start(address,allowNotes,title){
    if(current||starting)throw Error('Ya hay una sala activa');
    const iface=interfaces().find(i=>i.address===address);
    if(!iface)throw Error('Selecciona una dirección de red local disponible');
    starting=true;
    let s=null;
    try{
      const files=new Map([...publicFiles].map(([route,[file,type]])=>[route,{type,data:fs.readFileSync(path.join(guestDir,file))}]));
      s={id:crypto.randomUUID(),token:crypto.randomBytes(24).toString('hex'),address,netmask:iface.netmask,title:cleanText(title,120)||'Trazo',allowNotes:allowNotes===true,expires:now()+SESSION_MS,revision:0,frame:null,files,notes:[],clients:new Map(),rates:new Map(),closed:false};
      const server=http.createServer({requestTimeout:10000,headersTimeout:8000,maxHeaderSize:8192},(req,res)=>{
        handle(s,req,res).catch(err=>{if(!res.headersSent&&!res.destroyed)json(res,err.status||400,{error:err.status?err.message:'Solicitud no válida'});else res.destroy();});
      });
      s.server=server;server.maxConnections=100;server.keepAliveTimeout=2500;server.setTimeout(15000,socket=>socket.destroy());
      await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,address,()=>{server.removeListener('error',reject);resolve();});});
      s.host=address+':'+server.address().port;s.origin='http://'+s.host;
      current=s;
      server.on('error',()=>{stop(s.id).catch(()=>{});});
      s.timer=setTimeout(()=>{stop(s.id).catch(()=>{});},SESSION_MS);s.timer.unref?.();
      return status(s.id);
    }catch(e){if(s?.server?.listening)s.server.close();throw e;}finally{starting=false;}
  }
  function publish(id,data,title){
    const s=requireSession(id);s.frame=jpegFromBase64(data);s.title=cleanText(title,120)||s.title;s.revision++;return s.revision;
  }
  function resolveNote(id,noteId){
    const s=requireSession(id),i=s.notes.findIndex(n=>n.id===noteId);
    if(i<0)return false;s.notes.splice(i,1);return true;
  }
  return {interfaces,start,stop,status,publish,resolveNote};
}
module.exports={createLanService,listInterfaces,isPrivateIPv4,sameSubnet,cleanText,tokenMatches,jpegFromBase64};
