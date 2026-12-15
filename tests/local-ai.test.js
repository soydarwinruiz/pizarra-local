const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events');
const {inspectFolder,validateSelection,createLocalAI,validateTopic}=require('../local-ai.js');
async function fixture(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'pizarra-local-ia-')),folder=path.join(root,'ia-local'),engine=path.join(folder,'motor-b12815'),models=path.join(folder,'archivos');
  t.after(()=>fs.rm(root,{recursive:true,force:true}));await fs.mkdir(engine,{recursive:true});await fs.mkdir(models,{recursive:true});
  await fs.writeFile(path.join(engine,'llama-server.exe'),'test');
  await fs.writeFile(path.join(models,'Qwen3-4B-Q4_K_M.gguf'),Buffer.concat([Buffer.from('GGUF'),Buffer.alloc(2048)]));
  await fs.writeFile(path.join(models,'invalid.gguf'),Buffer.alloc(2048));
  await fs.writeFile(path.join(folder,'datos.json'),'{"sensitive":"not used"}');
  return {root,folder,engine,models};
}
test('descubre motor y GGUF en la carpeta de IA sin ejecutar ni copiar',async t=>{
  const f=await fixture(t),r=await inspectFolder(f.folder,{platform:'win32'});
  assert.equal(r.engines.length,1);assert.equal(r.models.length,1);assert.match(r.models[0].label,/Qwen3/);
  assert.equal(r.root,await fs.realpath(f.folder));
  const cfg={root:r.root,engine:r.engines[0],model:r.models[0]};
  assert.equal(await validateSelection(cfg,'win32'),cfg);
  await fs.appendFile(cfg.model.file,'change');await assert.rejects(validateSelection(cfg,'win32'));
});
test('motor independiente: configura, inicia loopback, genera y cierra',async t=>{
  const f=await fixture(t);let spawnArgs,spawnCount=0,killed=false,posted;
  const ai=createLocalAI({configDir:path.join(f.root,'config'),platform:'win32',portImpl:async()=>54321,
    spawnImpl:(exe,args,opts)=>{spawnCount++;spawnArgs={exe,args,opts};const c=new EventEmitter();c.stderr=new EventEmitter();c.kill=()=>{killed=true;queueMicrotask(()=>c.emit('exit',0));};return c;},
    fetchImpl:async(url,opt)=>{assert.ok(url.startsWith('http://127.0.0.1:54321/'));assert.match(opt.headers.Authorization,/^Bearer [a-f0-9]{64}$/);if(url.endsWith('/v1/models'))return new Response(JSON.stringify({data:[{id:'local'}]}));posted=JSON.parse(opt.body);return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"titulo":"Agua"}'}}]}));}
  });
  t.after(()=>ai.stop());
  assert.equal((await ai.status()).installed,false);
  const d=await ai.discover(f.folder);assert.equal(d.models.length,1);assert.equal(spawnCount,0);
  const cfg=ai.selection(0,0);await ai.configure(cfg);assert.equal(spawnCount,0);
  assert.equal(await ai.generate('mindmap','Agua'),'{"titulo":"Agua"}');
  assert.equal(spawnCount,1);assert.equal(spawnArgs.opts.shell,false);assert.ok(spawnArgs.args.includes('127.0.0.1'));assert.ok(spawnArgs.args.includes(cfg.model.file));assert.match(posted.messages[1].content,/Agua/);
  await ai.stop();assert.equal(killed,true);assert.equal((await ai.status()).running,false);
  const reopened=createLocalAI({configDir:path.join(f.root,'config'),platform:'win32'});assert.equal((await reopened.status()).installed,true);
});
test('validación de temas y selección explícita',()=>{assert.throws(()=>validateTopic('otro','agua'));assert.throws(()=>validateTopic('flow','a'.repeat(1501)));assert.equal(validateTopic('lesson',' Agua ').topic,'Agua');});
