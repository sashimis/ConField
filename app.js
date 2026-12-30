'use strict'
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)]
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const ico=(name,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||icons.File)+'</svg>'
const icon=(a,i,label)=>'<button type="button" data-a="'+a+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" class="icon">'+ico(i)+'</button>'
const btn=(a,l,i,c='')=>'<button type="button" class="'+c+'" data-a="'+a+'">'+(i?ico(i,17):'')+'<span>'+esc(l)+'</span></button>'
const field=(id,label,value='',n=100)=>'<label>'+label+'<input id="'+id+'" maxlength="'+n+'" value="'+esc(value)+'"></label>'
const uid=()=>crypto.randomUUID(),limit=150000,modal=$('#modal'),when=t=>new Date(t).toLocaleString(locale,{dateStyle:'medium',timeStyle:'short'})
const call=(op,data={})=>window.confieldCall?window.confieldCall(op,data):window.webkit.messageHandlers.desk.postMessage({op,...data})
let state,project,paper,timer,maxTimer,toastTimer,dirty=false,rev=0,saving,locked=false,closeHook,importing=false
let actions={},sourceSession,saveFailed=false,draftOnlyDirty=false,structuralDirty=false
function say(s){clearTimeout(toastTimer);$('#toast').textContent=s;toastTimer=setTimeout(()=>$('#toast').textContent='',3200)}
function fail(message){
 const el=modal.open?$('#warning'):$('#error')
 el.hidden=false
 el.innerHTML='<span>'+esc(message)+'</span>'+(saveFailed?btn('retry',tr('Retry save'),'Save')+btn('emergencyCopy',bi('Save text separately','应急另存文字'),'Download'):'')+icon('dismiss','X',tr('Dismiss'))
 if(modal.open)el.scrollIntoView({block:'center'})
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
modal.addEventListener('cancel',e=>{
 e.preventDefault()
 if(importing||locked)return
 if(modal.classList.contains('detailOpen')&&innerWidth<=860)return actions.returnList()
 closeDlg()
})
async function act(key){
 try{
  const [a,...params]=key.split(':')
  if(locked&&!['root','vault','previewBackup','previewPrevious','otherSpaces','chooseSpace','switchCopy','activateCopy'].includes(a))return
  await actions[a]?.(...params)
 }catch(e){fail(e.message||String(e))}
}
function menuAction(key){
 if(teachingOn&&!modal.open&&$('#reader').hidden){
  if(key==='version')return flush().then(ok=>{if(ok)say(bi('Teaching changes saved','教学安排已保存'))})
  if(key==='export'&&currentClass().t)return act('exportCourse')
 }
 if(!modal.open&&key==='version'&&reading&&$('#reader').contains(document.activeElement)){
  if($('#readerMemo').value.trim())return act('saveMemo')
  return flush().then(ok=>{if(ok)say(bi('No unsaved note text','没有待保存的笔记正文'))})
 }
 if(modal.open&&key==='version'){
  const button=$('#modal [data-submit]')
  if($('#formSaved')&&button)return act(button.dataset.a).then(()=>flush())
  if($('.edit15'))return act('save15')
  if($('#bodyNote'))return flush().then(ok=>{if(ok)say(bi('Note draft saved','田野笔记已暂存'))})
  if($('#profile-name'))return act('saveProfile15')
  return
 }
 if(!modal.open&&!paper&&key==='newDoc')return act('newPersonal')
 if(!modal.open&&(paper||key==='newProject'||key==='import'))act(key==='import'?'chooseFiles':key)
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b&&!b.disabled)act(b.dataset.a)})
document.addEventListener('keydown',e=>{
 if(e.isComposing||e.keyCode===229)return
 if(!e.defaultPrevented&&e.key==='Enter'&&e.target.matches('input:not([type=checkbox]):not([type=search])')){
  const b=modal.open?$('#modal [data-submit]'):$('#home:not([hidden]) [data-submit]')
  if(b){e.preventDefault();b.click()}
 }
 if(modal.open){if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();menuAction('version')}return}
 if(e.key==='Escape'&&!$('#reader').hidden){
  e.preventDefault()
  if(reading)actions.backReader()
  else hideDock()
  return
 }
 if(e.key==='Escape'&&teachingOn&&$('.lessonOpen')&&narrowTeaching.matches){actions.sessionList();return}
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
 updateReaderStatus();updateDraftState();updateFormStatus()
 const box=$('#status')
 if(box)box.innerHTML=ico(saveFailed?'CircleAlert':dirty?'Clock3':'CheckCheck',16)+'<span>'+(saveFailed?tr('Save failed'):dirty?tr('Saving…'):teachingOn?bi('Saved','已保存'):bi('Draft saved','文稿已保存'))+'</span>'
}
function capture(){if(paper&&editor)paper.cursor=caret.index}
function changed(content=true){
 if(!state||locked)return
 if(content&&paper){
  project.updated=paper.updated=Date.now()
  if(paper.versions.length===0||Date.now()-paper.versions[0].time>=300000)checkpoint('Automatic')
  draftOnlyDirty=true
 }else{
  structuralDirty=true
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
 const usePatch=draftOnlyDirty&&!structuralDirty&&project&&paper&&project.docs.includes(paper)
 draftOnlyDirty=false;structuralDirty=false
 saving=(async()=>{
  try{
   if(usePatch){
    try{await call('patchDraft',{projectId:project.id,draft:paper,updated:project.updated})}
    catch{await call('save',{raw:JSON.stringify(state)})}
   }else{
    await call('save',{raw:JSON.stringify(state)})
   }
   if(mark===rev)dirty=false
   if(saveFailed){$('#error').hidden=true;if($('#warning'))$('#warning').hidden=true}
   saveFailed=false
  }catch(e){structuralDirty=true;saveFailed=true;fail(tr('Changes not saved. Check permissions and disk space, then retry or export this draft.'))}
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
 const {title,question,ops,refs,style}=paper
 const stored={}
 for(const op of ops){
  const slot=op.insert.source13
  if(!slot||!refs[slot])continue
  const ref=stored[slot]=structuredClone(refs[slot])
  if(ref.entry&&!ref.snapshot)ref.snapshot=structuredClone(getEntry(ref.entry)?.csl)
 }
 const item={title,question,ops,style,sourceTextOnly:paper.sourceTextOnly,refs:stored,label,time:Date.now()}
 const last=paper.versions[0]
 if(last&&last.label===label&&last.title===title&&last.question===question&&last.style===style&&
  metadataKey(last.ops)===metadataKey(ops)&&metadataKey(last.refs)===metadataKey(stored))return
 paper.versions.unshift(item)
 paper.versions=paper.versions.slice(0,12)
}
function fresh(title='',text=''){
 return {id:uid(),title,question:'',ops:[{insert:text+'\n'}],refs:{},cursor:0,versions:[],updated:Date.now()}
}
const brand=()=>'<div class="brand">'+ico('BookOpenText',27)+'<span>'+(isChinese()?'闻见 ConField':'ConField')+'</span><small>V1.7.0</small></div>'
function nav(){
 if(teachingOn)return teachNav()
 const body=project?btn('projects',bi('Home','工作台'),'ArrowLeft')+'<div class="current row">'+ico('FolderOpen')+'<b>'+esc(workspaceName(project))+'</b></div>'+
 '<div class="railHead">'+tr('Sources')+icon('chooseFiles','Plus',tr('Import sources'))+'</div>'+
 btn('library',tr('All sources')+' · '+project.items.length,'FolderOpen')+btn('note',project.pendingNote?tr('Resume note'):tr('New field note'),'NotebookPen')+
 '<div class="railHead">'+(project.personal?bi('Writing','独立文稿'):tr('Drafts'))+icon('newDoc','Plus',tr('New draft'))+'</div>'+
 project.docs.map(d=>btn('doc:'+d.id,d.title||tr('Untitled draft'),'FileText',paper===d?'selected':'')).join('')+
 '<div class="railHead">'+tr('Outline')+'</div><div class="outline13"></div>':
 btn('projects',bi('Home','工作台'),'House','selected')+btn('teaching',teachLabel(),'GraduationCap')+btn('catalog:reference',bi('References','参考文献'),'BookOpen')+btn('catalog:note',bi('Notes','知识笔记'),'NotebookPen')+btn('openInterop:zotero',bi('Data interop','数据互通与编译卡'),'FolderSync')+btn('newPersonal',bi('New draft','新建独立文稿'),'FilePenLine')+btn('newProject',tr('New project'),'FolderPlus')+btn('archived',tr('Archived'),'Archive')
 $('#side').innerHTML=brand()+'<nav>'+btn('catalog:all',bi('Personal library','个人知识库'),'LibraryBig','library15')+body+'</nav><div class="sideEnd">'+safeButton()+'</div>'
 if(project)paintMeta()
}
function topBar(){
 if(teachingOn)return teachBar()
 $('#top').innerHTML=icon('menu','PanelLeft',tr('Toggle sidebar'))+languageControl()+(project?'<div id="status" role="status"></div><span class="grow"></span>'+icon('catalog:all','LibraryBig',bi('Personal library','个人知识库')).replace('class="icon"','class="icon mobile"')+btn('library',tr('Sources'),'FolderOpen','mobile')+btn('chooseFiles',bi('Import files','导入文件'),'FolderInput','desk')+btn('tools',tr('Research tools'),'Shapes')+icon('history','History',tr('Version history'))+icon('version','Save',tr('Save version'))+btn('export',tr('Export'),'Download','primary'):
 '<b>'+bi('Home','工作台')+'</b><span class="grow"></span>'+btn('chooseFiles',bi('Drop or select files','拖入或选择文件'),'FolderInput','pickFiles')+btn('catalog:all',bi('Library','知识库'),'LibraryBig','mobile')+icon('theme','Moon',tr('Switch theme')))
 $('#language').value=locale
 $('#language').onchange=e=>switchLanguage(e.target.value)
 status()
}
function enter(p,d){
 if(p?.personal&&!p.docs.length)p=null
 teachingOn=false;state.inTeaching=false
 document.body.classList.remove('teaching16')
 $('#home').setAttribute('aria-label',tr('Projects'))
 capture();closeDlg();hideDock(false);document.body.classList.remove('zen','collapsed')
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
 document.title='ConField 1.7.0 · '+(p?workspaceName(p):bi('Home','工作台'))
 $('#main').focus({preventScroll:true})
 if(paper&&paper.cursor)place(paper.cursor)
}
let viewingArchive=false
function renderHome(archived=false){
 if(teachingOn)return renderTeaching()
 viewingArchive=archived
 const list=state.projects.filter(p=>!p.personal&&!!p.archived===archived).sort((a,b)=>b.updated-a.updated)
 $('#home').innerHTML='<div class="homeBody"><div class="row"><h1>'+(archived?tr('Archived projects'):tr('Research projects'))+'</h1><span class="grow"></span>'+(archived?btn('projects',tr('Back to projects'),'ArrowLeft'):list.length?btn('newProject',tr('New project'),'Plus','primary'):'')+'</div>'+
 (!list.length&&!archived?'<section class="start"><div class="mark">'+ico('FolderPen',32)+'</div><h2>'+tr('Create your first project')+'</h2>'+field('first',tr('Project name'))+'<div class="row">'+btn('create',tr('Create project'),'ArrowRight','primary').replace('<button','<button data-submit')+btn('demo',tr('Open sample project'),'BookOpen')+'</div></section>':
 list.map(p=>{const days=Math.floor((Date.now()-(p.updated||0))/86400000);const stale=days>=14?'<span class="dualBadge stalled">'+bi('Stalled '+days+'d','停滞 '+days+' 天')+'</span>':'';const formal=p.formalStatus?'<span class="dualBadge">'+esc(p.formalStatus)+'</span>':'<span class="dualBadge">'+bi('Local draft','本地草稿')+'</span>';return '<div class="projectRow"><button data-a="open:'+p.id+'">'+ico('Folder',22)+'<span><b>'+esc(p.name)+formal+stale+'</b><small class="num">'+quantity(p.docs.length,'draft')+' · '+quantity(p.items.length,'source')+' · '+when(p.updated)+'</small></span></button>'+icon('rename:'+p.id,'Pencil',tr('Rename project'))+icon('archive:'+p.id,archived?'ArchiveRestore':'Archive',archived?tr('Restore project'):tr('Archive project'))+'</div>'}).join('')||'<p>'+tr('No archived projects')+'</p>')+'</div>'
 if($('#first'))$('#first').placeholder=tr('Community reading room study')
 if(!archived)personalHome()
}
function newProject(existing){
 show(existing?tr('Rename project'):tr('New project'),'<section>'+field('projectName',tr('Project name'),existing?.name||'')+'</section><footer>'+btn(existing?'create:'+existing.id:'create',existing?tr('Save name'):tr('Create project'),'Check','primary').replace('<button','<button data-submit')+'</footer>')
 $('#projectName').focus()
}
function createProject(name,example=false){
 if(!name.trim())throw Error(tr('Enter a project name.'))
 if(state.projects.some(p=>p.name===name.trim()))throw Error(tr('A project with this name already exists. Choose another name.'))
 const p={id:uid(),name:name.trim(),items:[],docs:[fresh()],updated:Date.now(),favorites:[],templates:[]}
 if(example){demo(p);const entries=demoRecords();state.entries.unshift(...entries);p.pins=entries.map(e=>e.id);p.docs.push(sampleCitations(entries[0],p.docs[0]))}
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
  if(!$('#reader').hidden&&innerWidth<=1300){hideDock();return}
  if(innerWidth>1000){document.body.classList.toggle('collapsed');fit();return}
  show(tr('Project navigation'),'<section class="mobileNav">'+$('#side nav').innerHTML+safeButton()+'</section>')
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
 history(){
  const canDelete=project&&(project.personal||project.docs.length>1)
  show(tr('Version history'),'<section><p>'+tr('The last 12 versions are kept. Restoring a version creates a separate draft.')+'</p><div class="row">'+btn('version',tr('Save current version'),'Save')+(canDelete?btn('askDeleteDoc',bi('Delete this draft','删除当前文稿'),'Trash2','danger16'):'')+'</div>'+paper.versions.map((v,i)=>btn('restore:'+i,tr(versionLabel(v.label))+' · '+when(v.time)+' · '+quantity(plain(v.ops).length,'character'),'History','wide')).join('')+'</section>')
 },
 askDeleteDoc(){
  if(!project||!paper||(!project.personal&&project.docs.length<=1))return
  show(bi('Delete draft?','确认删除这篇文稿？'),'<section><b>'+esc(paper.title||tr('Untitled draft'))+'</b><p>'+bi('Deletes this draft and its saved version snapshots. Project sources and library entries remain intact.','将删除这篇文稿及其版本历史。项目材料和个人知识库条目不受影响。')+'</p>'+backupNotice()+'</section><footer>'+btn('history',bi('Cancel','取消'),'X')+btn('confirmDeleteDoc',bi('Delete draft','确认删除'),'Trash2','danger16')+'</footer>')
 },
 async confirmDeleteDoc(){
  if(!project||!paper||(!project.personal&&project.docs.length<=1))return
  const holder=project
  await protectedChange('draft',()=>{
   const docs=holder.docs.filter(d=>d!==paper)
   const replacement={...holder,docs,active:docs[0]?.id||'',updated:Date.now()}
   return {next:{...state,active:docs.length?holder.id:'',projects:state.projects.map(p=>p===holder?replacement:p)}}
  },next=>{
   Object.assign(holder,next.projects.find(p=>p.id===holder.id))
   enter(holder.docs.length?holder:null)
   say(bi('Draft deleted · snapshot saved','文稿已删除，已留快照'))
  })
 },
 restore:chooseVersion,
 focus(){
  hideDock(false)
  const z=document.body.classList.toggle('zen'),b=$('[data-a=focus]')
  b.title=z?tr('Exit focus mode'):tr('Focus mode');b.setAttribute('aria-label',b.title);b.innerHTML=ico(z?'Minimize2':'Maximize2')
  fit();returnToText()
 },
 fmt:format13,jump(i){place(+i);editor.getLine(+i)[0].domNode.scrollIntoView({block:'center'})}
})
function start(raw){
 const obj=raw?JSON.parse(raw):{schema:'confield16',projects:[],entries:[],courses:[],active:'',theme:'light'}
 if(obj&&obj.schema==='confield15'){obj.schema='confield16';obj.courses??=[]}
 if(obj.schema!=='confield16'||!Array.isArray(obj.projects)||!checkCourseData(obj.courses))throw Error(tr('Incompatible workspace format'))
 const resumeTeaching=obj.inTeaching
 state=obj;document.documentElement.dataset.theme=state.theme
 enter(state.projects.find(p=>p.id===state.active&&!p.archived&&p.docs.length))
 if(resumeTeaching)openTeaching()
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
  await call('blockWrites').catch(()=>{})
  rescue()
 }
}

