'use strict'
const fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {open,qa,json}=require('./lib.cjs')
const axe=fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8')

async function main(){
 const distHtml=path.resolve('build/rust-dist/index.html')
 const appBin=path.resolve('build/v170-rust/ConField-Rust.app/Contents/MacOS/ConField')
 assert(fs.existsSync(distHtml),'Missing build/rust-dist/index.html')
 assert(fs.existsSync(appBin),'Missing compiled Rust binary: '+appBin)

 // 1. Run compiled Rust binary --self-test
 const selfRaw=execFileSync(appBin,['--self-test'],{encoding:'utf8',timeout:30000}).trim()
 const selfRes=JSON.parse(selfRaw)
 for(const k of ['ok','draftPatched','ftsChineseHit','driftDetected','portableBackupRestored','blockedVaultRoot','blockedManagedFolder','windowsPrefsParsed','blockedHttpScheme','allowedDeepLinks']){
  assert.equal(selfRes[k],true,'Rust --self-test failed on '+k)
 }
 assert.equal(selfRes.schemaVersion,6)
 assert.equal(selfRes.obsidianPushed,1)
 assert.equal(selfRes.brokenLinksDetected,1)

 // 2. Prepare real synthetic PDF & WAV fixtures for offline PDF.js & HTML5 Media QA
 const sampleDir=process.env.CONFIELD_SAMPLES||path.resolve('build/v170/qa/Samples')
 const pdfPath=path.join(sampleDir,'Reference.pdf')
 const wavPath=path.join(sampleDir,'Audio.wav')
 assert(fs.existsSync(pdfPath),'Missing Reference.pdf sample')
 assert(fs.existsSync(wavPath),'Missing Audio.wav sample')
 const pdfBase64=fs.readFileSync(pdfPath).toString('base64')
 const wavBase64=fs.readFileSync(wavPath).toString('base64')

 // 3. Playwright offline end-to-end QA of tauri-bridge.js + real PDF.js rendering + PDF.js text indexing + HTML5 Media Stamp + WCAG AA
 const browser=await open()
 const a11yResults=[]
 let pdfRendered={ok:false,total:0,textLen:0,width:0,height:0}
 let indexResult=null
 let mediaStamped=''
 try{
  const page=await browser.newPage({viewport:{width:1366,height:860},offline:true})
  await page.addInitScript(({pdfB64,wavB64})=>{
   const eid='11111111-1111-4111-8111-111111111111'
   const attId='22222222-2222-4222-8222-222222222222.pdf'
   const pid='33333333-3333-4333-8333-333333333333'
   const did='44444444-4444-4444-8444-444444444444'
   const audId='55555555-5555-4555-8555-555555555555.wav'
   const mockState={
    schema:'confield16',active:'',theme:'light',courses:[],
    entries:[{
     id:eid,kind:'reference',title:'Offline PDF.js Verification Paper',tags:'rust,pdfjs',folder:'Cross-Platform',
     body:'Notes on Rust + Tauri v2.',search:'Offline PDF.js Verification Paper',
     files:[{id:attId,name:'Reference.pdf',kind:'pdf',size:12000,digest:'mock-sha',status:'Not indexed'}],
     updated:Date.now(),
     csl:{id:eid,type:'book',title:'Offline PDF.js Verification Paper',DOI:'10.1234/rust-poc'}
    }],
    projects:[{
     id:pid,name:'Rust Dual-OS Study',
     items:[{id:audId,name:'Audio.wav',kind:'audio',code:'M001',size:8000,digest:'wav-sha',group:'S01',memo:'',marks:[]}],
     pins:[eid],favorites:[],templates:[],updated:Date.now(),
     docs:[{id:did,title:'Draft 1',question:'',ops:[{insert:'Cross-platform test\n'}],refs:{},cursor:0,versions:[],updated:Date.now()}]
    }],
    externalBindings:[],compiledCards:[],pageOffsets:[]
   }
   window.__CONFIELD_RUST_MOCK__=async(cmd,{payload})=>{
    const op=payload.op
    if(op==='language')return payload.locale||'zh-Hans'
    if(op==='load')return JSON.stringify(mockState)
    if(op==='preview')return {kind:'pdf',pdfBase64:pdfB64}
    if(op==='readPdfBytes')return {pdfBase64:pdfB64}
    if(op==='storeIndexPages')return {total:payload.total,indexed:payload.pages.length,text:payload.pages.filter(Boolean).length}
    if(op==='readMedia')return {kind:'audio',mime:'audio/wav',data:wavB64}
    if(op==='zoteroDiscover')return {found:true,dataDir:'C:\\Users\\Teacher\\Zotero',baseAttachmentPath:'',source:'prefs.js',desktopApiOnline:false}
    if(op==='checkCardDrift')return []
    return true
   }
  },{pdfB64:pdfBase64,wavB64:wavBase64})

  await page.goto('file://'+distHtml)
  await page.waitForSelector('.brand')
  await page.addScriptTag({content:axe})

  const checkAxe=async label=>{
   const res=await page.evaluate(()=>axe.run(document,{rules:{'color-contrast':{enabled:true}}}))
   a11yResults.push({label,violations:res.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.length}))})
   assert.equal(res.violations.length,0,'axe violations on '+label+': '+JSON.stringify(res.violations))
  }

  await checkAxe('rust-home-light-1366')

  // Exercise real offline PDF.js rendering via Personal Library -> Read
  await page.click('[data-a="readEntry:11111111-1111-4111-8111-111111111111"]')
  await page.waitForSelector('#readImage img',{timeout:15000})
  await page.waitForFunction(()=>{
   const img=document.querySelector('#readImage img')
   return img&&img.complete&&img.naturalWidth>100
  },{timeout:15000})
  pdfRendered=await page.evaluate(()=>{
   const img=document.querySelector('#readImage img')
   const text=document.querySelector('#readImage .textLayer p')?.textContent||''
   const total=document.querySelector('#pageTotal')?.textContent||''
   return {ok:img.src.startsWith('data:image/jpeg;base64,'),total,textLen:text.length,width:img.naturalWidth,height:img.naturalHeight}
  })
  assert.equal(pdfRendered.ok,true,'PDF.js JPEG render failed')
  assert(pdfRendered.width>100&&pdfRendered.height>100,'PDF.js image dimensions too small')
  await checkAxe('rust-pdfjs-reader-light')
  const outQa=path.resolve('build/v170-rust')
  fs.mkdirSync(outQa,{recursive:true})
  await page.screenshot({path:path.join(outQa,'rust-pdfjs-reader.png')})

  // Exercise real offline PDF.js full-text indexing via window.confieldCall('indexPdf', ...)
  indexResult=await page.evaluate(()=>window.confieldCall('indexPdf',{project:'11111111-1111-4111-8111-111111111111',id:'22222222-2222-4222-8222-222222222222.pdf',digest:'mock-sha'}))
  assert(indexResult&&indexResult.total>=1&&indexResult.indexed>=1,'PDF.js indexing failed: '+JSON.stringify(indexResult))

  // Close reader, open project -> open Audio.wav -> launch cross-platform HTML5 media player & test mediaStamp!
  await page.click('[data-a="endReader"]')
  await page.click('[data-a="open:33333333-3333-4333-8333-333333333333"]')
  await page.click('[data-a="library"]')
  await page.click('[data-a="item:55555555-5555-4555-8555-555555555555.wav"]')
  await page.click('[data-a="play"]')
  await page.waitForSelector('#rustMediaPanel audio')
  await checkAxe('rust-media-panel-light')
  await page.click('#rustMediaStamp')
  mediaStamped=await page.inputValue('#time')
  assert.match(mediaStamped,/^\d{2}:\d{2}:\d{2}$/,'Invalid mediaStamp value: '+mediaStamped)

  // Close modal, switch to dark theme & check WCAG
  await page.click('[data-a="close"]')
  await page.click('[data-a="theme"]')
  await checkAxe('rust-write-dark-1366')
 }finally{await browser.close()}

 const report={
  ok:true,
  rustSelfTest:selfRes,
  pdfjsRender:pdfRendered,
  pdfjsIndex:indexResult,
  mediaStamped,
  a11yChecks:a11yResults
 }
 json(path.resolve('build/v170-rust/rust-tauri-qa.json'),report)
 console.log('Rust + Tauri v2 QA passed:',a11yResults.length,'WCAG checks, PDF.js',pdfRendered.width+'x'+pdfRendered.height,pdfRendered.total,'indexed:',indexResult.indexed,'mediaStamp:',mediaStamped)
}
main().catch(e=>{console.error(e);process.exitCode=1})
