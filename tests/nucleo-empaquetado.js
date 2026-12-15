// Prueba la misma ruta de arranque del núcleo desde el runtime Electron empaquetado.
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {createClient}=require('../nucleo-ia');
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
(async()=>{const root=await fs.mkdtemp(path.join(os.tmpdir(),'trazo-nucleo-'));const c=createClient({root,execPath:path.resolve(process.argv[2])});
  try{await c.ensure();const n=await c.status();assert.ok(n.pid>0);assert.equal(n.running,false);console.log('Núcleo empaquetado operativo, sin descargar modelo.');}
  finally{await c.stopIfIdle().catch(()=>{});for(let i=0;i<20;i++){if(!(await c.status().catch(()=>({}))).pid)break;await wait(100);}await fs.rm(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
