// Electron UI smoke test in an isolated profile. Never touches the user's boards.
const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trazo-toolbar-'));
app.setPath('userData',dir);app.setPath('sessionData',dir);
let win;const timeout=setTimeout(()=>{console.error('Toolbar smoke test timed out');app.exit(1);},90000);
async function verify(width,dark){
  win.setContentSize(width,820);
  const result=await win.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{'+
    'document.body.classList.toggle("dark",'+JSON.stringify(dark)+');'+
    'const bar=document.getElementById("topRight"),buttons=[...bar.querySelectorAll("button")];'+
    'const active=document.getElementById("lanBtn"),update=document.getElementById("updateBtn");active.classList.add("active");update.classList.add("has-update");'+
    'const colors=buttons.map(b=>getComputedStyle(b.querySelector("svg")).stroke);'+
    'const tops=buttons.map(b=>Math.round(b.getBoundingClientRect().top));'+
    'const left=bar.getBoundingClientRect(),board=document.getElementById("topLeft").getBoundingClientRect();'+
    'resolve({count:buttons.length,colors,tops,wrap:getComputedStyle(bar).flexWrap,scroll:bar.scrollWidth>bar.clientWidth,viewport:innerWidth,right:left.right,overlap:left.top<board.bottom&&left.left<board.right&&left.right>board.left});'+
    '})))');
  assert.equal(result.count,16);
  assert.equal(new Set(result.colors).size,1,JSON.stringify(result.colors));
  assert.equal(new Set(result.tops).size,1,JSON.stringify(result.tops));
  assert.equal(result.wrap,'nowrap');
  assert.equal(result.overlap,false,JSON.stringify(result));
  assert.ok(result.right<=result.viewport+1);
  if(width===420)assert.ok(result.scroll);
}
app.whenReady().then(async()=>{
  win=new BrowserWindow({show:false,width:1440,height:820,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  await win.loadFile(path.join(__dirname,'..','index.html'));
  const home=await win.webContents.executeJavaScript('(async()=>{for(let i=0;i<100&&!homeVisible();i++)await new Promise(r=>setTimeout(r,100));if(!homeVisible())throw Error("Home not visible");for(let i=0;i<100&&!document.querySelector("[data-project]");i++)await new Promise(r=>setTimeout(r,50));const count=document.querySelectorAll("[data-project]").length,initial=S.board.id;document.getElementById("homeSearch").value="__sin_resultados__";await renderHome();const empty=!!document.querySelector(".home-empty");document.getElementById("homeSearch").value="";await renderHome();await boardLibraryAction(initial,undefined);return {count,empty,opened:!homeVisible(),same:S.board.id===initial};})()');
  assert.ok(home.count>=1);assert.equal(home.empty,true);assert.equal(home.opened,true);assert.equal(home.same,true);
  await verify(1440,false);await verify(1120,false);await verify(900,true);await verify(420,true);
  const timer=await win.webContents.executeJavaScript('(()=>{timerStart(1);const running=!!document.querySelector("#timerBtn svg")&&document.querySelector("#timerValue").textContent.length>0;timerReset();return {running,reset:!!document.querySelector("#timerBtn svg")&&!document.querySelector("#timerValue").textContent};})()');
  assert.deepEqual(timer,{running:true,reset:true});
  const workspace=await win.webContents.executeJavaScript('(async()=>{for(let i=0;i<50&&!S.board;i++)await new Promise(r=>setTimeout(r,100));if(!S.board)throw Error("Board not loaded");const n=S.items.length;showWorkspaceSettings();document.getElementById("wsMode").value="fixed";document.getElementById("wsMode").onchange();document.getElementById("wsPreset").value="letter";document.getElementById("wsPreset").onchange();document.getElementById("wsApply").click();const page=workspaceRect(),cv=renderToCanvas(false),saved=await saveNow(),stored=await Store.get(S.board.id);const dimensions=[cv.width,cv.height];cv.width=cv.height=1;const pdf=PizarraCore.rasterPDF([pdfPageJPEG(page,S.items.filter(i=>!i.hidden&&i.type!=="comment"))]);const header=new TextDecoder().decode(pdf.subarray(0,8));const L=await loadPdfJs(),doc=await L.getDocument({data:pdf,isEvalSupported:false}).promise,p=await doc.getPage(1),v=p.getViewport({scale:1}),media=[v.width,v.height],pages=doc.numPages;await doc.destroy();return {page,dimensions,saved,stored:stored.workspace,sameCount:n===S.items.length,pdf:header,media,pages};})()');
  assert.deepEqual(workspace.dimensions,[816,1056]);assert.equal(workspace.saved,true);assert.deepEqual(workspace.stored,workspace.page);assert.equal(workspace.sameCount,true);assert.equal(workspace.pdf,'%PDF-1.4');assert.deepEqual(workspace.media,[612,792]);assert.equal(workspace.pages,1);
  console.log('Trazo: 16 iconos monocromos, una fila a 1440/1120/900/420 px, modo oscuro, temporizador y desplazamiento OK');
  clearTimeout(timeout);win.destroy();app.exit(0);
}).catch(e=>{console.error(e);clearTimeout(timeout);app.exit(1);});
