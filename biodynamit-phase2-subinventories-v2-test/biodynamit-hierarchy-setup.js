/* One-time, explicitly confirmed, owner-only provisioning. Pure planning +
   readback. No network or schema mutation at boot; no existing ACL is edited. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BioDynaMitHierarchySetup=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const F='InventoryFolders',A='InventoryFolderAssignments',SETTINGS='PublicSettings',KEY='hierarchy_acl_verified_v1',VALUE='verified-v1';
 const R='_grist_ACLResources',U='_grist_ACLRules',T='_grist_Tables',COL='_grist_Tables_column';
 const roles=['OWNER','EDITOR','VIEWER'];
 const schemas={
  [F]:{InventoryType:'Text',Name:'Text',SortOrder:'Int',Active:'Bool',Parent:'Ref:InventoryFolders'},
  [A]:{InventoryType:'Text',SourceTable:'Text',ReferenceId:'Int',Folder:'Ref:InventoryFolders'}
 };
 // Only restrictive rules; no grants overriding existing default policy.
 const specs=[
  {tableId:F,colIds:'*',rules:[['user.Access != OWNER','-CUD'],['','-D']]},
  {tableId:A,colIds:'*',rules:[['user.Access not in [OWNER, EDITOR]','-CUD'],['','-D']]},
  {tableId:A,colIds:'InventoryType,SourceTable,ReferenceId',rules:[['','-U']]}
 ];
 function fail(msg){throw Error(msg);}
 function rows(raw,required){
  if(!raw||!Array.isArray(raw.id)||required.some(k=>!Array.isArray(raw[k])||raw[k].length!==raw.id.length))fail('Métadonnées Grist incomplètes : initialisation non autorisée.');
  if(raw.id.some(v=>!Number.isSafeInteger(v)||v<=0)||new Set(raw.id).size!==raw.id.length)fail('Identifiants de métadonnées invalides.');
  return raw.id.map((id,i)=>Object.fromEntries(Object.keys(raw).filter(k=>Array.isArray(raw[k])).map(k=>[k,raw[k][i]])));
 }
 function formula(s,role){
  s=String(s||'').trim().replace(/(['"])(owners|editors|viewers)\1/g,(_,q,r)=>({owners:'OWNER',editors:'EDITOR',viewers:'VIEWER'}[r]));if(!s||s==='True')return true;if(s==='False')return false;
  let m=/^user\.Access\s*(==|!=)\s*(OWNER|EDITOR|VIEWER)$/.exec(s);if(m)return m[1]==='=='?role===m[2]:role!==m[2];
  m=/^user\.Access\s+(in|not\s+in)\s*\[\s*((?:OWNER|EDITOR|VIEWER)(?:\s*,\s*(?:OWNER|EDITOR|VIEWER))*)\s*\]$/.exec(s);
  if(m){const found=m[2].split(',').map(x=>x.trim()).includes(role);return m[1]==='in'?found:!found;}
  // Unknown predicates are never interpreted or evaluated as JavaScript.
  return null;
 }
 function permission(text,letter){
  const s=String(text||'').trim();if(!s)return null;if(s==='all')return true;if(s==='none')return false;
  if(!/^(?:[+-][CRUDS]+)+$/.test(s))fail('Règles d’accès non reconnues : aucune modification automatique.');
  let v=null;for(const m of s.matchAll(/([+-])([CRUDS]+)/g))if(m[2].includes(letter)){if(v!==null&&v!==(m[1]==='+'))fail('Règle d’accès ambiguë.');v=m[1]==='+';}return v;
 }
 function snapshot(raw){
  const resources=rows(raw[R],['tableId','colIds']),rules=rows(raw[U],['resource','aclFormula','aclFormulaParsed','permissionsText','rulePos']),tables=rows(raw[T],['tableId']),columns=rows(raw[COL],['parentId','colId','type','isFormula','formula']);
  if(!resources.length||!rules.length||!resources.some(r=>r.tableId==='*'&&r.colIds==='*'))fail('Règles d’accès Grist non inspectables ou non activées.');
  const byRes=new Map(resources.map(r=>[r.id,r]));
  if(rules.some(r=>!byRes.has(Number(r.resource))))fail('Règles d’accès incomplètes.');
  return {resources,rules,tables,columns};
 }
 function forResource(s,resource,role,letter){
  for(const rule of s.rules.filter(r=>Number(r.resource)===resource.id).sort((a,b)=>Number(a.rulePos)-Number(b.rulePos)||a.id-b.id)){
   if(rule.userAttributes)continue;
   const p=permission(rule.permissionsText,letter);if(p===null)continue;
   if(String(rule.aclFormula||'').trim()){try{if(!Array.isArray(JSON.parse(rule.aclFormulaParsed)))throw Error();}catch(_){fail('Formule de permission non confirmée par Grist.');}}
   const match=formula(rule.aclFormula,role);if(match===null)fail('Une règle d’accès conditionnelle ne peut pas être vérifiée automatiquement.');
   if(match)return p;
  }return null;
 }
 function decision(s,table,column,role,letter){
  const levels=[s.resources.filter(r=>r.tableId===table&&r.colIds!=='*'&&String(r.colIds).split(',').map(x=>x.trim()).includes(column)),s.resources.filter(r=>r.tableId===table&&r.colIds==='*'),s.resources.filter(r=>r.tableId==='*'&&r.colIds==='*')];
  // Only accept one group for each scope. An ambiguous/custom overlapping ACL
  // must be reviewed by its owner, never overwritten by the widget.
  for(const level of levels){if(level.length>1)fail('Règles d’accès superposées non prises en charge.');if(level.length){const value=forResource(s,level[0],role,letter);if(value!==null)return value;}}
  return letter==='R'||role!=='VIEWER'&&['C','U','D'].includes(letter);
 }
 function columnsFor(s,table){const found=s.tables.filter(t=>t.tableId===table);if(found.length>1)fail('Table ambiguë : '+table);return found.length?s.columns.filter(c=>Number(c.parentId)===found[0].id):[];}
 function tableExists(s,name){return s.tables.some(t=>t.tableId===name);}
 function checkSharedSource(s,table){
  const cols=columnsFor(s,table);if(!cols.length)fail('Structure source non vérifiée : '+table);
  for(const role of roles)for(const col of cols)if(!decision(s,table,col.colId,role,'R'))fail('Lecture restreinte sur '+table+' : classement partagé non activé.');
 }
 function verifyBase(s){
  for(const t of ['Antibodies','InventoryItems','InventoryTypes',SETTINGS])checkSharedSource(s,t);
  // New table metadata must not become visible to a role that cannot read the
  // corresponding source records. Reject restricted/unknown source ACLs above.
  // PublicSettings is used solely for an owner-written attestation, not data.
  const cols=columnsFor(s,SETTINGS);
  for(const role of ['EDITOR','VIEWER'])for(const col of cols){
   if(decision(s,SETTINGS,col.colId,role,'C')||decision(s,SETTINGS,col.colId,role,'U')||decision(s,SETTINGS,col.colId,role,'D'))fail('PublicSettings doit être protégé en écriture pour les non-propriétaires.');
  }
  for(const col of ['Key','Value','Description'])if(!cols.some(c=>c.colId===col&&c.type==='Text'&&!c.isFormula&&!c.formula))fail('Structure PublicSettings incompatible.');
  // The gates must agree with the historical server policy, not only UI role.
  for(const [table,allowed] of [['SecurityAdminGate',['OWNER']],['SecurityEditorGate',['OWNER','EDITOR']]]){
   const c=columnsFor(s,table);if(!c.length)fail('Sécurité historique non vérifiable.');
   for(const role of roles)for(const col of c)if(decision(s,table,col.colId,role,'R')!==allowed.includes(role))fail('Droits historiques non conformes : '+table);
  }
 }
 function verifySchema(s,table){
  if(!tableExists(s,table))fail('Table absente : '+table);
  const cols=columnsFor(s,table);
  for(const [id,type] of Object.entries(schemas[table])){const c=cols.filter(x=>x.colId===id);if(c.length!==1||c[0].type!==type||c[0].isFormula||String(c[0].formula||'').trim())fail('Structure existante incompatible : '+table+'.'+id);}
  // Grist may add manualSort; no other extra columns/formulas accepted here.
  if(cols.some(c=>!Object.hasOwn(schemas[table],c.colId)&&c.colId!=='manualSort'))fail('Colonnes supplémentaires dans '+table+' : vérification manuelle nécessaire.');
 }
 function verifyPolicy(s){
  verifyBase(s);
  for(const table of [F,A]){
   verifySchema(s,table);
   for(const role of roles)for(const col of Object.keys(schemas[table])){
    const wantC=role==='OWNER'||table===A&&role==='EDITOR';
    const wantU=wantC&&(table!==A||col==='Folder');
    for(const [letter,expected] of [['R',true],['C',wantC],['U',wantU],['D',false]])if(decision(s,table,col,role,letter)!==expected)fail('Droits de classement non conformes : '+table+' ('+role+', '+letter+').');
   }
  }
  return true;
 }
 function plan(s,contents){
  verifyBase(s);
  const existing=[F,A].filter(t=>tableExists(s,t));
  for(const t of existing)verifySchema(s,t);
  if(existing.length===2){try{verifyPolicy(s);return [];}catch(e){if(s.resources.some(r=>[F,A].includes(r.tableId)))throw e;}}
  if(s.resources.some(r=>[F,A].includes(r.tableId)))fail('Des règles de classement existent déjà : elles ne seront pas modifiées automatiquement.');
  for(const t of existing){const data=contents[t];if(!data||!Array.isArray(data.id)||data.id.length)fail('Des données de classement existent déjà sans droits vérifiés. Aucune modification automatique.');}
  // Verify inherited rights for the new tables before any action.
  for(const role of roles)for(const t of [F,A]){
   if(!decision(s,t,'Name',role,'R'))fail('Droits de lecture par défaut incompatibles.');
   if(role==='OWNER'||(role==='EDITOR'&&t===A))for(const p of ['C','U'])if(!decision(s,t,'Name',role,p))fail('Droits d’écriture par défaut insuffisants.');
  }
  const actions=[];
  if(!existing.includes(F)){
   actions.push(['AddTable',F,Object.entries(schemas[F]).filter(([k])=>k!=='Parent').map(([id,type])=>({id,type,isFormula:false}))]);
   actions.push(['AddColumn',F,'Parent',{type:schemas[F].Parent,isFormula:false}]);
  }
  if(!existing.includes(A))actions.push(['AddTable',A,Object.entries(schemas[A]).map(([id,type])=>({id,type,isFormula:false}))]);
  let pos=Math.max(0,...s.rules.map(r=>Number(r.rulePos)||0));
  specs.forEach((spec,i)=>{const tmp=-1-i;actions.push(['AddRecord',R,tmp,{tableId:spec.tableId,colIds:spec.colIds}]);for(const [aclFormula,permissionsText] of spec.rules)actions.push(['AddRecord',U,null,{resource:tmp,aclFormula,permissionsText,rulePos:++pos,memo:'BioDynaMit — sous-inventaires'}]);});
  return actions;
 }
 function markerAction(raw){
  const list=rows(raw,['Key','Value','Description']).filter(r=>r.Key===KEY);if(list.length>1)fail('Marqueur de sécurité ambigu.');
  if(list.length&&list[0].Value===VALUE)return null;
  if(list.length)fail('Marqueur de sécurité incompatible.');
  return ['AddRecord',SETTINGS,null,{Key:KEY,Value:VALUE,Description:'Droits des sous-inventaires vérifiés par le propriétaire.'}];
 }
 function markerValid(raw){try{const list=rows(raw,['Key','Value','Description']).filter(r=>r.Key===KEY);return list.length===1&&list[0].Value===VALUE;}catch(_){return false;}}
 async function initialize({read,apply,confirmed,role,securityEnabled}){
  if(confirmed!==true||role!=='admin'||securityEnabled!==true)fail('Confirmation explicite et droits administrateur requis.');
  const meta=async()=>Object.fromEntries(await Promise.all([R,U,T,COL].map(async n=>[n,await read(n)])));
  let s=snapshot(await meta());const contents={};
  for(const t of [F,A])if(tableExists(s,t))contents[t]=await read(t);
  const actions=plan(s,contents);
  // Check marker shape before the structural change. Do not repair conflicting markers.
  markerAction(await read(SETTINGS));
  if(actions.length){await apply(actions);s=snapshot(await meta());}
  verifyPolicy(s);
  for(const t of [F,A]){const raw=await read(t);rows(raw,Object.keys(schemas[t]));}
  const marker=markerAction(await read(SETTINGS));if(marker)await apply([marker]);
  if(!markerValid(await read(SETTINGS)))fail('Activation non confirmée. Aucune création de dossier autorisée.');
  return {created:actions.length>0};
 }
 return Object.freeze({F,A,SETTINGS,KEY,VALUE,R,U,T,COL,schemas,specs,snapshot,decision,verifyBase,verifyPolicy,plan,markerValid,initialize});
});
