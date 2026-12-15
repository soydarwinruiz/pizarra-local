'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('PizarraLAN',{
  interfaces:()=>ipcRenderer.invoke('pizarra-lan:interfaces'),
  start:(address,allowNotes,title)=>ipcRenderer.invoke('pizarra-lan:start',address,allowNotes,title),
  stop:id=>ipcRenderer.invoke('pizarra-lan:stop',id),
  status:id=>ipcRenderer.invoke('pizarra-lan:status',id),
  publish:(id,data,title)=>ipcRenderer.invoke('pizarra-lan:publish',id,data,title),
  resolveNote:(id,noteId)=>ipcRenderer.invoke('pizarra-lan:resolve',id,noteId)
});

contextBridge.exposeInMainWorld('PizarraAI',{
  status:()=>ipcRenderer.invoke('pizarra-ai:status'),
  discover:()=>ipcRenderer.invoke('pizarra-ai:discover'),
  chooseDescriptor:()=>ipcRenderer.invoke('pizarra-ai:chooseDescriptor'),
  configureManual:(address,key,model)=>ipcRenderer.invoke('pizarra-ai:configureManual',address,key,model),
  generate:(mode,topic)=>ipcRenderer.invoke('pizarra-ai:generate',mode,topic),
  cancel:()=>ipcRenderer.invoke('pizarra-ai:cancel')
});
contextBridge.exposeInMainWorld('PizarraUpdates',{
  info:()=>ipcRenderer.invoke('pizarra-update:info'),
  check:()=>ipcRenderer.invoke('pizarra-update:check'),
  download:()=>ipcRenderer.invoke('pizarra-update:download'),
  cancel:()=>ipcRenderer.invoke('pizarra-update:cancel'),
  install:()=>ipcRenderer.invoke('pizarra-update:install'),
  savePortable:()=>ipcRenderer.invoke('pizarra-update:savePortable'),
  page:()=>ipcRenderer.invoke('pizarra-update:page'),
  browserDownload:()=>ipcRenderer.invoke('pizarra-update:browserDownload'),
  importLocal:()=>ipcRenderer.invoke('pizarra-update:importLocal'),
  onState:fn=>{
    if(typeof fn!=='function')return;
    const handler=(_e,state)=>fn(state);
    ipcRenderer.on('pizarra-update:state',handler);
    return ()=>ipcRenderer.removeListener('pizarra-update:state',handler);
  }
});
