const {html,at,open,json,pathToFileURL}=require('./lib.cjs')
const assert=require('node:assert/strict')
async function test(){
 const browser=await open(),results=[],errors=[]
 try{
  for(const lang of ['zh-Hans','en']){
   const p=await browser.newPage({offline:true,reducedMotion:'reduce',viewport:{width:1280,height:800}})
   p.on('pageerror',e=>errors.push(e.message))
   p.setDefaultTimeout(3500)
   await p.addInitScript(lang=>{
    window.raw=''
    window.webkit={messageHandlers:{desk:{postMessage:async({op,raw,locale,name})=>{
     if(op==='language')return locale||lang
     if(op==='load')return window.raw
     if(op==='save'||op==='protectedSave'){window.raw=raw;return 'Test backup'}
     if(op==='legacyWorkspaces')return [{id:'Beta-15'},{id:'Preview-16'}]
     if(op==='importLegacy'){
      if(name==='Preview-16')return {raw:'{"projects":"bad"}'}
      const id=crypto.randomUUID()
      return {token:'sample',kind:'sqlite',raw:JSON.stringify({schema:'confield16',projects:[],courses:[],entries:[{kind:'note',id,title:'Sample note',files:[]}]})}
     }
     if(op==='commitLegacy'){window.raw=raw;return {copied:0,backup:'Test backup'}}
     return true
    }}}}
   },lang)
   await p.goto(pathToFileURL(html).href);await p.evaluate(()=>startup)
   await p.addScriptTag({path:require.resolve('axe-core/axe.min.js')})
   const tap=action=>p.locator('[data-a="'+action+'"]:visible').first().click()
   const check=async label=>{
    const report=await p.evaluate(async label=>{
     const bad=[...document.querySelectorAll('body,#modal,#modal section,#modal button,#modal footer,.counts162,.usage162,.notice162,.firstReading')].filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className||n.id)
     const issues=(await axe.run()).violations.map(v=>[v.id,v.nodes.map(n=>n.target).slice(0,2)])
     return {label,lang:document.documentElement.lang,width:innerWidth,axeChecked:true,bad,issues}
    },label)
    if(report.bad.length||report.issues.length)console.log(report)
    results.push(report)
   }
   await check('home')
   await tap('openLegacyImport');await check('select')
   await tap('runLegacyImport:Preview-16');await check('invalid')
   assert(await p.locator('#warning').isVisible())
   await tap('runLegacyImport:Beta-15')
   await p.waitForSelector('#modal.review162')
   await check('review')
   for(const width of [720,360,320]){
    await p.setViewportSize({width,height:width===360?255:570});await check('narrow')
    await p.locator('[data-a=commitLegacy]').scrollIntoViewIfNeeded()
    assert(await p.locator('[data-a=commitLegacy]').isVisible())
   }
   await p.keyboard.press('Escape')
   assert.equal(await p.evaluate(()=>state.entries.length),0)
   await p.setViewportSize({width:1280,height:790})
   await tap('openLegacyImport');await tap('runLegacyImport:Beta-15');await tap('commitLegacy');await check('complete')
   assert.equal(await p.evaluate(()=>state.entries.length),1);await tap('close')
   await tap('teaching');await tap('demoCourse')
   await p.fill('#plan-topic','Lesson 2026-11-09')
   await tap('publish16:plan')
   assert(!((await p.inputValue('#publishTitle')).includes('2026-11-09')))
   await p.fill('#publishTitle','ID 2026010988');await tap('saveResource16')
   await check('unsafe-title')
   assert.equal(await p.evaluate(()=>document.activeElement.id),'publishTitle')
   await p.keyboard.press('Escape')
   await tap('courseInfo');await tap('askDeleteCourse');await check('course-delete')
   assert.equal(await p.isChecked('#cleanDemoEntries'),false)
   await p.keyboard.press('Escape')
   await tap('projects')
   await p.evaluate(async()=>{
    const e=prepare(newEntry('reference','PDF check',{type:'book'}))
    const file=uid().toUpperCase()+'.pdf'
    e.files=[{id:file,name:'Test document.pdf',digest:'test'}]
    await saveEntries([e])
    state.pageDrafts={['personal:'+e.id+':'+file+':2']:{text:'Keep this note',printed:'30'}}
    await catalog('reference')
    actions.askRemoveAttach15(e.id,file)
   })
   await check('remove-pdf')
   await p.setViewportSize({width:320,height:480})
   await check('remove-pdf-narrow')
   await p.locator('[data-a^="confirmRemoveAttach15:"]').click()
   await p.waitForSelector('#modal.kb')
   if(await p.locator('[data-a=returnList]').isVisible())await tap('returnList')
   await p.locator('#modal .pageRecovery button').click()
   await check('recover-text')
   assert.match(await p.locator('#modal').innerText(),/Keep this note/)
   await p.close()
  }
  console.log('Safety UI',results.length,errors)
  assert(!errors.length&&!results.some(x=>x.bad.length||x.issues.length))
 }finally{json(at('workspace-ui.json'),{results,errors});await browser.close()}
}
test().catch(e=>{console.error(e.stack?.slice(0,500));process.exitCode=1})
