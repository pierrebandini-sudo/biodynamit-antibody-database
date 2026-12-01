/* Optional folder layer. All reads and writes go through the Phase 2 service.
   Schema initialization is explicit, owner-only; no local persistence or storage mutation. */
(function(){
 'use strict';
 const C=window.BioDynaMitHierarchyCore,D=window.BioDynaMitDataPhase2,ns=window.BioDynaMitV112,sec=window.BioDynaMitV113;
 if(!C||!D||!ns||!sec)return;
 const {FOLDERS,ASSIGNMENTS,tables,PRIMARY}=C,S=window.BioDynaMitHierarchySetup;
 const scopes=new Map(),models=new Map();let loading=null,roleReady=false,lastFailure='',busy=false,activationFailed=false;
 const escape=v=>esc(String(v??'')),refsFor=type=>D.tableRows(C.sourceFor(type)).rows;
 const validTypes=()=>new Set((ns.inventoryTypes?.()||[]).filter(t=>t.Enabled!==false).map(t=>t.Key));
 const role=()=>roleReady&&sec.securityEnabled?sec.role:'unconfigured';
 const canAdmin=()=>state.connected&&role()==='admin';
 const canClass=()=>state.connected&&['admin','editor'].includes(role());
 function currentType(){return state.route==='antibodies'||state.route==='antibody-detail'?PRIMARY:state.route.startsWith('inv:')?state.route.slice(4):null;}
 function inList(type){return currentType()===type&&(type===PRIMARY?state.route==='antibodies':(ns.inventoryView[type]||'list')==='list');}
 function status(){
  if(activationFailed)return 'unverified';
  const present=tables.filter(t=>D.catalogue?.includes(t));
  if(!present.length&&!tables.some(t=>D.snapshots.has(t)))return 'absent';
  if(present.length!==tables.length||tables.some(t=>D.errors.has(t)))return 'error';
  if(loading||tables.some(t=>!D.snapshots.has(t)||D.dirty.has(t)))return 'loading';
  const fields={InventoryFolders:['id','InventoryType','Name','Parent','SortOrder','Active'],InventoryFolderAssignments:['id','InventoryType','SourceTable','ReferenceId','Folder']};
  for(const t of tables){const raw=D.snapshots.get(t);if(!raw||!fields[t].every(k=>Array.isArray(raw[k])))return 'error';}
  if(!S?.markerValid(D.snapshots.get('PublicSettings'))||D.errors.has('PublicSettings')||D.dirty.has('PublicSettings'))return 'unverified';
  return 'ready';
 }
 function model(type){
  if(status()!=='ready')return null;
  const stamp=[...tables,C.sourceFor(type)].map(t=>D.snapshots.get(t));const cached=models.get(type);
  if(cached&&stamp.every((v,i)=>v===cached.stamp[i]))return cached.model;
  const m=C.build(type,D.tableRows(FOLDERS).rows,D.tableRows(ASSIGNMENTS).rows,refsFor(type));models.set(type,{stamp,model:m});return m;
 }
 function getScope(type){if(!scopes.has(type))scopes.set(type,{selected:'all',descendants:true,expanded:new Set(),collapsed:false});return scopes.get(type);}
 function selected(type){const s=getScope(type),m=model(type);return m&&!m.errors.length&&m.byId.has(C.id(s.selected))?C.id(s.selected):0;}
 function captureCreation(type){return inList(type)&&canClass()?selected(type):0;}
 function rerender(){if(!D.editing&&!D.activeOperation)render();}
 function refresh({fresh=false}={}){
  if(loading)return loading;
  if(!state.connected||!tables.every(t=>D.catalogue?.includes(t)))return Promise.resolve();
  lastFailure='';
  const route=state.route;
  loading=D.ensure(tables,{fresh,reason:'hierarchy',optional:true}).catch(e=>{lastFailure=String(e.message||e);}).finally(()=>{loading=null;models.clear();if(currentType())rerender();});
  return loading;
 }
 function startIfNeeded(){if(status()==='loading'&&!loading&&!lastFailure)refresh();}
 function filter(type,items){const s=getScope(type),m=model(type);const allowed=C.allowedIds(m,s.selected,s.descendants);return allowed?items.filter(i=>allowed.has(C.id(i.id))):items;}
 const labelCount=n=>String(n)+' réf.';
 function tree(m,s){
  const out=[];
  function walk(parent,depth){for(const f of m.children.get(parent)||[]){
   const has=(m.children.get(f.id)||[]).length>0,expanded=s.expanded.has(f.id),isSelected=s.selected===String(f.id);
   out.push(`<div class="bd-folder-row" style="--folder-depth:${depth}">${has?`<button type="button" class="bd-folder-toggle" data-folder-expand="${f.id}" aria-label="${expanded?'Replier':'Déplier'} ${escape(f.Name)}" aria-expanded="${expanded}">${expanded?'▾':'▸'}</button>`:'<span class="bd-folder-spacer"></span>'}<button type="button" class="bd-folder-select${isSelected?' active':''}" data-folder-select="${f.id}" aria-pressed="${isSelected}"><span class="bd-folder-name">${escape(f.Name)}</span><small title="Références directes / descendants inclus">${labelCount(m.direct.get(f.id)||0)}${has?` / ${m.totals.get(f.id)||0}`:''}</small></button></div>`);
   if(has&&expanded)walk(f.id,depth+1);
  }}walk(0,0);return out.join('');
 }
 function selectOptions(m,chosen=0,exclude=new Set()){
  return `<option value="0"${!chosen?' selected':''}>${'Racine / non classé'}</option>`+[...m.byId.values()].filter(f=>!exclude.has(f.id)).sort((a,b)=>C.pathName(m,a.id).localeCompare(C.pathName(m,b.id),'fr')).map(f=>`<option value="${f.id}"${Number(chosen)===f.id?' selected':''}>${escape(C.pathName(m,f.id))}</option>`).join('');
 }
 function mount(type,anchor,onFilter){
  if(!anchor||!state.connected)return;anchor.parentElement.querySelector(':scope > .bd-hierarchy')?.remove();
  const st=status();if(st==='absent'&&!canAdmin())return;
  const section=document.createElement('section');section.className='bd-hierarchy card';section.setAttribute('aria-label','Sous-inventaires');anchor.before(section);
  if(st==='absent'||st==='unverified'||st==='error'&&canAdmin()){
   if(canAdmin()){
    section.innerHTML='<div class="bd-folder-head"><strong>Sous-inventaires</strong><span class="bd-folder-breadcrumb">'+(st==='absent'?'Organisez vos références en dossiers.': 'Activation à vérifier. Les références restent accessibles.')+'</span><button type="button" class="btn btn-primary btn-sm" data-folder-create>+ Créer un sous-inventaire</button></div>';
    section.querySelector('[data-folder-create]').onclick=()=>createFolder(type,0,true);
   }else if(st!=='absent')section.innerHTML='<small class="bd-folder-status" role="status">Sous-inventaires indisponibles pour le moment. Toutes les références restent affichées.</small>';
   else section.remove();
   return;
  }
  if(st!=='ready'){
   section.innerHTML=`<div class="bd-folder-status" role="${st==='error'?'alert':'status'}">${st==='error'||lastFailure?'Classement indisponible : structure ou lecture à vérifier. Toutes les références restent affichées.':'Chargement du classement… Toutes les références restent affichées.'} <button type="button" class="btn btn-sm" data-folder-retry>Réessayer</button></div>`;
   section.querySelector('[data-folder-retry]').onclick=async()=>{try{await D.listTables({fresh:true});lastFailure='';await refresh({fresh:true});if(!loading)rerender();}catch(e){toast(String(e.message||e));}};startIfNeeded();return;
  }
  const m=model(type),s=getScope(type);if(!m)return;
  if(m.errors.length){section.innerHTML=`<div class="bd-folder-status" role="alert">Classement à vérifier : ${escape(m.errors.join(' '))} Toutes les références restent affichées. Aucune modification du classement autorisée.</div>`;return;}
  if(s.selected!=='all'&&s.selected!=='none'&&!m.byId.has(C.id(s.selected)))s.selected='all';
  const selectedFolder=selected(type),path=selectedFolder?C.pathName(m,selectedFolder):s.selected==='none'?'Non classées':'Toutes les références';
  const admin=canAdmin();
  function paint(){
   const chosen=selected(type);section.innerHTML=`<div class="bd-folder-head"><button type="button" class="bd-folder-heading" data-folder-collapse aria-expanded="${!s.collapsed}">${s.collapsed?'▸':'▾'} Sous-inventaires</button><span class="bd-folder-breadcrumb" title="${escape(C.pathName(m,chosen)||path)}">${escape(chosen?C.pathName(m,chosen):s.selected==='none'?'Non classées':'Toutes les références')}</span>${admin?'<button type="button" class="btn btn-primary btn-sm" data-folder-create>+ Créer un sous-inventaire</button>':''}${admin&&chosen?'<button type="button" class="btn btn-sm" data-folder-edit>Gérer le dossier</button>':''}</div>${s.collapsed?'':`<div class="bd-folder-body"><div class="bd-folder-row"><button type="button" class="bd-folder-select${s.selected==='all'?' active':''}" data-folder-select="all" aria-pressed="${s.selected==='all'}"><span>Toutes les références</span><small>${m.visibleIds.size}</small></button><button type="button" class="bd-folder-select${s.selected==='none'?' active':''}" data-folder-select="none" aria-pressed="${s.selected==='none'}"><span>Non classées</span><small>${m.unclassified}</small></button></div><div class="bd-folder-tree">${tree(m,s)||'<div class="bd-folder-status">Aucun sous-inventaire pour le moment.</div>'}</div><div class="bd-folder-foot">${chosen?`<label><input type="checkbox" data-folder-desc ${s.descendants?'checked':''}> Inclure les sous-dossiers</label>`:''}<small>Les champs et règles de l’inventaire parent sont conservés. Le classement ne modifie pas le stockage.</small></div></div>`}${m.orphanCount?'<div class="bd-folder-status" role="status">Des associations ne correspondent pas à des références accessibles. Elles ne sont pas comptées.</div>':''}`;
   const choose=value=>{s.selected=value;for(const n of m.paths.get(C.id(value))||[])s.expanded.add(n);paint();onFilter();section.querySelector(`[data-folder-select="${value}"]`)?.focus();};
   section.querySelectorAll('[data-folder-select]').forEach(b=>b.onclick=()=>choose(b.dataset.folderSelect));
   section.querySelectorAll('[data-folder-expand]').forEach(b=>b.onclick=()=>{const n=C.id(b.dataset.folderExpand);if(s.expanded.has(n))s.expanded.delete(n);else s.expanded.add(n);paint();section.querySelector(`[data-folder-expand="${n}"]`)?.focus();});
   section.querySelector('[data-folder-desc]')?.addEventListener('change',ev=>{s.descendants=ev.target.checked;onFilter();});
   section.querySelector('[data-folder-collapse]').onclick=()=>{s.collapsed=!s.collapsed;paint();section.querySelector('[data-folder-collapse]')?.focus();};
   section.querySelector('[data-folder-create]')?.addEventListener('click',()=>createFolder(type,chosen,false));
   section.querySelector('[data-folder-edit]')?.addEventListener('click',()=>editFolder(type,chosen));
  }
  paint();
 }
 function safeModel(type){const m=model(type);if(!m)throw Error('Classement non disponible. Actualisez les données.');C.requireValid(m);return m;}
 async function saveActions(type,actions,verify){
  if(busy)throw Error('Un classement est déjà en cours.');busy=true;
  try{
   if(!canClass())throw Error('Votre rôle ne permet pas cette modification.');
   await grist.docApi.applyUserActions(actions);models.clear();
   const m=safeModel(type);if(verify&&!verify(m))throw Error('Enregistrement à vérifier : la relecture ne confirme pas le classement attendu.');
   return m;
  }finally{busy=false;}
 }
 function formError(error){const el=document.querySelector('[data-folder-form-error]');if(el)el.textContent=String(error.message||error);else toast(String(error.message||error));}
 function createFolder(type,parent=0,needsSetup=false){
  if(!canAdmin())return toast('Création de sous-inventaires réservée aux administrateurs.');
  try{
   const initial=needsSetup?null:safeModel(type);
   if(parent&&!initial?.byId.has(parent))throw Error('Dossier parent indisponible.');
   const path=parent?C.pathName(initial,parent):ns.inventoryTypes?.().find(t=>t.Key===type)?.Name||'Inventaire actuel';
   D.captureView();
   modal(`<h2>Créer un sous-inventaire</h2><p class="subtitle">Dans ${escape(path)} · mêmes paramètres que l’inventaire parent.</p><div class="field"><label for="bdFolderName">Nom du sous-inventaire *</label><input id="bdFolderName" maxlength="120" autocomplete="off" placeholder="Ex. Colorants fluorescents"></div>${needsSetup?'<div class="bd-folder-setup"><p>Première utilisation : BioDynaMit prépare les dossiers et vérifie leurs droits automatiquement. Aucune donnée scientifique ni règle historique ne sera modifiée.</p><label><input type="checkbox" id="bdFolderConfirm"> Je confirme l’activation dans ma copie Grist TEST.</label></div>':''}<p data-folder-form-error role="alert" class="bd-folder-error"></p><div class="row" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn" data-folder-cancel>Annuler</button><button type="button" class="btn btn-primary" data-folder-save>Créer</button></div>`);
   const input=document.getElementById('bdFolderName'),button=document.querySelector('[data-folder-save]'),cancel=document.querySelector('[data-folder-cancel]');
   let submitting=false,setupRequired=needsSetup,uncertain=false;
   input.focus();cancel.onclick=()=>{if(!submitting)closeModal()};
   input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();button.click();}});
   button.onclick=async()=>{
    if(submitting||uncertain)return;
    const name=input.value.trim();if(!name||name.length>120)return formError('Saisissez un nom (120 caractères maximum).');
    if(setupRequired&&!document.getElementById('bdFolderConfirm')?.checked)return formError('Confirmez l’activation dans votre copie TEST.');
    submitting=true;button.disabled=true;cancel.disabled=true;input.disabled=true;
    try{
     if(!canAdmin())throw Error('Droits administrateur requis.');
     if(setupRequired){
      button.textContent='Activation…';activationFailed=true;
      await sec.initializeHierarchy(true);
      activationFailed=false;models.clear();lastFailure='';setupRequired=false;
      document.querySelector('.bd-folder-setup')?.remove();
     }
     const m=safeModel(type);if(parent&&!m.byId.has(parent))throw Error('Dossier parent disparu.');
     const sibling=m.children.get(parent)||[];const order=sibling.reduce((max,f)=>Math.max(max,Number(f.SortOrder)||0),0)+10;
     const values={InventoryType:type,Name:name,Parent:parent,SortOrder:order,Active:true};
     button.textContent='Création…';
     const latest=await saveActions(type,[['AddRecord',FOLDERS,null,values]],x=>[...x.byId.values()].some(r=>r.Name===name&&r.Parent===parent&&Number(r.SortOrder)===order));
     const saved=[...latest.byId.values()].find(x=>x.Name===name&&x.Parent===parent);
     if(!saved)throw Error('Création non confirmée. Actualisez avant de réessayer.');
     const s=getScope(type);s.selected=String(saved.id);for(const n of latest.paths.get(saved.id)||[])s.expanded.add(n);s.collapsed=false;
     closeModal();toast('Sous-inventaire créé.');rerender();
    }catch(e){uncertain=e?.name==='UnconfirmedWrite'||/non confirm|délai|actualis.*réessayer/i.test(String(e.message||e));formError(uncertain?String(e.message||e)+' Fermez ce formulaire et actualisez avant de reprendre.':e);}
    finally{submitting=false;button.disabled=uncertain;cancel.disabled=false;input.disabled=uncertain;button.textContent='Créer';}
   };
  }catch(e){toast(String(e.message||e));}
 }
 function editFolder(type,id=0,parent=0){
  if(!canAdmin())return toast('Gestion des sous-inventaires réservée aux administrateurs.');
  try{const m=safeModel(type),f=m.byId.get(id);if(id&&!f)throw Error('Dossier introuvable.');
   const exclude=f?C.descendants(m,id):new Set();D.captureView();
   modal(`<h2>${f?'Gérer le sous-inventaire':'Créer un sous-inventaire'}</h2><p class="subtitle">Les paramètres de l’inventaire parent sont utilisés automatiquement.</p><div class="form-grid"><div class="field"><label for="bdFolderName">Nom *</label><input id="bdFolderName" maxlength="120" value="${escape(f?.Name||'')}"></div><div class="field"><label for="bdFolderParent">Dossier parent</label><select id="bdFolderParent">${selectOptions(m,f?.Parent??parent,exclude)}</select></div><div class="field"><label for="bdFolderOrder">Ordre d’affichage</label><input type="number" id="bdFolderOrder" min="0" step="1" value="${Number(f?.SortOrder??(Math.max(0,...[...m.byId.values()].map(x=>Number(x.SortOrder)||0))+10))}"></div></div><p data-folder-form-error role="alert" class="bd-folder-error"></p><div class="row" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn" data-folder-cancel>Annuler</button><button type="button" class="btn btn-primary" data-folder-save>Enregistrer</button></div>`);
   document.querySelector('[data-folder-cancel]').onclick=()=>{if(!busy)closeModal()};const b=document.querySelector('[data-folder-save]');b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{
    if(!canAdmin())throw Error('Droits administrateur requis.');
    const fields={Name:document.getElementById('bdFolderName').value.trim(),Parent:Number(document.getElementById('bdFolderParent').value),SortOrder:Number(document.getElementById('bdFolderOrder').value),Active:true};
    const values=f?fields:{...fields,InventoryType:type};
    const action=[f?'UpdateRecord':'AddRecord',FOLDERS,f?id:null,values];
    const latest=await saveActions(type,[action],x=>[...x.byId.values()].some(r=>(!f||r.id===id)&&r.Name===fields.Name&&r.Parent===fields.Parent&&Number(r.SortOrder)===fields.SortOrder));
    const saved=f?latest.byId.get(id):[...latest.byId.values()].find(x=>x.Name===fields.Name&&x.Parent===fields.Parent);const s=getScope(type);s.selected=String(saved.id);for(const n of latest.paths.get(saved.id)||[])s.expanded.add(n);s.collapsed=false;closeModal();toast('Sous-inventaire enregistré.');rerender();
   }catch(e){formError(e);}finally{b.disabled=false;}};
  }catch(e){toast(String(e.message||e));}
 }
 async function assign(type,referenceId,folder){
  if(!canClass())throw Error('Votre rôle ne permet pas ce classement.');const m=safeModel(type),rid=C.id(referenceId);if(!rid||!C.active(m.known.get(rid)))throw Error('Référence indisponible.');
  if(folder&&!m.byId.has(folder))throw Error('Le dossier cible n’est plus disponible.');
  const existing=m.assignmentByRef.get(rid);if((existing?.Folder||0)===folder)return m;
  const action=existing?['UpdateRecord',ASSIGNMENTS,existing.id,{Folder:folder}]:['AddRecord',ASSIGNMENTS,null,{InventoryType:type,SourceTable:C.sourceFor(type),ReferenceId:rid,Folder:folder}];
  return saveActions(type,[action],x=>(x.assignmentByRef.get(rid)?.Folder||0)===folder);
 }
 function moveReference(type,rid){
  if(!canClass())return toast('Lecture seule.');
  try{const m=safeModel(type),r=m.known.get(C.id(rid));if(!C.active(r))throw Error('Référence absente ou archivée.');D.captureView();
   modal(`<h2>Classer la référence</h2><p class="subtitle">${escape(r.Name||r.FullName||r.Code)} · Le stock et les vials restent inchangés.</p><div class="field"><label for="bdFolderDestination">Destination</label><select id="bdFolderDestination">${selectOptions(m,m.assignmentByRef.get(C.id(rid))?.Folder||0)}</select></div><p data-folder-form-error role="alert" class="bd-folder-error"></p><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-folder-cancel>Annuler</button><button type="button" class="btn btn-primary" data-folder-save>Enregistrer</button></div>`);
   document.querySelector('[data-folder-cancel]').onclick=()=>{if(!busy)closeModal()};const b=document.querySelector('[data-folder-save]');b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await assign(type,rid,Number(document.getElementById('bdFolderDestination').value));closeModal();toast('Classement confirmé.');rerender();}catch(e){formError(e);}finally{b.disabled=false;}};
  }catch(e){toast(String(e.message||e));}
 }
 // A creation already confirmed by the historical workflow must not be repeated
 // if classification fails. Return a separate warning, never an exception to
 // the original creation handler.
 async function assignCreated(type,rid,folder){if(!folder)return '';try{await assign(type,rid,folder);return '';}catch(error){return 'Référence créée, mais classement non confirmé : '+String(error.message||error)+'. Ne recréez pas la référence ; vérifiez son classement depuis sa fiche.';}}
 function decorateDetail(type,rid){
  if(currentType()!==type||!state.connected||!C.id(rid))return;
  const host=document.querySelector('#content'),anchor=host?.querySelector('.tabs')||host?.querySelector('.page-title');if(!anchor)return;
  host.querySelector('.bd-folder-detail')?.remove();
  if(status()==='loading'){startIfNeeded();return;}const m=model(type);if(!m||m.errors.length||!C.active(m.known.get(C.id(rid))))return;
  const path=C.pathName(m,m.assignmentByRef.get(C.id(rid))?.Folder||0)||'Non classée';
  const el=document.createElement('div');el.className='bd-folder-detail row';el.innerHTML=`<small>Classement : <strong>${escape(path)}</strong></small>${canClass()?'<button type="button" class="btn btn-sm" data-folder-move>Déplacer vers…</button>':''}`;anchor.after(el);el.querySelector('[data-folder-move]')?.addEventListener('click',()=>moveReference(type,rid));
 }
 D.validateHierarchyActions=actions=>{
  if(!actions.some(a=>tables.includes(a[1])))return;
  if(status()!=='ready')throw Error('Structure de classement non vérifiée.');
  return C.validate({actions,folders:D.tableRows(FOLDERS).rows,assignments:D.tableRows(ASSIGNMENTS).rows,refsFor,validTypes:validTypes(),role:role()});
 };
 // Primary/generic list code calls mount and filter directly. Details can be
 // rendered directly by historical modules, so use explicit detail hooks.
 Promise.resolve(sec.readyPromise).then(()=>{roleReady=true;if(currentType()&&!D.editing)rerender();}).catch(()=>{});
 window.BioDynaMitHierarchy=Object.freeze({mount,filter,captureCreation,assignCreated,decorateDetail,status,model,selected,currentType,inList,refresh});
})();
