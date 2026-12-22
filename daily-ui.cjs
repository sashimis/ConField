const {fs,html,at,open,json,pathToFileURL}=require('./lib.cjs')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await open(),rows=[],errors=[]
 try{
  for(const lang of ['zh-Hans','en']){
   const p=await b.newPage({offline:true,viewport:{width:1230,height:790},reducedMotion:'reduce'})
   p.setDefaultTimeout(5000)
   p.on('pageerror',e=>errors.push(e.message))
   await p.addInitScript(lang=>{
    let raw=''
    window.webkit={messageHandlers:{desk:{postMessage:async q=>{
     if(q.op==='language')return q.locale||lang
     if(q.op==='load')return raw
     if(q.op==='save'||q.op==='protectedSave')raw=q.raw
     if(q.op==='recycleList')return [{reason:'draft',time:'1797000000000',name:'Long test title '+('Field_notes_2026'.repeat(8)),key:'a'}]
     if(q.op==='workspaces')return {current:'Workspace-Safe',names:['Workspace-Safe','Recovered-20DA3FFE-B5C9-4D26-A7C4-B60AE7396C12']}
     if(q.op==='legacyWorkspaces')return [{id:'Workspace'}]
     if(q.op==='importLegacy')return {token:'fake',raw:JSON.stringify({schema:'confield16',courses:[],entries:[],projects:[],profile:{'teacher.name':{value:'Sample Teacher'}}})}
     if(q.op==='previewBackup')return {raw:JSON.stringify({entries:[],courses:[],projects:[]}),name:'ConField-20261222-103014-ABCDEFG'}
     if(q.op==='backupCopy')return {files:5,path:'Research/Backups/ConField-20261222-103014-ABCDEF'}
     return true
    }}}}
   },lang)
   await p.goto(pathToFileURL(html).href);await p.evaluate(()=>startup)
   await p.addScriptTag({path:require.resolve('axe-core/axe.min.js')})
   const tap=async key=>p.locator((await p.locator('dialog[open]').count()?'#modal ':'')+'[data-a="'+key+'"]:visible').first().click()
   const check=async label=>{
    const r=await p.evaluate(async()=>{
     const clip=[...document.querySelectorAll('body,#modal,#modal section,#modal button,#modal label,#modal footer,.path163,.check16,.pending163,.warn164')].filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+3).map(n=>n.dataset.a||n.className||n.id||n.tagName)
     return {width:innerWidth,clip,axeChecked:true,issues:(await axe.run()).violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>n.target)])}
    })
    rows.push({lang,label,...r})
    if(r.clip.length||r.issues.length)console.log(JSON.stringify(rows.at(-1)).slice(0,500))
   }
   const sizes=async label=>{
    for(const width of [1280,720,390,320]){
     await p.setViewportSize({width,height:width<700?520:770})
     await check(label)
    }
    await p.setViewportSize({width:1280,height:770})
   }
   await tap('vault');await sizes('vault')
   await tap('trash');await sizes('trash')
   await tap('vault');await tap('previewBackup');await sizes('review backup')
   await tap('vault');await tap('otherSpaces');await sizes('switch workspace')
   await tap('vault');await tap('backupCopy');await sizes('backup complete')
   await tap('vault');await tap('openLegacyImport');await tap('runLegacyImport:Workspace');await sizes('profile')
   assert(!await p.locator('[data-field164]').isChecked())
   await p.keyboard.press('Escape');await tap('teaching');await tap('demoCourse')
   await tap('editSession');await p.fill('#meetingTopic','Saved through keyboard');await p.waitForFunction(()=>!dirty)
   await sizes('form saved')
   await p.keyboard.press('Control+s')
   await p.waitForFunction(()=>!modal.open&&!dirty&&currentClass().l.topic==='Saved through keyboard')
   await tap('copyTerm');await p.fill('#termName','Next');await sizes('hours')
   await p.keyboard.press('Escape')
   await tap('vault');await sizes('unfinished')
   await p.close()
  }
 }finally{json(at('daily-ui.json'),{rows,errors});await b.close()}
 console.log(rows.length,errors)
 assert(rows.length===72&&!errors.length&&rows.every(x=>!x.clip.length&&!x.issues.length))
})().catch(e=>{console.error(e);process.exitCode=1})
