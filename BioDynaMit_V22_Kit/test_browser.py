from pathlib import Path
from playwright.sync_api import sync_playwright
import json
HERE=Path(__file__).parent
SETUP='''
window.state={connected:true,tables:['InventoryTypes','Antibodies','InventoryItems','Documents','InventoryDocuments','InventoryAttributes','FieldDefinitions','InventoryHistory']};
window.BioDynaMitV112={};window.BioDynaMitV113={securityEnabled:true,role:'editor'};
window.db={InventoryTypes:[{id:1,Key:'primary_antibody',Name:'Primaires',Enabled:true},{id:2,Key:'secondary_antibody',Name:'Secondaires',Enabled:true}],Antibodies:[{id:1,Name:'MFN2'}],InventoryItems:[{id:2,InventoryType:'secondary_antibody',Name:'Anti souris'}],Documents:[],InventoryDocuments:[],InventoryAttributes:[],FieldDefinitions:[],InventoryHistory:[]};
window.BioDynaMitDataPhase2={tableRows:t=>({rows:db[t]}),ensure:async()=>{},errors:new Map(),snapshots:new Map(Object.keys(db).map(t=>[t,{}]))};
window.esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
window.modal=html=>document.getElementById('modalCard').innerHTML=html;window.closeModal=()=>document.getElementById('modalCard').innerHTML='';window.toast=s=>window.lastToast=s;window.renderNav=()=>{};window.render=()=>{};
window.calls=[];window.grist={docApi:{applyUserActions:async actions=>{calls.push(...actions);for(const [kind,t,id,rec] of actions){if(kind!=='AddRecord')throw Error('unexpected write');db[t].push({id:db[t].length+1,...rec});}}}};
window.BioDynaMitHierarchy={openCreate:async type=>{window.folderType=type;}};window.BioDynaMitExcelImportV11758={openFromHome:()=>{window.excelOpened=true;}};
'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=browser.new_page();page.set_content('<div id="modalCard"></div>');page.evaluate(SETUP);page.add_script_tag(path=str(HERE/'biodynamit-lab-home-v22.js'))
    report=[]
    def run(label,fn):
        fn();report.append(label);print('PASS:',label)
    def create():
        page.evaluate('BioDynaMitLabHomeV22.createInventory()');page.fill('#labName','Réactifs');page.check('#labStorage');page.click('#labV22Save');page.wait_for_function("db.InventoryTypes.some(r=>r.Name==='Réactifs')");assert page.evaluate("calls[0][1]")== 'InventoryTypes';assert page.evaluate("db.InventoryTypes.at(-1).Mode")=='generic'
    run('Éditeur : création d’un inventaire générique',create)
    def duplicate():
        page.evaluate('BioDynaMitLabHomeV22.createInventory()');page.fill('#labName','Réactifs');page.click('#labV22Save');page.wait_for_function("document.getElementById('labV22Error').textContent.includes('existe déjà')");assert page.evaluate('calls.length')==1;page.click('#labV22Cancel')
    run('Nom dupliqué : aucun nouvel enregistrement',duplicate)
    def folder():
        page.evaluate('BioDynaMitLabHomeV22.createFolder()');page.select_option('#labFolderType','secondary_antibody');page.click('#labFolderNext');page.wait_for_function("window.folderType==='secondary_antibody'");page.click('#labFolderCancel')
    run('Éditeur : sélection du parent et délégation au module hiérarchie simulé',folder)
    def excel():
        page.evaluate('BioDynaMitLabHomeV22.openImport()');page.click('#labExcel');page.wait_for_function('window.excelOpened===true');page.click('#labImportCancel')
    run('Éditeur : délégation à l’assistant Excel simulé',excel)
    def document(primary):
        page.evaluate('BioDynaMitLabHomeV22.addDocument()');page.select_option('#labDocType','primary_antibody' if primary else 'secondary_antibody');page.select_option('#labDocRef','1' if primary else '2');page.fill('#labDocTitle','Protocole');page.fill('#labDocLink','https://example.org/protocole.pdf');page.click('#labV22Save');table='Documents' if primary else 'InventoryDocuments';page.wait_for_function(f'db.{table}.length===1');assert page.evaluate(f'db.{table}[0].Title')=='Protocole'
    run('Éditeur : association documentaire primaire',lambda:document(True))
    run('Éditeur : association documentaire générique',lambda:document(False))
    def viewer():
        page.evaluate("BioDynaMitV113.role='viewer'");assert page.evaluate('BioDynaMitLabHomeV22.can()') is False;assert page.evaluate("BioDynaMitLabHomeV22.createInventory().then(()=>false,()=>true)");assert page.evaluate("BioDynaMitLabHomeV22.openImport().then(()=>false,()=>true)");assert page.evaluate("BioDynaMitLabHomeV22.createFolder().then(()=>false,()=>true)");assert page.evaluate('calls.length')==3
    run('Lecteur : accès aux trois parcours refusé',viewer)
    browser.close();print(f'{len(report)}/{len(report)} scénarios Chromium simulés réussis. Aucun Grist réel.')
