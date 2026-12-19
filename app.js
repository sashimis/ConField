'use strict'
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)]
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const ico=(name,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||icons.File)+'</svg>'
const icon=(a,i,label)=>'<button type="button" data-a="'+a+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" class="icon">'+ico(i)+'</button>'
const btn=(a,l,i,c='')=>'<button type="button" class="'+c+'" data-a="'+a+'">'+(i?ico(i,17):'')+'<span>'+esc(l)+'</span></button>'
const field=(id,label,value='',n=100)=>'<label>'+label+'<input id="'+id+'" maxlength="'+n+'" value="'+esc(value)+'"></label>'
const uid=()=>crypto.randomUUID(),limit=150000,modal=$('#modal'),when=t=>new Date(t).toLocaleString(locale,{dateStyle:'medium',timeStyle:'short'})
const call=(op,data={})=>window.webkit.messageHandlers.desk.postMessage({op,...data})
let state,project,paper,timer,maxTimer,toastTimer,dirty=false,rev=0,saving,locked=false,closeHook,importing=false
let actions={},sourceSession,saveFailed=false
function say(s){clearTimeout(toastTimer);$('#toast').textContent=s;toastTimer=setTimeout(()=>$('#toast').textContent='',3200)}
function fail(message){
 const el=modal.open?$('#warning'):$('#error')
 el.hidden=false
 el.innerHTML='<span>'+esc(message)+'</span>'+(saveFailed?btn('retry',tr('Retry save'),'Save'):'')+icon('dismiss','X',tr('Dismiss'))
}
function closeDlg(){
 if(!modal.open)return
 modal.close();modal.innerHTML=''
 const f=closeHook;closeHook=null;f?.()
}
function show(title,body,cl='',hook){
 closeDlg();$('#selection').hidden=true
 modal.className=cl
 modal.innerHTML='<header><h2 id="heading">'+esc(title)+'</h2>'+icon('close','X',tr('Close'))+'</header><div id="warning" role="alert" hidden></div>'+body
 closeHook=hook
 modal.showModal();modal.scrollTop=0
}
modal.addEventListener('cancel',e=>{e.preventDefault();if(!importing&&!locked)closeDlg()})
async function act(key){
 try{
  const [a,...params]=key.split(':')
  if(locked&&!['dismiss','root','close','recover'].includes(a))return
  await actions[a]?.(...params)
 }catch(e){fail(e.message||String(e))}
}
function menuAction(key){if(!modal.open&&(paper||key==='newProject'))act(key)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b&&!b.disabled)act(b.dataset.a)})
document.addEventListener('keydown',e=>{
 if(e.isComposing||e.keyCode===229)return
 if(e.key==='Enter'&&e.target.matches('input:not([type=checkbox]):not([type=search])')){
  const b=modal.open?$('#modal [data-submit]'):$('#home [data-submit]')
  if(b){e.preventDefault();b.click()}
 }
 if(modal.open)return
 if(e.key==='Escape'&&document.body.classList.contains('zen'))act('focus')
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();menuAction('version')}
})
function quantity(n,noun){return n.toLocaleString(locale)+' '+(isChinese()?tr(noun):noun+(n===1?'':'s'))}
function counters(){
 if(!paper)return
 const refs=refList()
 $('#count').textContent=quantity(plain(paper.ops).replace(/[\s\uFFFC]/g,'').length,'character')
 $('#refCount').textContent=quantity(refs.length,'citation')
 $('#refs').innerHTML=refs.length?'<h2>'+tr('Cited sources')+'</h2>'+refs.map(({label,valid},i)=>btn('ref:'+i,label,valid?'Quote':'CircleAlert')).join(''):''
}
function status(){
 const box=$('#status')
 if(box)box.innerHTML=ico(saveFailed?'CircleAlert':dirty?'Clock3':'CheckCheck',16)+'<span>'+(saveFailed?tr('Save failed'):dirty?tr('Saving…'):tr('Autosaved'))+'</span>'
}
function capture(){if(paper&&editor)paper.cursor=caret.index}
function changed(content=true){
 if(!state||locked)return
 if(content&&paper){
  project.updated=paper.updated=Date.now()
  if(paper.versions.length===0||Date.now()-paper.versions[0].time>=300000)checkpoint('Automatic')
 }
 if(!dirty)call('dirty').catch(()=>{})
 dirty=true;rev++;status();counters()
 clearTimeout(timer);timer=setTimeout(flush,500)
 if(!maxTimer)maxTimer=setTimeout(flush,3000)
}
async function flush(){
 if(saving){await saving;if(!dirty||saveFailed)return !dirty}
 if(!dirty)return true
 if(locked)return false
 clearTimeout(timer);clearTimeout(maxTimer);maxTimer=null
 const mark=rev;capture()
 saving=(async()=>{
  try{
   await call('save',{raw:JSON.stringify(state)})
   if(mark===rev)dirty=false
   if(saveFailed){$('#error').hidden=true;if($('#warning'))$('#warning').hidden=true}
   saveFailed=false
  }catch(e){saveFailed=true;fail(tr('Changes not saved. Check permissions and disk space, then retry or export this draft.'))}
  finally{status()}
 })()
 await saving;saving=null
 if(dirty&&!saveFailed)return flush()
 return !dirty
}
async function leave(){
 if(importing||locked)return false
 if(paper&&paper.cursor!==caret.index)changed(false)
 return await flush()
}
function versionLabel(label){
 return ({'\u624b\u52a8\u4fdd\u5b58':'Manual','\u5b9a\u65f6\u4fdd\u5b58':'Automatic'})[label]||label
}
function checkpoint(label){
 const {title,question,ops,refs}=paper
 const item={title,question,ops,refs:{...refs},label,time:Date.now()}
 paper.versions.unshift(item)
 paper.versions=paper.versions.slice(0,12)
}
function fresh(title='',text=''){
 return {id:uid(),title,question:'',ops:[{insert:text+'\n'}],refs:{},cursor:0,versions:[],updated:Date.now()}
}
const brand=()=>'<div class="brand">'+ico('BookOpenText',27)+'<span>'+(isChinese()?'闻见 ConField':'ConField')+'</span><small>V1.4</small></div>'
function nav(){
 const body=project?btn('projects',tr('All projects'),'ArrowLeft')+'<div class="current row">'+ico('FolderOpen')+'<b>'+esc(project.name)+'</b></div>'+
 '<div class="railHead">'+tr('Sources')+icon('import','Plus',tr('Import sources'))+'</div>'+
 btn('library',tr('All sources')+' · '+project.items.length,'LibraryBig')+btn('note',project.pendingNote?tr('Resume note'):tr('New field note'),'NotebookPen')+
 '<div class="railHead">'+tr('Drafts')+icon('newDoc','Plus',tr('New draft'))+'</div>'+
 project.docs.map(d=>btn('doc:'+d.id,d.title||tr('Untitled draft'),'FileText',paper===d?'selected':'')).join('')+
 '<div class="railHead">'+tr('Outline')+'</div><div class="outline13"></div>':
 btn('projects',tr('My projects'),'Folders','selected')+btn('newProject',tr('New project'),'FolderPlus')+btn('archived',tr('Archived'),'Archive')
 $('#side').innerHTML=brand()+'<nav>'+body+'</nav><div class="sideEnd">'+btn('root',tr('Workspace folder'),'HardDrive')+'</div>'
 if(project)paintMeta()
}
function topBar(){
 $('#top').innerHTML=icon('menu','PanelLeft',tr('Toggle sidebar'))+languageControl()+(project?'<div id="status" role="status"></div><span class="grow"></span>'+btn('library',tr('Sources'),'LibraryBig','mobile')+btn('import',tr('Import sources'),'Import','desk')+btn('tools',tr('Research tools'),'Shapes')+icon('history','History',tr('Version history'))+icon('version','Save',tr('Save version'))+btn('export',tr('Export'),'Download','primary'):
 '<b>'+tr('My projects')+'</b><span class="grow"></span>'+btn('root',tr('Workspace folder'),'HardDrive','mobile')+icon('theme','Moon',tr('Switch theme')))
 $('#language').value=locale
 $('#language').onchange=e=>switchLanguage(e.target.value)
 status()
}
function enter(p,d){
 capture();closeDlg();document.body.classList.remove('zen','collapsed')
 project=p;paper=d||p?.docs.find(x=>x.id===p.active)||p?.docs[0]
 state.active=p?.id||''
 $('#selection').hidden=true;$('#home').hidden=!!p;$('#write').hidden=!p
 if(p){
  p.active=paper.id
  $('#docHeading').textContent=paper.title||tr('Untitled draft')
  $('#title').value=paper.title;$('#question').value=paper.question
  setBody();$('#scroll').scrollTop=0
  renderFooter()
  counters();fit()
 }else renderHome()
 nav();topBar()
 document.title='ConField · '+(p?.name||tr('My projects'))
 $('#main').focus({preventScroll:true})
 if(paper&&paper.cursor)place(paper.cursor)
}
let viewingArchive=false
function renderHome(archived=false){
 viewingArchive=archived
 const list=state.projects.filter(p=>!!p.archived===archived).sort((a,b)=>b.updated-a.updated)
 $('#home').innerHTML='<div class="homeBody"><div class="row"><h1>'+(archived?tr('Archived projects'):tr('Research projects'))+'</h1><span class="grow"></span>'+(archived?btn('projects',tr('Back to projects'),'ArrowLeft'):list.length?btn('newProject',tr('New project'),'Plus','primary'):'')+'</div>'+
 (!list.length&&!archived?'<section class="start"><div class="mark">'+ico('FolderPen',32)+'</div><h2>'+tr('Create your first project')+'</h2>'+field('first',tr('Project name'))+'<div class="row">'+btn('create',tr('Create project'),'ArrowRight','primary').replace('<button','<button data-submit')+btn('demo',tr('Open sample project'),'BookOpen')+'</div></section>':
 list.map(p=>'<div class="projectRow"><button data-a="open:'+p.id+'">'+ico('Folder',22)+'<span><b>'+esc(p.name)+'</b><small>'+quantity(p.docs.length,'draft')+' · '+quantity(p.items.length,'source')+' · '+when(p.updated)+'</small></span></button>'+icon('rename:'+p.id,'Pencil',tr('Rename project'))+icon('archive:'+p.id,archived?'ArchiveRestore':'Archive',archived?tr('Restore project'):tr('Archive project'))+'</div>').join('')||'<p>'+tr('No archived projects')+'</p>')+'</div>'
 if($('#first'))$('#first').placeholder=tr('Community reading room study')
}
function newProject(existing){
 show(existing?tr('Rename project'):tr('New project'),'<section>'+field('projectName',tr('Project name'),existing?.name||'')+'</section><footer>'+btn(existing?'create:'+existing.id:'create',existing?tr('Save name'):tr('Create project'),'Check','primary').replace('<button','<button data-submit')+'</footer>')
 $('#projectName').focus()
}
function createProject(name,example=false){
 if(!name.trim())throw Error(tr('Enter a project name.'))
 if(state.projects.some(p=>p.name===name.trim()))throw Error(tr('A project with this name already exists. Choose another name.'))
 const p={id:uid(),name:name.trim(),items:[],docs:[fresh()],updated:Date.now(),favorites:[],templates:[]}
 if(example)demo(p)
 state.projects.unshift(p);enter(p);changed(false);$('#title').focus()
}
function fit(){
 for(const t of [$('#title'),$('#question')]){
  if(!t.clientWidth)continue
  const y=$('#scroll').scrollTop
  t.style.height='1px';t.style.height=(t.scrollHeight+3)+'px'
  $('#scroll').scrollTop=y
 }
}
function selectionTools(){
 $('#selection').hidden=true
 if(!caret.length||modal.open||!paper||innerWidth<640)return
 const rect=getSelection()?.rangeCount?getSelection().getRangeAt(0).getBoundingClientRect():null
 if(!rect||rect.top<$('#format').getBoundingClientRect().bottom+50)return
 const node=$('#selection')
 node.innerHTML=btn('citation',tr('Cite'),'Quote')+btn('task:counter',tr('Counterexamples'),'GitBranch')+btn('note:selection',tr('Take notes'),'NotebookPen')
 node.hidden=false;node.style.left=Math.max(5,Math.min(innerWidth-node.offsetWidth-8,rect.left))+'px';node.style.top=(rect.top-node.offsetHeight-5)+'px'
}
const formats={'Blank draft':[],'Literature review':['Research question','Key arguments','Disagreements and evidence','Open questions'],'Interview study':['Participants','Interview plan','Questions and follow-ups','Analytic memo'],'Survey study':['Research question','Constructs and measures','Questionnaire design','Pilot study'],'Grant proposal':['Rationale','Scope','Methods','Expected contribution'],'Reviewer response':['Reviewer comments','Supporting evidence','Response and revisions'],'Source criticism':['Question under review','Editions and provenance','Corroboration and uncertainty'],'Class discussion':['Topic','Readings','Discussion questions']}
function addDoc(d){project.docs.unshift(d);enter(project,d);changed(false);$('#title').select()}
Object.assign(actions,{
 close:closeDlg,dismiss:()=>{(modal.open?$('#warning'):$('#error')).hidden=true},
 retry:flush,root:()=>call('root'),theme:()=>{document.documentElement.dataset.theme=state.theme=state.theme==='dark'?'light':'dark';changed(false)},
 menu(){
  if(document.body.classList.contains('zen'))return actions.focus()
  if(innerWidth>1000){document.body.classList.toggle('collapsed');fit();return}
  show(tr('Project navigation'),'<section class="mobileNav">'+$('#side nav').innerHTML+'</section>')
  $('#modal section').addEventListener('click',e=>{if(e.target.closest('button'))closeDlg()})
 },
 projects(){enter(null);changed(false)},
 archived(){actions.projects();renderHome(true)},
 open(id){const p=state.projects.find(x=>x.id===id);if(p.archived)return actions.archive(id);enter(p);changed(false)},
 archive(id){
  const p=state.projects.find(x=>x.id===id)
  p.archived=!p.archived;renderHome(!p.archived);changed(false);say(p.archived?tr('Project archived. Restore it from Archived.'):tr('Project restored'))
 },
 newProject:()=>newProject(),rename:id=>newProject(state.projects.find(x=>x.id===id)),
 create(id){
  const input=modal.open?$('#projectName'):$('#first')
  const name=input.value.trim()
  if(!name||state.projects.some(p=>p.id!==id&&p.name===name)){
   input.focus();input.setAttribute('aria-invalid','true');throw Error(name?tr('A project with this name already exists. Choose another name.'):tr('Enter a project name.'))
  }
  if(id){state.projects.find(x=>x.id===id).name=name;closeDlg();renderHome();changed(false)}
  else createProject(name)
 },
 demo(){createProject(tr('Community reading room · Sample'),true)},
 doc(id){enter(project,project.docs.find(d=>d.id===id));changed(false)},
 newDoc(){show(tr('New draft'),'<section class="grid">'+Object.keys(formats).map((n,i)=>btn('from:'+i,tr(n),i?'BookOpen':'FilePlus2')).join('')+'</section>')},
 from(i){
  const [name,heads]=Object.entries(formats)[+i],d=fresh(heads.length?tr(name):'')
  if(heads.length){const delta=new Delta();for(const h of heads)delta.insert(tr(h)).insert('\n',{header:1}).insert('\n');d.ops=delta.ops;d.cursor=tr(heads[0]).length+1}
  addDoc(d)
 },
 version(){checkpoint('Manual');changed(false);return flush().then(ok=>{if(ok){if(modal.open)actions.history();say(tr('Version saved'))}})},
 history(){show(tr('Version history'),'<section><p>'+tr('The last 12 versions are kept. Restoring a version creates a separate draft.')+'</p>'+btn('version',tr('Save current version'),'Save')+paper.versions.map((v,i)=>btn('restore:'+i,tr(versionLabel(v.label))+' · '+when(v.time)+' · '+quantity(plain(v.ops).length,'character'),'History','wide')).join('')+'</section>')},
 restore(i){const v=paper.versions[i];addDoc({...fresh(),...v,id:uid(),title:(v.title||tr('Untitled'))+tr(' (restored)'),updated:Date.now()})},
 focus(){
  const z=document.body.classList.toggle('zen'),b=$('[data-a=focus]')
  b.title=z?tr('Exit focus mode'):tr('Focus mode');b.setAttribute('aria-label',b.title);b.innerHTML=ico(z?'Minimize2':'Maximize2')
  fit();returnToText()
 },
 fmt:format13,jump(i){place(+i);editor.getLine(+i)[0].domNode.scrollIntoView({block:'center'})}
})
function start(raw){
 const obj=raw?JSON.parse(raw):{schema:'confield14',projects:[],active:'',theme:'light'}
 if(obj.schema!=='confield14'||!Array.isArray(obj.projects))throw Error(tr('Incompatible workspace format'))
 state=obj;document.documentElement.dataset.theme=state.theme
 enter(state.projects.find(p=>p.id===state.active&&!p.archived))
}
async function init(){
 locale=(await call('language'))==='zh-Hans'?'zh-Hans':'en'
 renderShell();renderFormat();buildEditor()
 for(const k of ['title','question'])$('#'+k).oninput=e=>{
  if(!paper)return
  paper[k]=e.target.value;fit();changed();if(k==='title'){nav();$('#docHeading').textContent=paper.title||tr('Untitled draft')}
 }
 window.addEventListener('resize',fit)
 $('#scroll').onscroll=()=>$('#selection').hidden=true
 $('#selection').onmousedown=e=>e.preventDefault()
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('#selection'))$('#selection').hidden=true})
 try{start(await call('load'));await call('ready')}
 catch{
  locked=true
  show(tr('Cannot open workspace'),'<section><p>'+tr('Your files have not been overwritten. Back up the workspace folder before trying to recover the previous copy.')+'</p>'+btn('root',tr('Open workspace folder'),'Folder')+btn('recover',tr('Load previous copy'),'History')+'</section>')
  $('#modal header button').hidden=true
 }
}
actions.recover=async()=>{
 try{
  const raw=await call('backup')
  if(!raw)throw Error()
  start(raw);locked=false;await call('ready');say(tr('Previous copy loaded. Check the contents before editing.'))
 }catch{fail(tr('Cannot open the previous copy. Keep the workspace folder and restore from a separate backup.'))}
}

