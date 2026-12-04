#!/usr/bin/env python3
"""Build a separate V2.2 TEST from the exact published V2.1 source directory or ZIP."""
from pathlib import Path
import argparse, hashlib, shutil, tempfile, zipfile, subprocess, sys, json
BASE='biodynamit-phase2-subinventories-v21-test'
DEST='biodynamit-phase2-subinventories-v22-test'
OLD='integrated-phase2-SUBINVENTORIES-V21-TEST.html'
NEW='integrated-phase2-SUBINVENTORIES-V22-TEST.html'
EXPECTED={OLD:'075f0c6bfe8f20ad71cf20cdbf658e2e2d64c394','biodynamit-hierarchy.js':'5e46b4e8f8e19db9e6f2784c862f4c0fc1e79e08','biodynamit-hierarchy-core.js':'35fab8777883484cabbb7a49aa9c782913e84a71','biodynamit-hierarchy-setup.js':'ec635a3646df069e9f4be18b76001f42770df744','biodynamit-ux-style-a.js':'e88f8c62747ce1bfebd671be2b7e147c5fe8d997','biodynamit-excel-import-v11.7.5.8.js':'dff2228dd0f16475c052b127d9600e43ab375faf'}
HERE=Path(__file__).resolve().parent

def blob(data):return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
def replace(s,old,new):
    n=s.count(old)
    if n!=1:raise RuntimeError(f'Ancre attendue une seule fois, trouvée {n}: {old[:120]}')
    return s.replace(old,new,1)

def patch_html(s):
    s=replace(s,'V2.1 TEST — Réceptions et aliquots','V2.2 TEST — Gestion du laboratoire')
    s=replace(s,'<script defer src="biodynamit-hierarchy.js"></script>','<script defer src="biodynamit-hierarchy.js?v=22"></script>')
    for f in ['biodynamit-hierarchy-core.js','biodynamit-hierarchy-setup.js','biodynamit-ux-style-a.js']:
        s=replace(s,f'src="{f}"',f'src="{f}?v=22"')
    s=replace(s,'<script defer src="biodynamit-ux-style-a.js?v=22"></script>','<script defer src="biodynamit-lab-home-v22.js?v=22"></script>\n<script defer src="biodynamit-ux-style-a.js?v=22"></script>')
    return replace(s,'biodynamit-excel-import-v11.7.5.8.js?v=11.7.5.8','biodynamit-excel-import-v11.7.5.8.js?v=11.7.5.8-v22')

def patch_core(s):
    return replace(s,"if(role!=='admin'&&(role!=='editor'||table===FOLDERS))throw Error('Droits insuffisants pour le classement.');", "if(role!=='admin'&&(role!=='editor'||(table===FOLDERS&&kind!=='AddRecord')))throw Error('Droits insuffisants pour le classement.');")

def patch_setup(s):
    s=replace(s,"{tableId:F,colIds:'*',rules:[['user.Access != OWNER','-CUD'],['','-D']]}","{tableId:F,colIds:'*',rules:[['user.Access not in [OWNER, EDITOR]','-CUD'],['','-D']]}")
    s=replace(s,"const wantC=role==='OWNER'||table===A&&role==='EDITOR';","const wantC=role==='OWNER'||role==='EDITOR';")
    return replace(s,"if(role==='OWNER'||(role==='EDITOR'&&t===A))for", "if(role==='OWNER'||role==='EDITOR')for")

def patch_hierarchy(s):
    s=replace(s,"const canClass=()=>state.connected&&['admin','editor'].includes(role());","const canClass=()=>state.connected&&['admin','editor'].includes(role());\n const canCreateFolder=()=>canClass()&&sec.securityEnabled===true;")
    s=replace(s,"${admin?'<button type=\"button\" class=\"btn btn-primary btn-sm\" data-folder-create>+ Créer un sous-inventaire</button>':''}","${canCreateFolder()?'<button type=\"button\" class=\"btn btn-primary btn-sm\" data-folder-create>+ Créer un sous-inventaire</button>':''}")
    s=replace(s,"if(!canAdmin())return toast('Création de sous-inventaires réservée aux administrateurs.');","if(!canCreateFolder()||(needsSetup&&!canAdmin()))return toast('Création réservée aux éditeurs et administrateurs ; activation réservée aux administrateurs.');")
    s=replace(s,"if(!canAdmin())throw Error('Droits administrateur requis.');\n     if(setupRequired){","if(!canCreateFolder()||(setupRequired&&!canAdmin()))throw Error('Droits insuffisants pour cette création.');\n     if(setupRequired){")
    s=replace(s,"window.BioDynaMitHierarchy=Object.freeze({mount,filter,captureCreation,assignCreated,decorateDetail,status,model,selected,currentType,inList,refresh});", """async function openCreate(type){
  await Promise.resolve(sec.readyPromise);
  if(!canCreateFolder()||!validTypes().has(type))throw Error('Inventaire ou rôle non autorisé.');
  await D.ensure(['InventoryTypes',C.sourceFor(type),'PublicSettings'],{fresh:true,reason:'folder-create-home'});
  if(status()==='absent'){if(!canAdmin())throw Error('Demandez à un administrateur d’activer les sous-inventaires.');return createFolder(type,0,true);}
  await refresh({fresh:true});models.clear();
  if(status()!=='ready'){if(canAdmin()&&status()==='unverified')return createFolder(type,0,true);throw Error('Classement indisponible : vérifiez la structure et les permissions.');}
  if(!canCreateFolder()||!validTypes().has(type))throw Error('Inventaire ou rôle non autorisé.');
  return createFolder(type,0,false);
 }
 window.BioDynaMitHierarchy=Object.freeze({mount,filter,captureCreation,assignCreated,decorateDetail,status,model,selected,currentType,inList,refresh,openCreate});""")
    return s

def patch_ux(s):
    s=replace(s,"    const A=rows(state.data.Antibodies),V=rows(state.data.Vials);\n    // Identical predicates and population to the Phase 2 dashboard.\n    const low=V.filter(v=>/50|20|faible/i.test(v.FillStatus||'')||Number(v.EstimatedVolume_uL||999)<30).length;\n    const unr=V.filter(v=>normalizeName(v.Status)==='a ranger').length;", """    const lab=window.BioDynaMitLabHomeV22;
    const {low,unr}=lab.metrics(ns.inventoryTypes?.()||[],rows(state.data.Vials||[]),rows(state.data.InventoryUnits||[]));""")
    s=replace(s,"Phase 2 IF & dossiers · TEST","Phase 2 · V2.2 TEST")
    s=replace(s,"      '<section class=\"ux-metrics\" aria-label=\"Indicateurs des anticorps primaires\">'+\n      metric('antibody',A.length,'Anticorps primaires','Références du catalogue','catalogue')+\n      metric('vial',V.length,'Vials','Exemplaires physiques primaires','vials')+\n      metric('alert',low,'Stocks à surveiller','Vials primaires · critères existants','alerts')+\n      metric('box',unr,'Vials à ranger','Statut « À ranger » · primaires','vials')+'</section>'+", """      '<section class="card ux-panel" data-lab-v22-actions hidden><div class="ux-section-head"><h2>Gestion des inventaires</h2></div><div class="ux-quick-actions" style="grid-template-columns:repeat(auto-fit,minmax(210px,1fr))">'+
      '<button class="ux-quick-action" data-ux-action="labInventory">'+icon('plus')+'<span><strong>Créer un inventaire</strong><small>Nouvelle catégorie</small></span>'+icon('arrow')+'</button>'+
      '<button class="ux-quick-action" data-ux-action="labFolder">'+icon('grid')+'<span><strong>Créer un sous-inventaire</strong><small>Organiser les ressources</small></span>'+icon('arrow')+'</button>'+
      '<button class="ux-quick-action" data-ux-action="labImport">'+icon('document')+'<span><strong>Importer un fichier</strong><small>Excel et liens documentaires</small></span>'+icon('arrow')+'</button></div></section>'+
      '<section class="ux-metrics" style="grid-template-columns:repeat(2,minmax(0,1fr))" aria-label="Indicateurs du laboratoire">'+
      metric('alert',low,'Stocks à surveiller','Tous les inventaires actifs · critères existants','alerts')+
      metric('box',unr,'Vials à ranger','Tous les inventaires actifs · statut À ranger','alerts')+'</section>'+""")
    s=replace(s,"    const admin=document.querySelector('.sidebar-bottom [data-route=\"admin\"]');","    const labActions=host.querySelector('[data-lab-v22-actions]');\n    if(labActions)labActions.hidden=!(roleKnown&&window.BioDynaMitLabHomeV22?.can());\n    const admin=document.querySelector('.sidebar-bottom [data-route=\"admin\"]');")
    s=replace(s,"    create:()=>openInventoryPicker(true),inventories:()=>openInventoryPicker(false),", """    create:()=>openInventoryPicker(true),inventories:()=>openInventoryPicker(false),
    labInventory:()=>window.BioDynaMitLabHomeV22.createInventory().catch(err=>toast(String(err.message||err))),
    labFolder:()=>window.BioDynaMitLabHomeV22.createFolder().catch(err=>toast(String(err.message||err))),
    labImport:()=>window.BioDynaMitLabHomeV22.openImport().catch(err=>toast(String(err.message||err))),""")
    return s

def patch_excel(s):
    s=replace(s,"  async function applyImport(){\n    if(!state.connected)","""  let importBusy=false,homeImport=false;
  async function applyImport(){
    if(importBusy)return toast('Un import est déjà en cours.');
    if(homeImport&&!window.BioDynaMitLabHomeV22?.can())return toast('Droits de création insuffisants.');
    if(homeImport&&!q('#v11755Confirm')?.checked)return toast('Confirme le plan avant l’import.');
    if(homeImport&&!genericTypes().some(t=>t.Key===X.type&&t.Enabled!==false))return toast('Choisis un inventaire actif.');
    importBusy=true;const controls=[...document.querySelectorAll('#v11756HomeImport input,#v11756HomeImport button,#v11756HomeImport select')];controls.forEach(c=>c.disabled=true);
    try{await applyImportExisting();}finally{importBusy=false;controls.forEach(c=>c.disabled=false);}
  }
  async function applyImportExisting(){
    if(!state.connected)""")
    s=replace(s,"Pour créer une nouvelle liste, passe par Administration → Inventaires → + Ajouter, avec Mode = generic.","Pour créer une nouvelle liste, utilise Créer un inventaire depuis l’accueil.")
    s=replace(s,"  function decorateImportsAdmin(){\n    const body=q('#v112AdminBody');","  function decorateImportsAdmin(){\n    if(!importBusy)homeImport=false;\n    const body=q('#v112AdminBody');")
    s=replace(s,"  window.BioDynaMitExcelImportV11758={\n    version:VERSION,state:X,rebuild,applyImport,patchImportedList,", """  function openFromHome(){
    if(importBusy)return toast('Un import est déjà en cours.');
    if(!window.BioDynaMitLabHomeV22?.can())return toast('Droits de création insuffisants.');
    homeImport=true;Object.assign(X,{workbook:null,fileName:'',sheetName:'',rows:[],headerRow:1,type:'',columns:[],plan:[]});
    modal('<div id="v11756HomeImport"><h2>Importer un fichier Excel</h2><p class="subtitle">Sélectionnez le fichier puis vérifiez les colonnes, l’inventaire et le plan avant confirmation.</p><div class="row"><label class="btn btn-primary">Choisir un fichier Excel<input id="v11756HomeFile" type="file" accept=".xlsx,.xls" hidden></label><button class="btn" id="v11756HomeClose">Fermer</button></div><div id="v11755ImportWorkspace" style="margin-top:12px"></div></div>');
    q('#v11756HomeClose').onclick=()=>{if(!importBusy)closeModal();};
    q('#v11756HomeFile').onchange=ev=>{if(importBusy||!window.BioDynaMitLabHomeV22?.can())return;chooseFile(ev.target.files?.[0]).catch(err=>toast('Erreur Excel : '+String(err.message||err)));};
    renderWorkspace();
  }
  window.BioDynaMitExcelImportV11758={
    version:VERSION,state:X,rebuild,applyImport,patchImportedList,openFromHome,""")
    return s

PATCHES={OLD:patch_html,'biodynamit-hierarchy-core.js':patch_core,'biodynamit-hierarchy-setup.js':patch_setup,'biodynamit-hierarchy.js':patch_hierarchy,'biodynamit-ux-style-a.js':patch_ux,'biodynamit-excel-import-v11.7.5.8.js':patch_excel}

def safe_extract(archive,target):
    with zipfile.ZipFile(archive) as z:
        for item in z.infolist():
            if not (target/item.filename).resolve().is_relative_to(target.resolve()):raise RuntimeError('Chemin ZIP invalide.')
        z.extractall(target)

def locate(source,tmp):
    if source.is_file():
        if source.suffix.lower()!='.zip':raise RuntimeError('Le fichier source doit être un ZIP.')
        safe_extract(source,tmp);source=tmp
    hits=list(source.rglob(OLD)) if source.is_dir() else []
    if len(hits)!=1:raise RuntimeError(f'Il faut une seule V2.1 TEST contenant {OLD} (trouvées : {len(hits)}).')
    return hits[0].parent

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('source',type=Path);p.add_argument('--output',type=Path,default=HERE);a=p.parse_args()
    out=a.output.resolve();out.mkdir(parents=True,exist_ok=True);target=out/DEST;archive=out/(DEST+'.zip')
    if target.exists() or archive.exists():raise RuntimeError('La sortie existe déjà. Déplacez-la avant de relancer.')
    with tempfile.TemporaryDirectory() as td:
        tmp=Path(td);src=locate(a.source.resolve(),tmp/'input');stage=tmp/DEST
        for name,expected in EXPECTED.items():
            raw=(src/name).read_bytes();actual=blob(raw)
            if actual!=expected and blob(raw.replace(b'\r\n',b'\n'))!=expected:
                raise RuntimeError(f'Version source différente : {name} ({actual}). Aucun dossier publié.')
        shutil.copytree(src,stage)
        for name,patch in PATCHES.items():
            path=stage/name;s=path.read_text(encoding='utf-8');modified=patch(s)
            path.write_text(modified,encoding='utf-8',newline='\n')
        (stage/OLD).rename(stage/NEW)
        shutil.copy2(HERE/'biodynamit-lab-home-v22.js',stage/'biodynamit-lab-home-v22.js')
        # Verify all unaffected files, including 3D modules and V2.1 reception logic.
        original={str(f.relative_to(src)):hashlib.sha256(f.read_bytes()).hexdigest() for f in src.rglob('*') if f.is_file()}
        preserved=[n for n,h in original.items() if n not in PATCHES and hashlib.sha256((stage/n).read_bytes()).hexdigest()==h]
        if len(preserved)!=len(original)-len(PATCHES):raise RuntimeError('Un fichier hors périmètre a changé.')
        node=shutil.which('node');checked=[]
        if node:
            for name in [n for n in PATCHES if n.endswith('.js')]+['biodynamit-lab-home-v22.js']:
                subprocess.run([node,'--check',str(stage/name)],check=True);checked.append(name)
            subprocess.run([node,'--test',str(HERE/'test_v22.cjs')],check=True)
        report={'source_files':len(original),'unchanged_files':len(preserved),'modified_files':list(PATCHES),'new_file':'biodynamit-lab-home-v22.js','node_syntax_checked':checked,'grist_real_tested':False,'browser_integration_tested':False}
        (stage/'V22_BUILD_REPORT.json').write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf-8')
        shutil.copytree(stage,target)
        with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
            for f in target.rglob('*'):
                if f.is_file():z.write(f,Path(DEST)/f.relative_to(target))
        print(json.dumps(report,indent=2,ensure_ascii=False));print('Dossier :',target);print('ZIP :',archive)
if __name__=='__main__':
    try:main()
    except Exception as e:print('ERREUR :',e,file=sys.stderr);sys.exit(1)
