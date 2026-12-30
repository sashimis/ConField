'use strict'
const {fs,path,out,qa,open,html,json}=require('./lib.cjs')
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {DatabaseSync}=require('node:sqlite')
const axe=fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8')

async function main(){
 const exe=path.join(out,'ConField170-QA.app/Contents/MacOS/ConField')
 assert(fs.existsSync(exe),'Missing QA binary: '+exe)

 // 1. Native CLI --self-test (Schema 6, patchDraft, compiled_cards drift, Obsidian anti-collision & broken [[CARD_ID]])
 const selfRaw=execFileSync(exe,['--self-test'],{encoding:'utf8',timeout:30000}).trim()
 const selfRes=JSON.parse(selfRaw)
 assert.equal(selfRes.ok,true,'self-test ok')
 assert.equal(selfRes.schemaVersion,6,'schemaVersion 6')
 assert.equal(selfRes.draftPatched,true,'draftPatched')
 assert.equal(selfRes.driftDetected,true,'driftDetected')
 assert.equal(selfRes.blockedVaultRoot,true,'blockedVaultRoot')
 assert.equal(selfRes.blockedManagedFolder,true,'blockedManagedFolder')
 assert.equal(selfRes.obsidianPushed,1,'obsidianPushed')
 assert.equal(selfRes.brokenLinksDetected,1,'brokenLinksDetected')

 // 2. Inspect actual QA SQLite DB schema version & tables
 const dbFile=path.join(qa,'TestUser/ConField.sqlite')
 const db=new DatabaseSync(dbFile,{readOnly:true})
 const uv=db.prepare('PRAGMA user_version').get().user_version
 assert.equal(uv,6,'QA DB user_version must be 6')
 const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name)
 for(const t of ['external_bindings','compiled_cards','page_offset_receipts']){
  assert(tables.includes(t),'Missing Schema 6 table: '+t)
 }
 db.close()

 // 3. Playwright UI & WCAG AA Accessibility QA on V1.7.0 Stitch Deep Cypress rail + Interop Modal (Light & Dark, Desktop & Mobile)
 const browser=await open()
 const a11yResults=[]
 try{
  const page=await browser.newPage({viewport:{width:1366,height:860},offline:true})
  await page.addInitScript(()=>{
   const mockState={
    schema:'confield16',active:'',theme:'light',courses:[],
    entries:[{id:'11111111-1111-4111-8111-111111111111',kind:'reference',title:'Synthetic Media Study',tags:'media,fieldwork',folder:'Media',body:'Sample note',search:'Synthetic Media Study',files:[{id:'22222222-2222-4222-8222-222222222222.pdf',name:'Media.pdf',kind:'pdf',size:0,digest:'ext-ZOT01',storage_mode:'external_zotero',external_path:'/tmp/nonexistent.pdf',zotero_key:'ZOT01',status:'External Zotero PDF (read-only link)'}],updated:Date.now(),csl:{id:'11111111-1111-4111-8111-111111111111',type:'book',title:'Synthetic Media Study',DOI:'10.1234/demo'}}],
    projects:[{id:'33333333-3333-4333-8333-333333333333',name:'V1.7 Interop Study',items:[],pins:['11111111-1111-4111-8111-111111111111'],favorites:[],templates:[],updated:Date.now()-16*86400000,docs:[{id:'44444444-4444-4444-8444-444444444444',title:'Chapter 1',question:'',ops:[{insert:'Hello V1.7\n'}],refs:{},cursor:0,versions:[],updated:Date.now()}]}],
    externalBindings:[{id:'55555555-5555-4555-8555-555555555555',entry_id:'11111111-1111-4111-8111-111111111111',provider:'zotero',library_id:'1',remote_key:'ZOT01',citekey:'demo2026',remote_version:1,local_hash:'',remote_hash:'',base_hash:'',sync_state:'synced',synced_at:Date.now()}],
    compiledCards:[{card_id:'CARD-01',domain:'research',card_type:'concept_card',title:'Field Interop',status:'verified',verification_tier:'T3',formal_state_boundary:'personal_working_note',body_md:'Core concept note.',source_refs:[],source_hashes:{},updated_at:Date.now()}],
    pageOffsets:[]
   }
   window.webkit={messageHandlers:{desk:{postMessage:async m=>{
    if(m.op==='language')return m.locale||'zh-Hans'
    if(m.op==='load')return JSON.stringify(mockState)
    if(m.op==='zoteroDiscover')return {found:true,dataDir:'/mock/Zotero',baseAttachmentPath:'',source:'mock',desktopApiOnline:false}
    if(m.op==='checkCardDrift')return []
    if(m.op==='openExternalLink'){
     if(!/^(zotero|obsidian):\/\//i.test(m.url||''))throw Error('Only zotero:// and obsidian:// links are allowed.')
     return {allowed:true}
    }
    return true
   }}}}
  })
  await page.goto('file://'+html)
  await page.waitForSelector('.brand')
  await page.addScriptTag({content:axe})

  const checkAxe=async label=>{
   const res=await page.evaluate(()=>axe.run(document,{rules:{'color-contrast':{enabled:true}}}))
   a11yResults.push({label,violations:res.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.length}))})
   assert.equal(res.violations.length,0,'axe violations on '+label+': '+JSON.stringify(res.violations))
  }

  // Home Light with Stitch V7 Deep Cypress rail + dual-state stalled badge
  await checkAxe('home-light-1366')
  await page.screenshot({path:path.join(qa,'v170-home-light.png')})

  // Open Interop Modal -> Zotero, Obsidian, Cards tabs
  await page.click('[data-a="openInterop:zotero"]')
  await page.waitForSelector('.interopTabs')
  await checkAxe('interop-zotero-light')
  await page.screenshot({path:path.join(qa,'v170-interop-modal.png')})
  await page.click('[data-a="interopTab:obsidian"]')
  await checkAxe('interop-obsidian-light')
  await page.click('[data-a="interopTab:cards"]')
  await checkAxe('interop-cards-light')
  await page.click('[data-a="close"]')

  // Dark theme
  await page.click('[data-a="theme"]')
  await checkAxe('home-dark-1366')

  // Narrow mobile width
  await page.setViewportSize({width:360,height:740})
  await checkAxe('home-dark-360')
 }finally{await browser.close()}

 const summary={ok:true,selfTest:selfRes,schemaVersion:6,a11yChecks:a11yResults}
 json(path.join(qa,'v17a-qa.json'),summary)
 console.log('V1.7a QA passed:',a11yResults.length,'WCAG checks + native --self-test')
}
main().catch(e=>{console.error(e);process.exitCode=1})
