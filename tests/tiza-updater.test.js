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
