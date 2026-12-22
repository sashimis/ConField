const {html,at,open,pathToFileURL,json}=require('./lib.cjs')
const assert=require('node:assert/strict')
async function run(){
 const browser=await open(),errors=[],cases=[]
 const p=await browser.newPage({offline:true,viewport:{width:1366,height:800},reducedMotion:'reduce'})
 p.setDefaultTimeout(3600)
 p.on('pageerror',e=>errors.push(e.message))
 try{
  await p.addInitScript(()=>{
   window.stub={language:'zh-Hans',raw:''}
   window.webkit={messageHandlers:{desk:{postMessage:async({op,locale,raw})=>{
    if(op==='language')return stub.language=locale||stub.language
    if(op==='load')return stub.raw
    if(op==='save'){if(stub.block)throw Error('Test save failure');stub.raw=raw}
    if(op==='findEntries')return []
    return true
   }}}}
  })
  await p.goto(pathToFileURL(html).href)
  await p.evaluate(()=>startup)
  await p.addScriptTag({path:require.resolve('axe-core/axe.min.js')})
  const click=a=>p.locator('[data-a="'+a+'"]:visible').first().click()
  const key=k=>p.keyboard.press(k)
  const size=async(w,h)=>{await p.setViewportSize({width:w,height:h});await p.waitForTimeout(60)}
  const stats=async(name,axe=true)=>{
   const report=await p.evaluate(async({name,axe})=>{
    const problems=(axe?await window.axe.run():{violations:[]}).violations.map(v=>[v.id,v.nodes.slice(0,3).map(n=>n.target.join())])
    const clip=[...document.querySelectorAll('body,#main,#workspace,#top,#home,.course16,.className16,.tabs16,.summary16,#plan16,#sessionList,dialog,fieldset,.outline16,.termActions16,.courseHead16,.linked16,.component16,#choices16,.session16,footer,button')].filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+3).map(n=>n.id||n.className||n.dataset.a).slice(0,6)
    return {name,axeChecked:axe,lang:document.documentElement.lang,width:innerWidth,height:innerHeight,problems,clip}
   },{name,axe})
   cases.push(report)
   if(report.clip.length||report.problems.length)console.log(JSON.stringify(report))
   if([1366,720,360,320].includes(report.width))await p.screenshot({path:at('ui-'+name+'-'+report.width+'.png')})
  }
  const lang=async value=>{await p.selectOption('#language',value);await p.waitForFunction(v=>document.documentElement.lang===v,value)}
  await stats('home')
  await click('teaching');await stats('empty')
  await click('createCourse');await stats('new')
  await click('commitCourse:new')
  assert.equal(await p.evaluate(()=>document.activeElement.id),'courseName')
  await p.fill('#courseName','专题课程 A')
  await p.fill('#termWeeks','33')
  await click('commitCourse:new')
  assert.equal(await p.evaluate(()=>document.activeElement.id),'termWeeks')
  await stats('new-error')
  await key('Escape');await click('demoCourse')
  await stats('calendar')
  await p.fill('#plan-aim','阅读第 1-2 章，每组 3-4 人讨论（2026-11-09 截止）')
  await key('Meta+s')
  await p.waitForFunction(()=>!dirty)
  assert.equal(await p.evaluate(()=>JSON.parse(stub.raw).courses[0].terms[0].lessons[2].aim),'阅读第 1-2 章，每组 3-4 人讨论（2026-11-09 截止）')
  await click('tab16:outline');await stats('syllabus')
  await p.fill('#out-content','第 1-2 章导论；1980-1990 年代都市田野经典文献（p. 12-15）。')
  await click('weights16')
  await p.locator('.component16 input[type=number]').first().fill('50')
  await click('commitWeights')
  assert.match(await p.locator('#warning').innerText(),/100/)
  await stats('weights-error')
  await key('Escape')
  await click('tab16:resources');await stats('links')
  await click('pick16::book');await stats('pick')
  await p.fill('#find16','不存在的教材')
  assert(await p.locator('[data-a=addLinks16]').isDisabled())
  await p.fill('#find16','')
  await key('Escape')
  await click('copyTerm')
  await p.fill('#termName','2027 春')
  assert.equal(await p.locator('#fieldIssue').count(),0)
  assert.equal(await p.inputValue('#termGroup'),'')
  assert.equal(await p.inputValue('#termStart'),'')
  assert.equal(await p.locator('[data-keep-reuse]').count(),1)
  await stats('reuse')
  await p.locator('[data-keep-reuse]').first().check()
  await click('commitCourse:reuse')
  await p.waitForSelector('#whichTerm')
  assert.equal(await p.evaluate(()=>{
   const term=currentClass().t
   return term.lessons.every(l=>!l.date&&l.status==='planned'&&!l.reflection)&&
    term.outline.content.includes('第 1-2 章')&&term.outline.content.includes('1980-1990')&&
    term.lessons[2].aim.includes('2026-11-09')
  }),true)
  await click('termInfo');await click('editTerm')
  await p.fill('#termStart','2027-02-23')
  await click('commitCourse:term')
  await p.selectOption('#whichTerm',{index:1})
  await p.locator('.session16').nth(2).click()
  await click('addSession')
  await p.fill('#meetingDay','2026-09-22')
  await click('saveMeeting:add')
  assert.equal(await p.evaluate(()=>document.activeElement.id),'meetingPeriod')
  await key('Escape')
  await click('theme');await stats('dark')
  await lang('en');await stats('english')
  for(const [w,h] of [[1440,880],[1150,770],[1001,650],[940,710],[720,510],[640,500],[390,740],[360,255],[320,568]]){
   await size(w,h)
   await stats('dates',true)
   if(w<=940){
    await p.locator('.session16').nth(2).click()
    await stats('detail',true)
    if(h<=550)assert(await p.evaluate(()=>$('.className16 h1').getBoundingClientRect().top>=$('#top').getBoundingClientRect().bottom-1))
    await key('Escape')
   }
   await click('tab16:outline')
   await stats('outline',false)
   await click('tab16:resources');await stats('resources',false)
   await click('copyTerm');await stats('reuse-en',false);await key('Escape')
   await click('tab16:calendar')
  }
  await size(1366,800)
  await lang('zh-Hans');await click('theme')
  await click('tab16:resources')
  await p.locator('.linked16 [data-a^="related15:"]').first().click()
  await p.waitForSelector('[data-a^="classUsage:"]')
  await p.locator('#detail15 [data-a^="classUsage:"]').first().click()
  assert.equal(await p.evaluate(()=>teachingOn&&!modal.open),true)
  await click('tab16:calendar')
  await p.evaluate(()=>stub.block=true)
  await p.fill('#plan-steps','教学保存失败后重试')
  await p.waitForFunction(()=>saveFailed)
  await stats('save-failure')
  await p.evaluate(()=>stub.block=false)
  await click('retry')
  await p.waitForFunction(()=>!saveFailed&&!dirty)
  assert(await p.evaluate(()=>stub.raw.includes('教学保存失败后重试')))
  await click('projects')
  await stats('home-populated')
  await click('teaching')
  await click('createCourse')
  await p.fill('#courseName','新闻传播史与区域社会的跨学科实践专题研讨课：教学与调研实习工作坊')
  await p.fill('#termName','2027年春季学期实践班')
  await p.fill('#termGroup','跨学科讨论班及周末研讨组')
  await click('commitCourse:new')
  await stats('long')
  await size(320,540)
  await stats('long-small')
  console.log('Teaching UI',cases.length,'states, errors',errors)
  assert(!errors.length&&!cases.some(a=>a.clip.length||a.problems.length))
 }finally{json(at('teaching-ui.json'),{cases,errors});await browser.close()}
}
run().catch(e=>{console.error(e.stack?.slice(0,720));process.exitCode=1})
