/* Utilidades independientes del DOM: se usan en el navegador y las pruebas. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PizarraCore = api;
})(globalThis, function () {
  'use strict';
  function pageRange(input, total, limit = 300) {
    if (!Number.isSafeInteger(total) || total < 1) throw Error('PDF sin páginas');
    const text = String(input).trim().toLowerCase();
    if (text === 'todas' || text === 'all' || text === '*') {
      if (total > limit) throw Error('Selecciona hasta ' + limit + ' páginas por importación');
      return Array.from({length: total}, (_, i) => i + 1);
    }
    if (!text) throw Error('Indica una página o intervalo');
    const pages = new Set();
    for (const part of text.split(',')) {
      const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
      if (!m) throw Error('Intervalo no válido: ' + part);
      const a = Number(m[1]), b = Number(m[2] || m[1]);
      if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 1 || b < a || b > total) throw Error('Página fuera de rango: ' + part);
      for (let i = a; i <= b; i++) {
        pages.add(i);
        if (pages.size > limit) throw Error('Selecciona hasta ' + limit + ' páginas');
      }
    }
    return [...pages].sort((a,b) => a-b);
  }
  // Parches inversos: conservan únicamente objetos modificados y, cuando cambia, el orden.
  function inverse(before, after) {
    const prev = new Map(before.map(i => [i.id, i]));
    const next = new Map(after.map(i => [i.id, i]));
    const entries = [];
    for (const [id, item] of prev) if (!next.has(id) || JSON.stringify(item) !== JSON.stringify(next.get(id))) entries.push([id, item]);
    for (const id of next.keys()) if (!prev.has(id)) entries.push([id, null]);
    const a = before.map(i => i.id), b = after.map(i => i.id);
    return {entries, order: a.length === b.length && a.every((id,i) => id === b[i]) ? null : a};
  }
  function apply(items, patch) {
    const out = new Map(items.map(i => [i.id,i]));
    for (const [id, item] of patch.entries) item === null ? out.delete(id) : out.set(id, JSON.parse(JSON.stringify(item)));
    return (patch.order || [...out.keys()]).map(id => out.get(id)).filter(Boolean);
  }
  function combine(first, next) {
    const m = new Map(next.entries);
    for (const [id, item] of first.entries) m.set(id, item);
    return {entries: [...m], order: first.order || next.order};
  }
  function active(board) { return !!board && !board.trashedAt && !board.archivedAt; }
  function normalizeSearch(value) { return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  // A tiny movement is still a click, not a pan.
  function rightDragStarted(dx,dy,threshold=5) { return Math.hypot(dx,dy)>=threshold; }
  function contextEntries(items, state={}) {
    const sel=items.filter(i=>!i.hidden), n=sel.length, one=n===1?sel[0]:null;
    const unlocked=n>0&&sel.every(i=>!i.locked), someUnlocked=sel.some(i=>!i.locked);
    const bodies=sel.filter(i=>!i.locked&&!['connector','comment'].includes(i.type));
    const rotatable=sel.some(i=>!i.locked&&['sticky','shape','text','image','emoji','pen'].includes(i.type));
    const cmd=(id,label,key='',disabled=false)=>({id,label,key,disabled:!!disabled});
    const group=(label,entries)=>({label,entries});
    if(state.presentation)return [
      group('Presentación',[cmd('prev','Marco anterior','←',state.firstFrame),cmd('next','Marco siguiente','→',state.lastFrame),cmd('laser','Puntero láser'),cmd('spotlight','Foco visual'),cmd('ink','Anotar sobre la pizarra'),cmd('hand','Mover presentación'),cmd('exit','Salir de presentación','Esc')])
    ];
    if(state.crop)return [group('Recortar imagen',[cmd('cropApply','Aplicar recorte','Enter'),cmd('cropReset','Restablecer recorte'),cmd('cropCancel','Cancelar recorte','Esc')])];
    const paste=cmd('paste','Pegar aquí','Ctrl+V',!state.clip&&!state.systemClipboard);
    if(!n)return [
      group('Edición',[paste,cmd('undo','Deshacer','Ctrl+Z',!state.undo),cmd('redo','Rehacer','Ctrl+Y',!state.redo),cmd('all','Seleccionar todo','Ctrl+A',!state.hasItems)]),
      group('Insertar aquí',[cmd('newSticky','Nota adhesiva'),cmd('newText','Texto'),cmd('newShape','Rectángulo'),cmd('newFrame','Marco'),cmd('newComment','Comentario'),cmd('insertFile','Imagen o PDF…')]),
      group('Lienzo',[cmd('fit','Ver todo','Shift+1'),cmd('zoom100','Zoom 100%','Ctrl+0'),cmd('grid',state.grid?'Ocultar cuadrícula':'Mostrar cuadrícula'),cmd('layers','Panel de capas'),cmd('save','Guardar tablero','Ctrl+S'),cmd('exportBoard','Exportar tablero PNG')])
    ];
    const groups=[];
    if(one&&['sticky','shape','text','frame','connector'].includes(one.type))groups.push(group('Objeto',[cmd('edit','Editar texto','Enter',one.locked)]));
    if(one?.type==='image')groups.push(group('Imagen',[cmd('crop','Recortar imagen','',one.locked||!!one.rot),...(one.crop?[cmd('uncrop','Quitar recorte','',one.locked)]:[]),cmd('natsize','Tamaño original','',one.locked)]));
    if(one?.type==='comment')groups.push(group('Comentario',[cmd('openComment','Abrir conversación')]));
    if(one?.type==='connector')groups.push(group('Conector',[cmd('straight','Línea recta','',one.locked),cmd('elbow','Línea en ángulo','',one.locked),cmd('curved','Línea curva','',one.locked),cmd('reverse','Invertir extremos','',one.locked)]));
    groups.push(group('Edición',[cmd('cut','Cortar','Ctrl+X',!unlocked),cmd('copy','Copiar','Ctrl+C'),paste,cmd('dup','Duplicar','Ctrl+D'),cmd('del','Eliminar','Supr',!someUnlocked)]));
    const org=[cmd('lock',sel.every(i=>i.locked)?'Desbloquear':'Bloquear','Ctrl+L'),cmd('hide','Ocultar capa'+(n>1?'s':'')),cmd('front','Traer al frente','Ctrl+]',!unlocked),cmd('back','Enviar al fondo','Ctrl+[',!unlocked)];
    if(n>1)org.push(cmd('group','Agrupar','Ctrl+G',!unlocked));
    if(sel.some(i=>i.groupId))org.push(cmd('ungroup','Desagrupar','Ctrl+Shift+G',!unlocked));
    if(rotatable)org.push(cmd('rot90','Girar 90°'),cmd('rotm90','Girar −90°'),cmd('rot0','Restablecer giro'));
    groups.push(group('Organizar',org));
    if(bodies.length>1)groups.push(group('Alinear y distribuir',[
      cmd('alignL','Alinear izquierda'),cmd('alignC','Centrar horizontalmente'),cmd('alignR','Alinear derecha'),cmd('alignT','Alinear arriba'),cmd('alignM','Centrar verticalmente'),cmd('alignB','Alinear abajo'),cmd('distH','Distribuir horizontalmente','',bodies.length<3),cmd('distV','Distribuir verticalmente','',bodies.length<3)
    ]));
    const extra=[cmd('copystyle','Copiar formato','Ctrl+Alt+C',!sel.some(i=>['sticky','shape','text','frame','image','pen','connector','emoji'].includes(i.type))),cmd('pastestyle','Pegar formato','Ctrl+Alt+V',!state.style||!someUnlocked),cmd('zoomsel','Centrar selección','Shift+2'),cmd('pngsel','Exportar selección PNG','',sel.every(i=>i.type==='comment'))];
    if(!one||one.type!=='comment')extra.push(cmd('newComment','Añadir comentario'));
    groups.push(group('Más acciones',extra));
    return groups;
  }
  // Clone template objects and their assets without reusing IDs from another board.
  function instantiateTemplate(template, makeId) {
    const items=JSON.parse(JSON.stringify(template.items)),ids=new Map(items.map(i=>[i.id,makeId()])),groups=new Map(),assetIds=new Map(),assets=Object.create(null);
    for(const i of items){
      i.id=ids.get(i.id);
      delete i.hidden;delete i.locked;
      if(i.groupId){if(!groups.has(i.groupId))groups.set(i.groupId,makeId());i.groupId=groups.get(i.groupId);}
      if(i.type==='connector'){
        for(const end of [i.from,i.to])if(end.id){if(ids.has(end.id))end.id=ids.get(end.id);else delete end.id;}
      }
      if(i.type==='image'){
        if(!Object.hasOwn(template.assets,i.asset))throw Error('Falta un recurso de imagen de la plantilla');
        if(!assetIds.has(i.asset)){const id='a'+makeId();assetIds.set(i.asset,id);assets[id]=template.assets[i.asset];}
        i.asset=assetIds.get(i.asset);
      }
    }
    return {items,assets};
  }
  function parseAiResource(raw) {
    if(typeof raw!=='string'||raw.length>64000)throw Error('Respuesta de IA inválida');
    const cleaned=raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
    let d;try{d=JSON.parse(cleaned);}catch{throw Error('La IA no devolvió JSON válido. Prueba con un tema más breve.');}
    if(!d||typeof d.titulo!=='string'||!d.titulo.trim()||d.titulo.length>140||!Array.isArray(d.nodos)||d.nodos.length<2||d.nodos.length>24)throw Error('El recurso generado no tiene la estructura esperada.');
    const ids=new Set();let roots=0;
    const nodes=d.nodos.map(n=>{
      if(!n||typeof n.id!=='string'||!(/^[a-zA-Z0-9_-]{1,32}$/.test(n.id))||ids.has(n.id)||typeof n.texto!=='string'||!n.texto.trim()||n.texto.length>240)throw Error('La IA generó un nodo no válido.');
      if(n.padre===null){roots++;if(roots!==1||ids.size)throw Error('El recurso debe tener una única raíz inicial.');}
      else if(typeof n.padre!=='string'||!ids.has(n.padre))throw Error('La IA generó una conexión inválida o cíclica.');
      ids.add(n.id);return {id:n.id,text:n.texto.trim(),parent:n.padre};
    });
    if(roots!==1)throw Error('El recurso debe tener una raíz.');
    return {title:d.titulo.trim(),nodes};
  }
  function layoutAiResource(resource){
    const levels=new Map(),depths=new Map(),w=250,h=140,dx=45,dy=90;
    for(const n of resource.nodes){
      const depth=n.parent===null?0:depths.get(n.parent)+1;
      depths.set(n.id,depth);if(!levels.has(depth))levels.set(depth,[]);levels.get(depth).push(n);
    }
    const max=Math.max(...[...levels.values()].map(a=>a.length)),width=max*w+(max-1)*dx,height=levels.size*h+(levels.size-1)*dy;
    const nodes=[];
    for(const [depth,row] of levels){
      const rw=row.length*w+(row.length-1)*dx,offset=(width-rw)/2;
      row.forEach((n,j)=>nodes.push({...n,x:offset+j*(w+dx),y:depth*(h+dy),w,h,depth}));
    }
    return {nodes,width,height};
  }
  return {pageRange, inverse, apply, combine, active, normalizeSearch, rightDragStarted, contextEntries, instantiateTemplate, parseAiResource, layoutAiResource};
});