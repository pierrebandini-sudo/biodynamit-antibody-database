/* BioDynaMit Phase 2 — V2 logical classification, no Grist calls.
   Folder=0 is an inactive link, retained because existing ACL forbids deletion. */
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
  const errors=[],byId=new Map(),children=new Map(),paths=new Map(),assignmentsByRef=new Map(),linksByFolder=new Map(),inactiveByRef=new Map(),direct=new Map(),totals=new Map(),visibleIds=new Set(),known=new Map();let orphanCount=0;
  for(const r of referenceRows)if(typeMatches(r,type)&&id(r.id)){known.set(id(r.id),r);if(active(r))visibleIds.add(id(r.id));}
  for(const r of folderRows){if(r.InventoryType!==type||!active(r))continue;const key=id(r.id),parent=ref(r.Parent);if(!key||byId.has(key)||!String(r.Name||'').trim()||!Number.isFinite(parent)||!Number.isSafeInteger(Number(r.SortOrder))||Number(r.SortOrder)<0){errors.push('Dossier invalide.');continue;}byId.set(key,{...r,id:key,Parent:parent});}
  const siblingNames=new Set();
  for(const f of byId.values()){
   if(f.Parent&&!byId.has(f.Parent)){errors.push('Dossier parent absent ou incompatible.');continue;}
   const k=JSON.stringify([f.Parent,nameKey(f.Name)]);if(siblingNames.has(k))errors.push('Noms de dossiers identiques dans une même branche.');siblingNames.add(k);
   if(!children.has(f.Parent))children.set(f.Parent,[]);children.get(f.Parent).push(f);direct.set(f.id,0);totals.set(f.id,0);
  }
  for(const list of children.values())list.sort((a,b)=>Number(a.SortOrder)-Number(b.SortOrder)||String(a.Name).localeCompare(String(b.Name),'fr')||a.id-b.id);
  const visited=new Set(),visiting=new Set();
  function visit(f,anc=[]){if(visiting.has(f.id)||anc.length>=MAX_DEPTH){errors.push('Cycle ou profondeur maximale dépassée.');return;}if(visited.has(f.id))return;visiting.add(f.id);paths.set(f.id,[...anc,f.id]);for(const c of children.get(f.id)||[])visit(c,[...anc,f.id]);visiting.delete(f.id);visited.add(f.id);}
  for(const f of children.get(0)||[])visit(f);
  if(visited.size!==byId.size)errors.push('Branche orpheline, cyclique ou trop profonde.');
  const source=sourceFor(type),seenRows=new Set();
  for(const a of assignmentRows){
   if(a.InventoryType!==type)continue;
   const rid=id(a.ReferenceId),dest=ref(a.Folder),aid=id(a.id);
   if(!rid||a.SourceTable!==source||!aid||seenRows.has(aid)||!Number.isFinite(dest)){errors.push('Affectation invalide.');continue;}seenRows.add(aid);
   const row={...a,id:aid,ReferenceId:rid,Folder:dest};
   if(!dest){if(!inactiveByRef.has(rid))inactiveByRef.set(rid,[]);inactiveByRef.get(rid).push(row);continue;}
   if(!byId.has(dest)){errors.push('Affectation vers un dossier absent ou incompatible.');continue;}
   if(!assignmentsByRef.has(rid))assignmentsByRef.set(rid,new Map());const links=assignmentsByRef.get(rid);
   if(links.has(dest)){errors.push('Affectation identique en double.');continue;}
   links.set(dest,row);if(!linksByFolder.has(dest))linksByFolder.set(dest,[]);linksByFolder.get(dest).push(row);
   if(!known.has(rid))orphanCount++;
  }
  // One contribution per reference per ancestor, even when several leaves share it.
  let unclassified=0;
  for(const rid of visibleIds){const links=assignmentsByRef.get(rid);if(!links?.size){unclassified++;continue;}const ancestors=new Set();for(const dest of links.keys()){direct.set(dest,direct.get(dest)+1);for(const n of paths.get(dest)||[])ancestors.add(n);}for(const n of ancestors)totals.set(n,totals.get(n)+1);}
  return {type,byId,children,paths,assignmentsByRef,linksByFolder,inactiveByRef,direct,totals,known,visibleIds,unclassified,errors:[...new Set(errors)],orphanCount};
 }
 function descendants(model,folder){const set=new Set(),todo=[id(folder)];while(todo.length){const n=todo.pop();if(!n||set.has(n))continue;set.add(n);for(const c of model.children.get(n)||[])todo.push(c.id);}return set;}
 function allowedIds(model,selection,includeDescendants){
  if(!model||model.errors.length||selection==='all'||(!['none','all'].includes(selection)&&!model.byId.has(id(selection))))return null;
  const dests=selection==='none'?null:includeDescendants?descendants(model,selection):new Set([id(selection)]),result=new Set();
  if(!dests){for(const rid of model.visibleIds)if(!model.assignmentsByRef.get(rid)?.size)result.add(rid);}else{for(const dest of dests)for(const link of model.linksByFolder.get(dest)||[])if(model.visibleIds.has(link.ReferenceId))result.add(link.ReferenceId);}
  return result;
 }
 function pathName(model,folder){return (model.paths.get(id(folder))||[]).map(n=>model.byId.get(n).Name).join(' / ');}
 function requireValid(model){if(model.errors.length)throw Error('Classement incohérent : '+model.errors.join(' '));}
 function planClassification(m,rid,mode,source=0,destination=0){
  requireValid(m);rid=id(rid);source=ref(source);destination=ref(destination);
  if(!rid||!active(m.known.get(rid)))throw Error('Référence indisponible.');
  if(!['move','copy','remove'].includes(mode)||!Number.isFinite(source)||!Number.isFinite(destination))throw Error('Classement invalide.');
  const links=m.assignmentsByRef.get(rid)||new Map(),old=links.get(source),actions=[],expected=new Set(links.keys());
  if((mode==='remove'||mode==='move'&&source)&&!old)throw Error('Le classement source a changé. Actualisez la fiche.');
  if(mode==='move'&&!source&&links.size)throw Error('Choisissez le dossier source du déplacement.');
  if(mode==='copy'&&!destination)throw Error('Choisissez un sous-inventaire.');
  if(mode!=='remove'&&destination&&!m.byId.has(destination))throw Error('Dossier cible absent ou incompatible.');
  if(mode==='remove'||mode==='move'&&!destination){if(!old)throw Error('Choisissez le dossier à retirer.');actions.push(['UpdateRecord',ASSIGNMENTS,old.id,{Folder:0}]);expected.delete(source);}
  else if(mode==='move'&&source===destination){/* no-op */}
  else if(mode==='move'&&old){actions.push(['UpdateRecord',ASSIGNMENTS,old.id,{Folder:links.has(destination)?0:destination}]);expected.delete(source);expected.add(destination);}
  else if(!links.has(destination)){
   const reusable=m.inactiveByRef.get(rid)?.[0];actions.push(reusable?['UpdateRecord',ASSIGNMENTS,reusable.id,{Folder:destination}]:['AddRecord',ASSIGNMENTS,null,{InventoryType:m.type,SourceTable:sourceFor(m.type),ReferenceId:rid,Folder:destination}]);expected.add(destination);
  }
  return {actions,expected};
 }
 function planArchive(m,folder){
  requireValid(m);const f=m.byId.get(id(folder));if(!f)throw Error('Dossier introuvable.');
  const children=m.children.get(f.id)||[],siblings=(m.children.get(f.Parent)||[]).filter(x=>x.id!==f.id),names=new Set(siblings.map(x=>nameKey(x.Name)));
  for(const c of children){if(names.has(nameKey(c.Name)))throw Error('Un sous-dossier porte déjà ce nom au niveau parent. Renommez-le avant de supprimer.');names.add(nameKey(c.Name));}
  const links=m.linksByFolder.get(f.id)||[];
  return {folder:f,children,links,actions:[...children.map(c=>['UpdateRecord',FOLDERS,c.id,{Parent:f.Parent}]),...links.map(a=>['UpdateRecord',ASSIGNMENTS,a.id,{Folder:0}]),['UpdateRecord',FOLDERS,f.id,{Active:false}]]};
 }
 // Comparison tokens include identity and target parent, independent of
 // row ordering, so a change before the fresh preflight is rejected.
 function classificationFingerprint(m,rid){requireValid(m);rid=id(rid);return JSON.stringify([active(m.known.get(rid)),[...(m.assignmentsByRef.get(rid)||new Map()).values()].map(a=>[a.id,a.Folder]).sort((a,b)=>a[0]-b[0]),(m.inactiveByRef.get(rid)||[]).map(a=>a.id).sort((a,b)=>a-b)]);}
 function archiveFingerprint(m,folder){const p=planArchive(m,folder);return JSON.stringify([[p.folder.id,p.folder.Parent,p.folder.Name,p.folder.SortOrder],p.children.map(c=>[c.id,c.Parent,c.Name,c.SortOrder]).sort((a,b)=>a[0]-b[0]),p.links.map(a=>[a.id,a.ReferenceId,a.Folder]).sort((a,b)=>a[0]-b[0])]);}
 // Verify a complete bundle, not intermediate states. Only optional tables may
 // change here; scientific references and identity fields are never mutated.
 function validate({actions,folders,assignments,refsFor,validTypes,role}){
  const f=folders.map(x=>({...x})),a=assignments.map(x=>({...x})),affected=new Set(),before=new Map();
  const folderFields=new Set(['InventoryType','Name','Parent','SortOrder','Active']),assignmentFields=new Set(['InventoryType','SourceTable','ReferenceId','Folder']);
  const fm=new Map(f.map(x=>[id(x.id),x])),am=new Map(a.map(x=>[id(x.id),x]));let nextF=f.reduce((n,x)=>Math.max(n,id(x.id)),0)+1,nextA=a.reduce((n,x)=>Math.max(n,id(x.id)),0)+1;
  const get=type=>build(type,f,a,refsFor(type));
  for(const action of actions){
   const [kind,table,rowId,fields]=action;if(!tables.includes(table))continue;
   if(!['AddRecord','UpdateRecord'].includes(kind))throw Error('Opération de classement non autorisée.');
   if(role!=='admin'&&(role!=='editor'||(table===FOLDERS&&kind!=='AddRecord')))throw Error('Droits insuffisants pour le classement.');
   const isFolder=table===FOLDERS,list=isFolder?f:a,map=isFolder?fm:am,allowed=isFolder?folderFields:assignmentFields;
   if(!fields||Object.keys(fields).some(k=>!allowed.has(k)))throw Error('Champs de classement non autorisés.');
   const previous=kind==='UpdateRecord'?map.get(id(rowId)):null;if(kind==='UpdateRecord'&&!previous)throw Error('Enregistrement de classement disparu.');
   const type=previous?.InventoryType||fields.InventoryType;if(!validTypes.has(type)||fields.InventoryType!==undefined&&fields.InventoryType!==type)throw Error('Inventaire absent ou incompatible.');
   if(!before.has(type)){const original=build(type,folders,assignments,refsFor(type));requireValid(original);before.set(type,original);}
   const original=before.get(type),next={...(previous||{}),...fields,id:previous?.id||(isFolder?nextF++:nextA++)};
   if(isFolder){
    if(!String(next.Name||'').trim()||String(next.Name).length>120)throw Error('Nom obligatoire (120 caractères maximum).');
    if(next.Active!==true&&!(previous&&active(previous)&&next.Active===false&&Object.keys(fields).length===1))throw Error('Archivage invalide.');
    if(previous&&!active(previous))throw Error('Dossier déjà archivé.');
    if(!Number.isSafeInteger(Number(next.SortOrder))||Number(next.SortOrder)<0)throw Error('Ordre invalide.');
    if(!Number.isFinite(ref(next.Parent)))throw Error('Parent invalide.');
   }else{
    const rid=id(next.ReferenceId),dest=ref(next.Folder);if(!rid||next.SourceTable!==sourceFor(type)||!Number.isFinite(dest))throw Error('Référence ou dossier incompatible.');
    if(previous&&(id(previous.ReferenceId)!==rid||previous.SourceTable!==next.SourceTable))throw Error('Identité de référence immuable.');
    if(!active(original.known.get(rid))&&!(role==='admin'&&previous&&dest===0&&id(previous.Folder)))throw Error('Référence absente, archivée ou incompatible.');
    if(!previous&&!dest)throw Error('Affectation vide interdite.');
   }
   if(previous)Object.assign(previous,next);else{list.push(next);map.set(next.id,next);}affected.add(type);
  }
  for(const type of affected)requireValid(get(type));
  return [...affected];
 }
 return Object.freeze({PRIMARY,FOLDERS,ASSIGNMENTS,MAX_DEPTH,tables,sourceFor,id,active,identity,build,allowedIds,descendants,pathName,validate,requireValid,planClassification,planArchive,classificationFingerprint,archiveFingerprint});
});
