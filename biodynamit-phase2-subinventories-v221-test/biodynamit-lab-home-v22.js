/* BioDynaMit V2.2 TEST: restricted business actions. No Grist schema writes. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports){module.exports=api;return;}
  root.BioDynaMitLabHomeV22=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const active=v=>v!==false&&v!==0;
  const permitted=(connected,enabled,role)=>connected===true&&enabled===true&&['admin','editor'].includes(role);
  function metrics(types,primary,generic){
    const enabled=new Set(types.filter(t=>active(t.Enabled)).map(t=>t.Key));
    const units=[...(enabled.has('primary_antibody')?primary:[]).map(u=>({...u,_table:'Vials'})),...generic.filter(u=>enabled.has(u.InventoryType)&&u.InventoryType!=='primary_antibody').map(u=>({...u,_table:'InventoryUnits'}))];
    const seen=new Set();let low=0,unr=0;
    for(const u of units){
      const k=u._table+':'+u.id;if(seen.has(k))continue;seen.add(k);
      if(!active(u.Active)||/archiv/.test(normalize(u.Status)))continue;
      const v=Number(u.EstimatedVolume_uL);
      if(/50|20|faible/i.test(String(u.FillStatus||''))||(Number.isFinite(v)&&v>0&&v<30))low++;
      if(normalize(u.Status)==='a ranger')unr++;
    }
    return {low,unr};
  }
  function inventoryRecord(name, singular, storage, temperature, unit, existing, suffix){
    name=String(name||'').trim();singular=String(singular||'').trim();
    if(!name||name.length>120||singular.length>120)throw Error('Nom obligatoire, 120 caractères maximum.');
    if(existing.some(t=>normalize(t.Name)===normalize(name)))throw Error('Un inventaire de ce nom existe déjà.');
    const slug=normalize(name).replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,40)||'inventaire';
    if(!/^[a-f0-9]{8,32}$/.test(suffix))throw Error('Identifiant de création invalide.');
    const Key='custom_'+slug+'_'+suffix;
    if(existing.some(t=>t.Key===Key))throw Error('Identifiant déjà utilisé.');
    return {Key,Name:name,SingularName:singular||name,Icon:'▦',Mode:'generic',Enabled:true,StorageEnabled:!!storage,TemperatureHint:String(temperature||'').trim().slice(0,80),UnitLabel:String(unit||'').trim().slice(0,80)||'Vial',SortOrder:Math.max(0,...existing.map(t=>Number(t.SortOrder)||0))+10,Notes:''};
  }
  function safeLink(raw){const u=new URL(String(raw||'').trim());if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Lien HTTP(S) valide requis.');return u.href;}
  const api={metrics,permitted,inventoryRecord,safeLink};
  if(typeof window==='undefined')return api;
  const ns=window.BioDynaMitV112,sec=window.BioDynaMitV113,D=window.BioDynaMitDataPhase2;
  const q=id=>document.getElementById(id),e=v=>esc(String(v??''));
  const can=()=>permitted(state.connected,sec?.securityEnabled,sec?.role);
  function requireRole(){if(!can())throw Error('Cette action est réservée aux administrateurs et éditeurs connectés.');}
  function data(table){return D.tableRows(table).rows;}
  async function fresh(names){requireRole();for(const t of names)if(!state.tables.includes(t))throw Error('Table '+t+' absente. Demandez à un administrateur de vérifier la structure.');await D.ensure(names,{fresh:true,reason:'lab-home-v22'});requireRole();for(const t of names)if(D.errors.has(t)||!D.snapshots.has(t))throw Error('Lecture non confirmée : '+t);}
  const typeRows=()=>data('InventoryTypes').filter(t=>active(t.Enabled));
  const opts=(list,value,label)=>'<option value="">— Choisir —</option>'+list.map(x=>'<option value="'+e(value(x))+'">'+e(label(x))+'</option>').join('');
  const buttons='<p id="labV22Error" role="alert" class="bd-folder-error"></p><div class="row" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn" id="labV22Cancel">Annuler</button><button type="button" class="btn btn-primary" id="labV22Save">Confirmer</button></div>';
  function form(html,submit){
    requireRole();modal(html+buttons);const save=q('labV22Save'),cancel=q('labV22Cancel'),error=q('labV22Error');let busy=false;
    cancel.onclick=()=>{if(!busy)closeModal()};
    save.onclick=async()=>{if(busy)return;busy=true;save.disabled=true;cancel.disabled=true;error.textContent='';let attempted=false;
      try{requireRole();await submit(()=>{attempted=true});closeModal();}
      catch(err){error.textContent=String(err.message||err)+(attempted?' Vérifiez les données avant toute nouvelle tentative.':'');if(attempted){save.disabled=true;}}
      finally{busy=false;cancel.disabled=false;if(!attempted)save.disabled=false;}
    };
  }
  async function createInventory(){
    await fresh(['InventoryTypes']);
    form('<h2>Créer un inventaire</h2><p class="subtitle">Nouvel inventaire générique, sans modification de la structure Grist.</p><div class="field"><label for="labName">Nom *</label><input id="labName" maxlength="120" placeholder="Ex. Réactifs de microscopie"></div><div class="field"><label for="labSingular">Nom singulier</label><input id="labSingular" maxlength="120"></div><label class="v112-check"><input type="checkbox" id="labStorage"><span>Activer le stockage physique</span></label><div class="field"><label for="labTemp">Température indicative</label><input id="labTemp" maxlength="80"></div><div class="field"><label for="labUnit">Nom des unités</label><input id="labUnit" value="Vial" maxlength="80"></div>',async attempted=>{
      const values=[q('labName').value,q('labSingular').value,q('labStorage').checked,q('labTemp').value,q('labUnit').value];
      await fresh(['InventoryTypes']);const bytes=new Uint8Array(8);crypto.getRandomValues(bytes);const suffix=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
      const rec=inventoryRecord(...values,data('InventoryTypes'),suffix);
      attempted();await grist.docApi.applyUserActions([['AddRecord','InventoryTypes',null,rec]]);
      await fresh(['InventoryTypes']);if(data('InventoryTypes').filter(t=>t.Key===rec.Key).length!==1)throw Error('Création non confirmée.');
      renderNav();render();toast('Inventaire créé.');
    });
  }
  async function createFolder(){
    await fresh(['InventoryTypes']);requireRole();const list=typeRows();if(!list.length)throw Error('Aucun inventaire actif.');
    modal('<h2>Créer un sous-inventaire</h2><div class="field"><label for="labFolderType">Inventaire parent</label><select id="labFolderType">'+opts(list,t=>t.Key,t=>t.Name)+'</select></div><p class="subtitle">Choisissez l’inventaire et, ensuite, le dossier parent.</p><div class="row"><button class="btn" id="labFolderCancel">Annuler</button><button class="btn btn-primary" id="labFolderNext">Continuer</button></div>');
    q('labFolderCancel').onclick=closeModal;q('labFolderNext').onclick=async()=>{const type=q('labFolderType').value;if(!type)return toast('Choisissez un inventaire.');const btn=q('labFolderNext');btn.disabled=true;try{requireRole();const h=window.BioDynaMitHierarchy;if(!h?.openCreate)throw Error('Module de classement indisponible.');await h.openCreate(type);}catch(err){toast(String(err.message||err));}finally{btn.disabled=false;}};
  }
  async function openImport(){
    await fresh(['InventoryTypes']);
    modal('<h2>Importer un fichier</h2><p class="subtitle">Choisissez le format de la ressource à importer.</p><div class="ux-inventory-picker"><button class="ux-picker-row" id="labExcel">Excel (.xlsx, .xls) — données d’inventaire</button><button class="ux-picker-row" id="labDocument">Document — lien vers un fichier ou une publication</button></div><button class="btn" id="labImportCancel">Annuler</button>');
    q('labImportCancel').onclick=closeModal;q('labExcel').onclick=async()=>{try{await fresh(['InventoryTypes','InventoryItems','InventoryAttributes','FieldDefinitions','InventoryHistory']);window.BioDynaMitExcelImportV11758.openFromHome();}catch(err){toast(String(err.message||err));}};
    q('labDocument').onclick=()=>addDocument().catch(err=>toast(String(err.message||err)));
  }
  async function addDocument(){
    await fresh(['InventoryTypes','Antibodies','InventoryItems','Documents','InventoryDocuments']);
    form('<h2>Ajouter un document</h2><p class="subtitle">Enregistrez le lien HTTP(S) d’un document déjà hébergé dans un espace accessible au laboratoire. Aucun fichier local n’est téléversé.</p><div class="field"><label for="labDocType">Inventaire</label><select id="labDocType">'+opts(typeRows(),t=>t.Key,t=>t.Name)+'</select></div><div class="field"><label for="labDocRef">Référence</label><select id="labDocRef"><option value="">Choisir d’abord un inventaire</option></select></div><div class="field"><label for="labDocTitle">Titre *</label><input id="labDocTitle" maxlength="200"></div><div class="field"><label for="labDocKind">Type</label><select id="labDocKind"><option>Datasheet</option><option>Protocole</option><option>Publication</option><option>Autre</option></select></div><div class="field"><label for="labDocLink">Lien HTTP(S) *</label><input id="labDocLink" type="url"></div><div class="field"><label for="labDocNotes">Notes</label><textarea id="labDocNotes" maxlength="2000"></textarea></div>',async attempted=>{
      const type=q('labDocType').value,id=Number(q('labDocRef').value),Title=q('labDocTitle').value.trim(),Type=q('labDocKind').value,Link=safeLink(q('labDocLink').value),Notes=q('labDocNotes').value.trim();
      if(!type||!id||!Title)throw Error('Choisissez l’inventaire, la référence et le titre.');
      const primary=type==='primary_antibody',table=primary?'Documents':'InventoryDocuments',source=primary?'Antibodies':'InventoryItems',ref=primary?'Antibody':'Item';
      await fresh(['InventoryTypes',source,table]);
      if(!typeRows().some(t=>t.Key===type)||!data(source).some(r=>Number(r.id)===id&&(primary||r.InventoryType===type)&&active(r.Active)&&!/archiv/.test(normalize(r.Status))))throw Error('Référence indisponible.');
      if(data(table).some(r=>Number(r[ref])===id&&r.Link===Link))throw Error('Document déjà associé.');
      const rec={Title,Type,Link,Notes,[ref]:id,...(primary?{}:{InventoryType:type})};
      attempted();await grist.docApi.applyUserActions([['AddRecord',table,null,rec]]);await fresh([table]);
      if(!data(table).some(r=>Number(r[ref])===id&&r.Link===Link))throw Error('Document non confirmé.');toast('Document ajouté.');
    });
    q('labDocType').onchange=()=>{const type=q('labDocType').value,primary=type==='primary_antibody';const list=type?data(primary?'Antibodies':'InventoryItems').filter(r=>(primary||r.InventoryType===type)&&active(r.Active)&&!/archiv/.test(normalize(r.Status))):[];q('labDocRef').innerHTML=opts(list,r=>r.id,r=>[r.Name||r.FullName||r.Code,r.CatalogNumber].filter(Boolean).join(' — '));};
  }
  api.can=can;api.createInventory=createInventory;api.createFolder=createFolder;api.openImport=openImport;api.addDocument=addDocument;
  return api;
});
