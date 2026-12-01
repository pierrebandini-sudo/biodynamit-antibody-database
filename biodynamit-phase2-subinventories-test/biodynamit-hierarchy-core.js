/* BioDynaMit Phase 2 — pure logical classification; no Grist calls. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BioDynaMitHierarchyCore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const PRIMARY='primary_antibody', FOLDERS='InventoryFolders', ASSIGNMENTS='InventoryFolderAssignments', MAX_DEPTH=16;
 const tables=[FOLDERS,ASSIGNMENTS];
 const sourceFor=type=>type===PRIMARY?'Antibodies':'InventoryItems';
 const id=v=>Number.isSafeInteger(Number(v))&&Number(v)>0?Number(v):0;
 const ref=v=>v===null||v===undefined||v===''||v===0?0:id(v)||NaN;
 const active=r=>!!r&&r.Active!==false&&r.Active!==0&&!/^(archive|archived)$/.test(String(r.Status||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase());
 const nameKey=v=>String(v||'').trim().normalize('NFKC').toLocaleLowerCase('fr');
 const identity=(type,source,rowId)=>JSON.stringify([type,source,id(rowId)]);
 const typeMatches=(r,type)=>type===PRIMARY||r?.InventoryType===type;
 function build(type,folderRows,assignmentRows,referenceRows){
  const errors=[],warnings=[],byId=new Map(),children=new Map(),paths=new Map(),assignmentByRef=new Map(),direct=new Map(),totals=new Map(),visibleIds=new Set(),known=new Map();
  const rows=folderRows.filter(r=>r.InventoryType===type&&active(r));
  for(const r of referenceRows){if(typeMatches(r,type)&&id(r.id)){known.set(id(r.id),r);if(active(r))visibleIds.add(id(r.id));}}
  for(const r of rows){const key=id(r.id),parent=ref(r.Parent);if(!key||byId.has(key)||!String(r.Name||'').trim()||!Number.isFinite(parent)||!Number.isSafeInteger(Number(r.SortOrder))||Number(r.SortOrder)<0){errors.push('Dossier invalide.');continue;}byId.set(key,{...r,id:key,Parent:parent});}
  const siblingNames=new Set();
  for(const f of byId.values()){
   if(f.Parent&&!byId.has(f.Parent)){errors.push('Dossier parent absent ou incompatible.');continue;}
   const k=JSON.stringify([f.Parent,nameKey(f.Name)]);if(siblingNames.has(k))errors.push('Noms de dossiers identiques dans une même branche.');siblingNames.add(k);
   if(!children.has(f.Parent))children.set(f.Parent,[]);children.get(f.Parent).push(f);
   direct.set(f.id,0);totals.set(f.id,0);
  }
  for(const list of children.values())list.sort((a,b)=>Number(a.SortOrder)-Number(b.SortOrder)||String(a.Name).localeCompare(String(b.Name),'fr')||a.id-b.id);
  // Bounded depth: each node is visited once, invalid components cannot hide data.
  const visited=new Set(),visiting=new Set();
  function visit(f,anc=[]){
   if(visiting.has(f.id)||anc.length>=MAX_DEPTH){errors.push('Cycle ou profondeur maximale dépassée.');return;}
   if(visited.has(f.id))return;visiting.add(f.id);paths.set(f.id,[...anc,f.id]);
   for(const c of children.get(f.id)||[])visit(c,[...anc,f.id]);visiting.delete(f.id);visited.add(f.id);
  }
  for(const f of children.get(0)||[])visit(f);
  if(visited.size!==byId.size)errors.push('Branche orpheline, cyclique ou trop profonde.');
  const source=sourceFor(type),seen=new Set();
  for(const a of assignmentRows){
   if(a.InventoryType!==type)continue;
   const rid=id(a.ReferenceId),dest=ref(a.Folder);
   if(!rid||a.SourceTable!==source||!id(a.id)||!Number.isFinite(dest)){errors.push('Affectation invalide.');continue;}
   if(seen.has(rid)){errors.push('Plusieurs affectations pour une même référence.');continue;}seen.add(rid);
   if(!known.has(rid)){warnings.push('Association sans référence accessible.');continue;}
   if(dest&&!byId.has(dest)){errors.push('Affectation vers un dossier absent ou incompatible.');continue;}
   assignmentByRef.set(rid,{...a,id:id(a.id),ReferenceId:rid,Folder:dest});
   if(dest&&visibleIds.has(rid)){direct.set(dest,(direct.get(dest)||0)+1);for(const ancestor of paths.get(dest)||[])totals.set(ancestor,(totals.get(ancestor)||0)+1);}
  }
  let unclassified=0;for(const rid of visibleIds)if(!assignmentByRef.get(rid)?.Folder)unclassified++;
  return {type,byId,children,paths,assignmentByRef,direct,totals,known,visibleIds,unclassified,errors:[...new Set(errors)],orphanCount:warnings.length};
 }
 function descendants(model,folder){const set=new Set();const todo=[id(folder)];while(todo.length){const n=todo.pop();if(!n||set.has(n))continue;set.add(n);for(const c of model.children.get(n)||[])todo.push(c.id);}return set;}
 function allowedIds(model,selection,includeDescendants){
  if(!model||model.errors.length||selection==='all'||(!['none','all'].includes(selection)&&!model.byId.has(id(selection))))return null;
  const dests=selection==='none'?null:includeDescendants?descendants(model,selection):new Set([id(selection)]);
  return new Set([...model.visibleIds].filter(rid=>{const folder=model.assignmentByRef.get(rid)?.Folder||0;return dests?dests.has(folder):folder===0;}));
 }
 function pathName(model,folder){return (model.paths.get(id(folder))||[]).map(n=>model.byId.get(n).Name).join(' / ');}
 function requireValid(model){if(model.errors.length)throw Error('Classement incohérent : '+model.errors.join(' '));}
 // Pure preflight and post-write validation, called only on hierarchy actions.
 // Simulate AddRecord ids locally: no implicit writes and no temp-id relation.
 function validate({actions,folders,assignments,refsFor,validTypes,role}){
  const f=folders.map(x=>({...x})),a=assignments.map(x=>({...x})),affected=new Set();
  const folderFields=new Set(['InventoryType','Name','Parent','SortOrder','Active']);
  const assignmentFields=new Set(['InventoryType','SourceTable','ReferenceId','Folder']);
  const get=(type)=>build(type,f,a,refsFor(type));
  for(const action of actions){
   const [kind,table,rowId,fields]=action;if(!tables.includes(table))continue;
   if(!['AddRecord','UpdateRecord'].includes(kind))throw Error('Opération de classement non autorisée.');
   if(role!=='admin'&&(role!=='editor'||table===FOLDERS))throw Error('Droits insuffisants pour le classement.');
   const isFolder=table===FOLDERS,list=isFolder?f:a,allowed=isFolder?folderFields:assignmentFields;
   if(!fields||Object.keys(fields).some(k=>!allowed.has(k)))throw Error('Champs de classement non autorisés.');
   const previous=kind==='UpdateRecord'?list.find(x=>id(x.id)===id(rowId)):null;
   if(kind==='UpdateRecord'&&!previous)throw Error('Enregistrement de classement disparu.');
   const type=previous?.InventoryType||fields.InventoryType;
   if(!validTypes.has(type)||fields.InventoryType!==undefined&&fields.InventoryType!==type)throw Error('Inventaire absent ou incompatible.');
   const before=get(type);requireValid(before);
   const next={...(previous||{}),...fields,id:previous?.id||Math.max(0,...list.map(x=>id(x.id)))+1};
   if(isFolder){
    if(!String(next.Name||'').trim()||String(next.Name).length>120)throw Error('Nom obligatoire (120 caractères maximum).');
    if(next.Active!==true)throw Error('La suppression et l’archivage des dossiers ne sont pas prévus dans cette version.');
    if(!Number.isSafeInteger(Number(next.SortOrder))||Number(next.SortOrder)<0)throw Error('Ordre invalide.');
    const parent=ref(next.Parent);if(!Number.isFinite(parent)||parent&&!before.byId.has(parent))throw Error('Parent absent ou incompatible.');
    if(previous&&descendants(before,previous.id).has(parent))throw Error('Un dossier ne peut pas être déplacé dans sa propre branche.');
   }else{
    const rid=id(next.ReferenceId);if(!rid||next.SourceTable!==sourceFor(type)||!active(before.known.get(rid)))throw Error('Référence absente, archivée ou incompatible.');
    if(previous&&(id(previous.ReferenceId)!==rid||previous.SourceTable!==next.SourceTable))throw Error('Identité de référence immuable.');
    if(!previous&&before.assignmentByRef.has(rid))throw Error('La référence est déjà classée. Actualisez les données.');
    const folder=ref(next.Folder);if(!Number.isFinite(folder)||folder&&!before.byId.has(folder))throw Error('Dossier cible absent ou incompatible.');
   }
   if(previous)Object.assign(previous,next);else list.push(next);
   affected.add(type);requireValid(get(type));
  }
  return [...affected];
 }
 return Object.freeze({PRIMARY,FOLDERS,ASSIGNMENTS,MAX_DEPTH,tables,sourceFor,id,active,identity,build,allowedIds,descendants,pathName,validate,requireValid});
});
