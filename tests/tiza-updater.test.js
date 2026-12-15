const test=require('node:test'),assert=require('node:assert/strict');
const {parseConnection,validateTopic}=require('../tiza-client.js');
const {parseVersion,compare,pickRelease,allowedDownloadUrl,verifyFile}=require('../updater.js');
const crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
test('la IA solo puede conectarse al loopback con token válido',()=>{
  const c=parseConnection({protocol:1,port:45678,token:'a'.repeat(64),url:'https://example.com'});
  assert.equal(c.url,'http://127.0.0.1:45678');assert.equal(c.token,'a'.repeat(64));
  for(const x of [{protocol:1,port:0,token:'a'.repeat(64)},{protocol:1,port:8888,token:'short'},{protocol:2,port:8888,token:'a'.repeat(64)}])assert.throws(()=>parseConnection(x));
  assert.deepEqual(validateTopic('mindmap',' Agua '),{mode:'mindmap',topic:'Agua'});
  assert.throws(()=>validateTopic('otro','Agua'));assert.throws(()=>validateTopic('flow','x'.repeat(1501)));
});
const base='https://github.com/soydarwinruiz/pizarra-local/releases/download/';
function release(version,portable=false){
  const name=portable?'PizarraLocal-'+version+'-portable.exe':'Pizarra.Local.Setup.'+version+'.exe';
  return {tag_name:'v'+version,draft:false,prerelease:true,assets:[{name,browser_download_url:base+'v'+version+'/'+name,size:123,digest:'sha256:'+'a'.repeat(64)}]};
}
test('actualizaciones: versión numérica, canal preliminar y archivo exacto',()=>{
  assert.deepEqual(parseVersion('v1.10.1'),[1,10,1]);assert.equal(compare('1.10.0','1.9.9'),1);
  assert.equal(compare('1.1.1','1.1.1'),0);assert.equal(compare('bad','1.0.0'),null);
  const list=[release('1.5.0'),release('1.9.0'),release('1.10.0'),{...release('2.0.0'),draft:true},release('1.11.0',true)];
  assert.equal(pickRelease(list,'1.6.0',false).version,'1.10.0');assert.equal(pickRelease(list,'1.6.0',true).version,'1.11.0');
  assert.equal(pickRelease([release('1.6.0')],'1.6.0',false),null);
  const bad=release('2.0.0');bad.assets[0].browser_download_url='https://example.com/setup.exe';assert.equal(pickRelease([bad],'1.6.0',false),null);
  const noHash=release('2.0.0');delete noHash.assets[0].digest;assert.equal(pickRelease([noHash],'1.6.0',false),null);
  assert.equal(allowedDownloadUrl('https://release-assets.githubusercontent.com/a'),true);
  assert.equal(allowedDownloadUrl('https://github.com.evil.test/a'),false);assert.equal(allowedDownloadUrl('http://github.com/a'),false);
});
test('el ejecutable solo se acepta si coinciden tamaño y SHA-256',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pizarra-update-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'setup.exe'),data=Buffer.from('prueba');fs.writeFileSync(file,data);
  const asset={size:data.length,sha:crypto.createHash('sha256').update(data).digest('hex')};
  assert.equal(await verifyFile(file,asset),true);await assert.rejects(verifyFile(file,{...asset,size:1}));await assert.rejects(verifyFile(file,{...asset,sha:'0'.repeat(64)}));
});

test('cliente Tiza envía solo el tema y recibe un borrador por loopback',async t=>{
  const {createTizaClient}=require('../tiza-client.js');
  const http=require('node:http'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'pizarra-tiza-')),token='a'.repeat(64);
  const dataDir=path.join(dir,'Planeador Docente','ia-local');fs.mkdirSync(dataDir,{recursive:true});
  let requestBody;
  const server=http.createServer(async(req,res)=>{
    assert.equal(req.headers.authorization,'Bearer '+token);
    res.setHeader('Content-Type','application/json');
    if(req.url==='/status'){res.end(JSON.stringify({protocol:1,installed:true,model:'Qwen3 4B',busy:false}));return;}
    let body='';for await(const c of req)body+=c;requestBody=JSON.parse(body);
    res.end(JSON.stringify({result:JSON.stringify({titulo:'Agua',nodos:[{id:'r',texto:'Agua',padre:null},{id:'h',texto:'Hielo',padre:'r'}]})}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});fs.rmSync(dir,{recursive:true,force:true});});
  fs.writeFileSync(path.join(dataDir,'puente-pizarra.json'),JSON.stringify({protocol:1,port:server.address().port,token}));
  const client=createTizaClient({appData:dir});
  assert.equal((await client.status()).model,'Qwen3 4B');
  assert.equal(JSON.parse(await client.generate('mindmap','Agua')).titulo,'Agua');
  assert.deepEqual(requestBody,{mode:'mindmap',topic:'Agua'});
});
test('descarga completa: se verifica y rechaza una respuesta alterada',async t=>{
  const {createUpdater}=require('../updater.js'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'pizarra-updater-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const data=Buffer.from('instalador de prueba'),r=release('1.7.0');r.assets[0].size=data.length;r.assets[0].digest='sha256:'+crypto.createHash('sha256').update(data).digest('hex');
  let corrupted=false;
  const fetchImpl=async url=>{
    if(url.includes('api.github.com'))return new Response(JSON.stringify([r]),{headers:{'Content-Type':'application/json'}});
    const bytes=corrupted?Buffer.alloc(data.length,42):data;
    return {ok:true,url:r.assets[0].browser_download_url,headers:new Headers({'content-length':String(bytes.length)}),body:new Response(bytes).body};
  };
  const make=()=>createUpdater({current:'1.6.0',portable:false,supported:true,cacheDir:dir,fetchImpl});
  const good=make();assert.equal((await good.check()).phase,'available');assert.equal((await good.download()).phase,'ready');
  const verified=await good.verified();assert.deepEqual(fs.readFileSync(verified.file),data);
  corrupted=true;const bad=make();await bad.check();assert.equal((await bad.download()).phase,'error');await assert.rejects(bad.verified());
});

test('actualizador reconoce Trazo y conserva compatibilidad con Pizarra Local',()=>{
  const r=release('1.8.0'),a={...r.assets[0],name:'Trazo.Setup.1.8.0.exe',browser_download_url:base+'v1.8.0/Trazo.Setup.1.8.0.exe'};
  r.assets.unshift(a);assert.equal(pickRelease([r],'1.7.0',false).name,a.name);
  const p=release('1.8.0',true),pa={...p.assets[0],name:'Trazo-1.8.0-portable.exe',browser_download_url:base+'v1.8.0/Trazo-1.8.0-portable.exe'};
  p.assets.unshift(pa);assert.equal(pickRelease([p],'1.7.0',true).name,pa.name);
  assert.equal(pickRelease([release('1.8.0')],'1.7.0',false).name,'Pizarra.Local.Setup.1.8.0.exe');
});

test('descarga oficial acepta respuesta sin URL y redirección CDN comprobada',async t=>{
  const {createUpdater}=require('../updater.js'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'trazo-update-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const data=Buffer.from('binario validado'),rel=release('1.9.0'),a=rel.assets[0];a.id=123;a.size=data.length;a.digest='sha256:'+crypto.createHash('sha256').update(data).digest('hex');
  const cdn='https://release-assets.githubusercontent.com/abc?signature=opaque';
  const calls=[];
  const fetchImpl=async(url,options)=>{
    calls.push(url);
    if(url.includes('releases?'))return new Response(JSON.stringify([rel]));
    assert.equal(options.redirect,'manual');
    if(url===a.browser_download_url)return new Response('',{status:403});
    if(url.endsWith('/releases/assets/123'))return new Response(null,{status:302,headers:{Location:cdn}});
    assert.equal(url,cdn);return new Response(data,{headers:{'Content-Type':'application/octet-stream'}});
  };
  const updater=createUpdater({current:'1.8.0',portable:false,supported:true,cacheDir:dir,fetchImpl});
  assert.equal((await updater.check()).phase,'available');
  assert.equal((await updater.download()).phase,'ready');
  assert.deepEqual(fs.readFileSync((await updater.verified()).file),data);
  assert.equal(calls.length,4);
});
test('rechaza redirecciones fuera de GitHub y permite recuperar archivo local verificado',async t=>{
  const {createUpdater}=require('../updater.js'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'trazo-update-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const data=Buffer.from('descarga de navegador'),rel=release('1.9.0'),a=rel.assets[0];a.size=data.length;a.digest='sha256:'+crypto.createHash('sha256').update(data).digest('hex');
  const file=path.join(dir,'download.exe');fs.writeFileSync(file,data);
  let calls=0;
  const fetchImpl=async url=>{
    calls++;if(url.includes('releases?'))return new Response(JSON.stringify([rel]));
    assert.equal(url,a.browser_download_url);return new Response(null,{status:302,headers:{Location:'https://example.com/malware.exe'}});
  };
  const updater=createUpdater({current:'1.8.0',portable:false,supported:true,cacheDir:dir,fetchImpl});
  await updater.check();const failed=await updater.download();assert.equal(failed.phase,'error');assert.equal(failed.canRecover,true);assert.equal(calls,2);assert.equal(updater.downloadUrl(),a.browser_download_url);
  assert.equal((await updater.importLocal(file)).phase,'ready');assert.deepEqual(fs.readFileSync((await updater.verified()).file),data);
});
