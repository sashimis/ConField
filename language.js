let locale='en'
const isChinese=()=>locale==='zh-Hans'
function tr(key){
 return isChinese()&&Object.hasOwn(chineseUI,key)?chineseUI[key]:key
}
function languageControl(){
 return '<label class="language" title="'+tr('Language')+'">'+ico('Languages',17)+
  '<select id="language" aria-label="'+tr('Language')+'"><option lang="en" value="en">English</option><option lang="zh-Hans" value="zh-Hans">简体中文</option></select></label>'
}
function renderShell(){
 document.documentElement.lang=locale
 $('.skip').textContent=tr('Skip to draft')
 $('.question label').textContent=tr('Research question')
 $('#title').placeholder=tr('Untitled draft')
 $('#question').placeholder=tr('What are you trying to explain?')
 for(const [id,label] of Object.entries({side:'Project navigation',home:'Projects',write:'Draft editor',scroll:'Draft page',title:'Draft title',question:'Research question'}))
  $('#'+id).setAttribute('aria-label',tr(label))
}
function renderFormat(){
 $('#format').innerHTML=editorBar()
 $('#style13').onchange=e=>format13(e.target.value)
 $('.format13').onmousedown=e=>{if(e.target.closest('button'))e.preventDefault()}
 if(document.body.classList.contains('zen')){
  const b=$('[data-a=focus]')
  b.title=tr('Exit focus mode');b.setAttribute('aria-label',b.title);b.innerHTML=ico('Minimize2')
 }
}
function renderFooter(){
 $('#write footer').innerHTML='<span id="count"></span><span id="refCount"></span><span class="grow"></span>'+btn('bibliography',bi('References','参考文献'),'BookOpen')+btn('audit',tr('Check citations'),'ScanSearch')+icon('theme','Moon',tr('Switch theme'))
}
async function switchLanguage(next){
 if(!['en','zh-Hans'].includes(next)||locale===next||modal.open)return
 const control=$('#language')
 control.disabled=true
 try{
  if(await call('language',{locale:next})!==next)throw Error()
 }catch{
  control.disabled=false;control.value=locale;fail(tr('Could not save the language preference. Try again.'));return
 }
 const scroller=project?$('#scroll'):$('#home')
 const top=scroller.scrollTop,side=$('#side nav').scrollTop
 const input=$('#first')?.value
 locale=next
 $('#selection').hidden=true
 $('#toast').textContent=''
 renderShell();renderFormat()
 editor.root.dataset.placeholder=tr('Start with a question, an observation or a claim…')
 editor.root.setAttribute('aria-label',tr('Draft body'))
 // Refresh the label inside each embed. Do not rebuild the Quill document or history.
 if(paper){
  const saved={...caret}
  $('#docHeading').textContent=paper.title||tr('Untitled draft')
  for(const chip of $$('.inline-ref')){
   const s=reference(chip.dataset.slot)
   chip.title=s.label;chip.setAttribute('aria-label',tr('Open source: ')+s.label)
   Quill.find(chip).contentNode.textContent=s.short
  }
  editor.update('silent');caret=saved
  renderFooter();counters();toolbarState();fit()
 }else{
  renderHome(viewingArchive)
  if($('#first'))$('#first').value=input??''
 }
 nav();topBar()
 if(!$('#reader').hidden){if(reading)renderReading();else await openPicker(false)}
 document.title='ConField 1.6.4 · '+(teachingOn?teachLabel():project?workspaceName(project):bi('Home','工作台'))
 if(!$('#reader').hidden)return
 if(paper&&caret.length)returnToText()
 else $('#language').focus({preventScroll:true})
 $('#side nav').scrollTop=side
 scroller.scrollTop=top
}
