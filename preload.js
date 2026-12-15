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
