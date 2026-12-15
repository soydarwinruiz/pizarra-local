// Electron UI smoke test in an isolated profile. Never touches the user's boards.
const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trazo-toolbar-'));
app.setPath('userData',dir);app.setPath('sessionData',dir);
let win;const timeout=setTimeout(()=>{console.error('Toolbar smoke test timed out');app.exit(1);},45000);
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
  assert.equal(result.count,15);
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
  await verify(1440,false);await verify(1120,false);await verify(900,true);await verify(420,true);
  const timer=await win.webContents.executeJavaScript('(()=>{timerStart(1);const running=!!document.querySelector("#timerBtn svg")&&document.querySelector("#timerValue").textContent.length>0;timerReset();return {running,reset:!!document.querySelector("#timerBtn svg")&&!document.querySelector("#timerValue").textContent};})()');
  assert.deepEqual(timer,{running:true,reset:true});
  console.log('Trazo: 15 iconos monocromos, una fila a 1440/1120/900/420 px, modo oscuro, temporizador y desplazamiento OK');
  clearTimeout(timeout);win.destroy();app.exit(0);
}).catch(e=>{console.error(e);clearTimeout(timeout);app.exit(1);});
