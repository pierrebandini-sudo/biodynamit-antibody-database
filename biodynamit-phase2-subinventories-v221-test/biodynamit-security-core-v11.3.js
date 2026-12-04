/* BioDynaMit v11.3 — pure security policy engine.
   No DOM, no Grist calls. Safe to unit-test in Node.
*/
(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.BioDynaMitSecurityCoreV113=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';

  const VERSION='11.3.2';

  const ROLES=Object.freeze({
    ADMIN:'admin',
    EDITOR:'editor',
    VIEWER:'viewer',
    UNCONFIGURED:'unconfigured', UNKNOWN:'unknown'
  });

  const ACTION_CLASS={
    AddRecord:'create', BulkAddRecord:'create',
    UpdateRecord:'update', BulkUpdateRecord:'update',
    RemoveRecord:'delete', BulkRemoveRecord:'delete',
    AddTable:'schema', AddColumn:'schema', AddVisibleColumn:'schema',
    ModifyColumn:'schema', RenameColumn:'schema', RemoveColumn:'schema',
    RemoveTable:'schema', RenameTable:'schema',
    AddViewSection:'schema', RemoveViewSection:'schema'
  };

  function actionName(action){
    return Array.isArray(action)?String(action[0]||''):String(action||'');
  }

  function classifyAction(action){
    const name=actionName(action);
    return ACTION_CLASS[name]||(
      /^Add/.test(name)?'create':
      /^Update|^Modify|^Rename/.test(name)?'update':
      /^Remove|^Delete/.test(name)?'delete':
      'other'
    );
  }

  function isMutation(action){
    return ['create','update','delete','schema'].includes(classifyAction(action));
  }

  function isDelete(action){ return classifyAction(action)==='delete'; }
  function isSchema(action){ return classifyAction(action)==='schema'; }

  function canApply(role,action,enforcement=true){
    // Never use an absent/disabled setting as an authorization grant.
    if(enforcement!==true) return {allowed:false,reason:'security_off'};
    if(role===ROLES.ADMIN) return {allowed:true,reason:'admin'};
    if(role===ROLES.VIEWER){
      return {allowed:false,reason:'viewer_read_only'};
    }
    if(role===ROLES.EDITOR){
      if(isDelete(action)) return {allowed:false,reason:'editor_no_delete'};
      if(isSchema(action)) return {allowed:false,reason:'editor_no_schema'};
      if(!['AddRecord','BulkAddRecord','UpdateRecord','BulkUpdateRecord'].includes(actionName(action))) return {allowed:false,reason:'unknown_action'};
      return {allowed:true,reason:'editor_create_update'};
    }
    return {allowed:false,reason:'unknown_role'};
  }

  function resolveRole({enabled,adminGate,editorGate}){
    if(enabled!==true)return ROLES.UNKNOWN;
    if(adminGate===true&&editorGate===true)return ROLES.ADMIN;
    if(adminGate!==true&&editorGate===true)return ROLES.EDITOR;
    if(adminGate===false&&editorGate===false)return ROLES.VIEWER;
    return ROLES.UNKNOWN;
  }

  function gateMarker(raw,key){
    let records;
    if(Array.isArray(raw))records=raw;
    else if(Array.isArray(raw?.records))records=raw.records;
    else if(Array.isArray(raw?.id)&&Array.isArray(raw.Key)&&Array.isArray(raw.Value)&&raw.id.length===raw.Key.length&&raw.id.length===raw.Value.length)records=raw.id.map((id,i)=>({id,Key:raw.Key[i],Value:raw.Value[i]}));
    else return null;
    if(!records.length)return false;
    const matching=records.filter(r=>r?.Key===key);
    return matching.length===1&&typeof matching[0].Value==='string'&&matching[0].Value.trim().length>0?true:null;
  }

  function roleLabel(role){
    return ({
      admin:'Administrateur',
      editor:'Utilisateur labo',
      viewer:'Lecture seule',
      unconfigured:'Sécurité non configurée', unknown:'Rôle non confirmé'
    })[role]||'Rôle inconnu';
  }

  function actionLabel(action){
    const cls=classifyAction(action);
    return ({
      create:'Création',
      update:'Modification',
      delete:'Suppression',
      schema:'Structure',
      other:'Action'
    })[cls];
  }

  function tableFromAction(action){
    return Array.isArray(action) && action.length>1 ? String(action[1]||'') : '';
  }

  return {
    VERSION,ROLES,ACTION_CLASS,actionName,classifyAction,isMutation,isDelete,isSchema,
    canApply,resolveRole,gateMarker,roleLabel,actionLabel,tableFromAction
  };
});
