const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createCoreClient,parseDescriptor,normalizeEndpoint,normalizeToken,selectModel}=require('../core-ai-client.js');
test('contrato de descubrimiento restringido a loopback autenticado',()=>{
  const key='a'.repeat(64);
  assert.deepEqual(parseDescriptor({protocol:1,port:54321,token:key}),{baseUrl:'http://127.0.0.1:54321/v1',token:key,model:''});
  assert.equal(normalizeEndpoint('http://localhost:12345/v1/'),'http://127.0.0.1:12345/v1');
  for(const x of ['http://192.168.1.1:1234','https://127.0.0.1:1234','http://evil.test:1234','http://127.0.0.1:1234/other','http://user@127.0.0.1:1234','http://127.0.0.1:1234?x=1'])assert.throws(()=>normalizeEndpoint(x));
  assert.throws(()=>normalizeToken('bad key'));assert.throws(()=>parseDescriptor({protocol:2,port:1234,token:key}));
  assert.equal(selectModel({data:[{id:'a'},{id:'b'}]},'b'),'b');assert.throws(()=>selectModel({data:[]},''));
});
test('dos clientes comparten la misma API local; clave rotada, modelo y solicitudes editables',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'nucleo-test-')),root=path.join(dir,'Nucleo IA'),file=path.join(root,'connection.json');
  await fs.mkdir(root,{recursive:true});let token='a'.repeat(64),requests=0,posts=[];
  const server=http.createServer(async(req,res)=>{
    if(req.headers.authorization!=='Bearer '+token){res.writeHead(401);res.end();return;}
    assert.equal(req.headers['x-nucleo-client'],'Trazo');
    res.setHeader('Content-Type','application/json');
    if(req.url==='/v1/models'){res.end(JSON.stringify({data:[{id:'qwen3'}]}));return;}
    assert.equal(req.url,'/v1/chat/completions');let body='';for await(const chunk of req)body+=chunk;const d=JSON.parse(body);posts.push(d);requests++;
    res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'<think>interno</think>{"titulo":"Agua","nodos":[]}'}}]}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});await fs.rm(dir,{recursive:true,force:true});});
  const port=server.address().port,write=()=>fs.writeFile(file,JSON.stringify({protocol:1,baseUrl:'http://127.0.0.1:'+port+'/v1',token,model:'qwen3'}));
  await write();const a=createCoreClient({appData:dir,configDir:path.join(dir,'trazo')}),b=createCoreClient({appData:dir,configDir:path.join(dir,'trazo2')});
  const st=await a.status();assert.equal(st.model,'qwen3');assert.equal(st.ok,true);assert.equal('token' in st,false);
  assert.equal((await a.generate('mindmap','Agua')).startsWith('{'),true);
  token='b'.repeat(64);await write();assert.equal((await b.status()).ok,true);await b.generate('lesson','Geometría');
  assert.equal(requests,2);assert.equal(posts[0].model,'qwen3');assert.match(posts[0].messages[1].content,/Agua/);assert.equal(posts[0].stream,false);assert.equal('board' in posts[0],false);
  assert.equal((await a.status()).ok,true);
  assert.equal((await a.configureDescriptor(file)).ok,true);
  const custom=createCoreClient({appData:dir,configDir:path.join(dir,'manual'),seal:x=>Buffer.from(x).toString('base64'),unseal:x=>Buffer.from(x,'base64').toString()});
  assert.equal((await custom.configureManual('http://localhost:'+port+'/v1',token,'qwen3')).ok,true);
  const persisted=await fs.readFile(path.join(dir,'manual','nucleo-ia-client.json'),'utf8');assert.ok(!persisted.includes(token));
  const reopened=createCoreClient({appData:dir,configDir:path.join(dir,'manual'),unseal:x=>Buffer.from(x,'base64').toString()});assert.equal((await reopened.status()).ok,true);
  token='c'.repeat(64);assert.equal((await reopened.status()).ok,false);
});
