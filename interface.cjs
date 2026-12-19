const {html,at,src,open,pathToFileURL,json}=require('./lib.cjs')
const assert=require('node:assert/strict')
async function test(){
 const b=await open(),results=[],errors=[]
 try{
  const page=await b.newPage({offline:true,reducedMotion:'reduce',viewport:{width:1300,height:810}})
  page.setDefaultTimeout(2600)
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
   window.bridgeTest={state:'',blocked:false}
   window.webkit={messageHandlers:{desk:{postMessage:async({op,raw,locale})=>{
    if(op==='language')return bridgeTest.language=locale||bridgeTest.language||'en'
    if(op==='load')return bridgeTest.state
    if(op==='save'){if(bridgeTest.blocked)throw Error('disk');bridgeTest.state=raw;return true}
    if(op==='import')return []
    return true
   }}}}
  })
  await page.goto(pathToFileURL(html).href)
  await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')})
  const tap=a=>page.locator('[data-a="'+a+'"]:visible').first().click()
  const key=k=>page.keyboard.press(k)
  async function check(view,axe=true){
   const stats=await page.evaluate(async({view,axe})=>{
    const bad=[...document.querySelectorAll('body,#workspace,#top,#main,#side,article,#format,.format13,.homeBody,dialog,footer,.viewer,.libraryBar')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className||e.tagName)
    const issues=axe?(await window.axe.run()).violations.map(v=>[v.id,v.nodes.slice(0,3).map(n=>n.target.join(' '))]):[]
    const focus=document.activeElement
    return {view,width:innerWidth,bad,issues,focus:focus.tagName,outline:getComputedStyle(focus).outline}
   },{view,axe})
   results.push(stats)
   if(stats.bad.length||stats.issues.length)console.log(view,stats.width,JSON.stringify([stats.bad,stats.issues]))
  }
  const resize=async(width,height=780)=>{await page.setViewportSize({width,height});await page.waitForTimeout(75)}
  await key('Tab');await check('home')
  async function language(value){
   await page.selectOption('#language',value)
   await page.waitForFunction(l=>document.documentElement.lang===l,value)
   assert.equal(await page.inputValue('#language'),value)
  }
  await page.fill('#first','Archive · 导出')
  await language('zh-Hans');await check('home-zh')
  assert.equal(await page.inputValue('#first'),'Archive · 导出')
  await language('en');await page.fill('#first','')
  await tap('create');await check('error');await tap('dismiss')
  await tap('demo');await check('write')
  await page.evaluate(()=>place(22,12))
  const original=await page.evaluate(()=>JSON.stringify(paper.ops))
  await language('zh-Hans')
  assert.equal(await page.evaluate(()=>JSON.stringify(paper.ops)),original)
  assert.equal(await page.evaluate(()=>caret.index+':'+caret.length),'22:12')
  assert.match(await page.locator('.inline-ref').first().innerText(),/第 3 行/)
  await check('draft-zh')
  await tap('tools');await page.fill('#search','counterexample');await key('Enter')
  await page.waitForSelector('#parts')
  assert.match(await page.locator('#heading').innerText(),/反证/)
  assert.equal(await page.isChecked('#scope'),true)
  await check('tools-zh');await tap('close')
  await tap('library');await page.locator('.material').nth(1).click()
  await check('table-zh');await tap('close')
  for(const w of [960,720,390,320]){await resize(w);await check('narrow-zh',false)}
  await resize(1300)
  await language('en')
  await tap('tools');await page.fill('#search','找反证');await key('Enter')
  await page.waitForSelector('#parts')
  assert.equal(await page.locator('#heading').innerText(),'Find Counterexamples')
  await tap('close')
  await page.locator('.inline-ref').first().focus();await key('Enter')
  await page.waitForSelector('#view')
  await check('note')
  await key('Escape')
  await tap('theme');await check('dark')
  await tap('library');await check('library')
  await page.fill('#find','no matches');await check('empty')
  await page.fill('#find','M002')
  await page.locator('.material').click()
  await check('sheet')
  await tap('close');await tap('theme')
  for(const width of [1440,1280,1024,961,800,720,640,480,390,320]){
   await resize(width)
   await check('resize',false)
   if(width===320||width===720){
    await tap('menu');await check('menu')
    await page.locator('#modal [data-a="library"]').click();await check('library')
    await page.locator('.material').nth(1).click();await check('table')
    await tap('close');await tap('tools')
    await page.fill('#search','find counterexamples');await key('Enter');await page.waitForSelector('#parts')
    await check('counter');await key('Escape')
    await page.screenshot({path:at('browser'+width+'.png')})
   }
  }
  await resize(1360)
  await page.evaluate(()=>{document.documentElement.style.zoom='2'})
  await check('zoom')
  await page.evaluate(()=>{document.documentElement.style.zoom='1'})
  await tap('projects');await tap('newProject')
  await page.fill('#projectName','Project A');await key('Enter')
  await page.locator('.ql-editor').click()
  const cdp=await page.context().newCDPSession(page)
  await cdp.send('Input.imeSetComposition',{text:'jilu',selectionStart:4,selectionEnd:4})
  await cdp.send('Input.insertText',{text:'Observation'})
  await page.waitForTimeout(180)
  assert.equal(await page.evaluate(()=>plain(paper.ops)),'Observation')
  await page.evaluate(()=>bridgeTest.blocked=true)
  await page.fill('#title','Oral history')
  await page.waitForTimeout(750)
  assert.equal(await page.evaluate(()=>dirty&&saveFailed),true)
  await check('fail-to-save')
  await page.evaluate(()=>bridgeTest.blocked=false);await tap('retry')
  await page.waitForFunction(()=>!dirty)
  assert.equal(await page.evaluate(()=>JSON.parse(bridgeTest.state).projects[0].docs[0].title),'Oral history')
  await tap('projects');await check('projects')
  await page.locator('[data-a^="archive:"]').first().click()
  await tap('archived')
  assert.equal(await page.locator('.projectRow').count(),1)
  await page.locator('[data-a^="archive:"]').first().click()
  await tap('projects')
  assert.equal(await page.locator('.projectRow').count(),2)
  console.log('Completed checks',results.length,'errors',errors)
  json(at('interface.json'),{results,errors})
  assert(!results.some(x=>x.bad.length||x.issues.length)&&!errors.length)
 }finally{await b.close()}
}
test().catch(e=>{console.error(e.message.slice(0,520),e.stack?.split('\n').at(-1));process.exitCode=1})
