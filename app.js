'use strict'
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)]
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const ico=(name,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||icons.File)+'</svg>'
const icon=(a,i,label)=>'<button type="button" data-a="'+a+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" class="icon">'+ico(i)+'</button>'
const btn=(a,l,i,c='')=>'<button type="button" class="'+c+'" data-a="'+a+'">'+(i?ico(i,17):'')+'<span>'+esc(l)+'</span></button>'
const field=(id,label,value='',n=100)=>'<label>'+label+'<input id="'+id+'" maxlength="'+n+'" value="'+esc(value)+'"></label>'
const uid=()=>crypto.randomUUID(),limit=150000,modal=$('#modal'),when=t=>new Date(t).toLocaleString('zh-CN',{hour12:false})
const call=(op,data={})=>window.webkit.messageHandlers.desk.postMessage({op,...data})
let state,project,paper,timer,maxTimer,toastTimer,dirty=false,rev=0,saving,locked=false,closeHook,importing=false
let actions={},sourceSession,saveFailed=false
function say(s){clearTimeout(toastTimer);$('#toast').textContent=s;toastTimer=setTimeout(()=>$('#toast').textContent='',3200)}
function fail(message){
 const el=modal.open?$('#warning'):$('#error')
 el.hidden=false
 el.innerHTML='<span>'+esc(message)+'</span>'+(saveFailed?btn('retry','重试保存','Save'):'')+icon('dismiss','X','关闭提示')
}
function closeDlg(){
 if(!modal.open)return
 modal.close();modal.innerHTML=''
 const f=closeHook;closeHook=null;f?.()
}
function show(title,body,cl='',hook){
 closeDlg();$('#selection').hidden=true
 modal.className=cl
 modal.innerHTML='<header><h2 id="heading">'+esc(title)+'</h2>'+icon('close','X','关闭')+'</header><div id="warning" role="alert" hidden></div>'+body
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
function counters(){
 if(!paper)return
 const refs=refList()
 $('#count').textContent=plain(paper.ops).replace(/[\s\uFFFC]/g,'').length.toLocaleString('zh-CN')+' 字符'
 $('#refCount').textContent=refs.length+' 处引文'
 $('#refs').innerHTML=refs.length?'<h2>引文出处</h2>'+refs.map(({label,valid},i)=>btn('ref:'+i,label,valid?'Quote':'CircleAlert')).join(''):''
}
function status(){
 const box=$('#status')
 if(box)box.innerHTML=ico(saveFailed?'CircleAlert':dirty?'Clock3':'CheckCheck',16)+'<span>'+(saveFailed?'保存失败':dirty?'正在保存':'已自动保存')+'</span>'
}
function capture(){if(paper&&editor)paper.cursor=caret.index}
function changed(content=true){
 if(!state||locked)return
 if(content&&paper){
  project.updated=paper.updated=Date.now()
  if(paper.versions.length===0||Date.now()-paper.versions[0].time>=300000)checkpoint('定时保存')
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
  }catch(e){saveFailed=true;fail('修改尚未保存。请检查磁盘空间和权限，重试保存或导出当前稿。')}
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
function checkpoint(label){
 const {title,question,ops,refs}=paper
 const item={title,question,ops,refs:{...refs},label,time:Date.now()}
 paper.versions.unshift(item)
 paper.versions=paper.versions.slice(0,12)
}
function fresh(title='',text=''){
 return {id:uid(),title,question:'',ops:[{insert:text+'\n'}],refs:{},cursor:0,versions:[],updated:Date.now()}
}
const brand='<div class="brand">'+ico('BookOpenText',27)+'<span>闻见 <b>ConField</b></span><small>V1.4</small></div>'
function nav(){
 const body=project?btn('projects','全部项目','ArrowLeft')+'<div class="current row">'+ico('FolderOpen')+'<b>'+esc(project.name)+'</b></div>'+
 '<div class="railHead">项目材料'+icon('import','Plus','导入材料')+'</div>'+
 btn('library','全部材料 · '+project.items.length,'LibraryBig')+btn('note',project.pendingNote?'继续写笔记':'写田野笔记','NotebookPen')+
 '<div class="railHead">项目文稿'+icon('newDoc','Plus','新建文稿')+'</div>'+
 project.docs.map(d=>btn('doc:'+d.id,d.title||'未命名文稿','FileText',paper===d?'selected':'')).join('')+
 '<div class="railHead">文稿大纲</div><div class="outline13"></div>':
 btn('projects','我的项目','Folders','selected')+btn('newProject','新建项目','FolderPlus')+btn('archived','已归档','Archive')
 $('#side').innerHTML=brand+'<nav>'+body+'</nav><div class="sideEnd">'+btn('root','本机工作区','HardDrive')+'</div>'
 if(project)paintMeta()
}
function topBar(){
 $('#top').innerHTML=icon('menu','PanelLeft','切换导航')+(project?'<div id="status" role="status"></div><span class="grow"></span>'+btn('library','材料','LibraryBig','mobile')+btn('import','导入材料','Import','desk')+btn('tools','研究工具','Shapes')+icon('history','History','历史版本')+icon('version','Save','保存版本')+btn('export','导出','Download','primary'):
 '<b>我的项目</b><span class="grow"></span>'+btn('root','本机工作区','HardDrive','mobile')+icon('theme','Moon','切换主题'))
 status()
}
function enter(p,d){
 capture();closeDlg();document.body.classList.remove('zen','collapsed')
 project=p;paper=d||p?.docs.find(x=>x.id===p.active)||p?.docs[0]
 state.active=p?.id||''
 $('#selection').hidden=true;$('#home').hidden=!!p;$('#write').hidden=!p
 if(p){
  p.active=paper.id
  $('#docHeading').textContent=paper.title||'未命名文稿'
  $('#title').value=paper.title;$('#question').value=paper.question
  setBody();$('#scroll').scrollTop=0
  $('footer').innerHTML='<span id="count"></span><span id="refCount"></span><span class="grow"></span>'+btn('audit','检查引文','ScanSearch')+icon('theme','Moon','切换主题')
  counters();fit()
 }else renderHome()
 nav();topBar()
 document.title='闻见 ConField · '+(p?.name||'我的项目')
 $('#main').focus({preventScroll:true})
 if(paper&&paper.cursor)place(paper.cursor)
}
function renderHome(archived=false){
 const list=state.projects.filter(p=>!!p.archived===archived).sort((a,b)=>b.updated-a.updated)
 $('#home').innerHTML='<div class="homeBody"><div class="row"><h1>'+(archived?'已归档项目':'研究项目')+'</h1><span class="grow"></span>'+(archived?btn('projects','返回项目','ArrowLeft'):list.length?btn('newProject','新建项目','Plus','primary'):'')+'</div>'+
 (!list.length&&!archived?'<section class="start"><div class="mark">'+ico('FolderPen',32)+'</div><h2>新建第一个项目</h2>'+field('first','项目名称')+'<div class="row">'+btn('create','创建项目','ArrowRight','primary').replace('<button','<button data-submit')+btn('demo','打开示例项目','BookOpen')+'</div></section>':
 list.map(p=>'<div class="projectRow"><button data-a="open:'+p.id+'">'+ico('Folder',22)+'<span><b>'+esc(p.name)+'</b><small>'+p.docs.length+' 篇文稿 · '+p.items.length+' 项材料 · '+when(p.updated)+'</small></span></button>'+icon('rename:'+p.id,'Pencil','重命名项目')+icon('archive:'+p.id,archived?'ArchiveRestore':'Archive',archived?'恢复项目':'归档项目')+'</div>').join('')||'<p>暂无归档项目</p>')+'</div>'
 if($('#first'))$('#first').placeholder='例如：社区阅览室使用研究'
}
function newProject(existing){
 show(existing?'重命名项目':'新建项目','<section>'+field('projectName','项目名称',existing?.name||'')+'</section><footer>'+btn(existing?'create:'+existing.id:'create',existing?'保存名称':'创建项目','Check','primary').replace('<button','<button data-submit')+'</footer>')
 $('#projectName').focus()
}
function createProject(name,example=false){
 if(!name.trim())throw Error('请输入项目名称。')
 if(state.projects.some(p=>p.name===name.trim()))throw Error('已有同名项目，请换一个名称。')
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
 node.innerHTML=btn('citation','引文','Quote')+btn('task:counter','找反证','GitBranch')+btn('note:selection','记笔记','NotebookPen')
 node.hidden=false;node.style.left=Math.max(5,Math.min(innerWidth-node.offsetWidth-8,rect.left))+'px';node.style.top=(rect.top-node.offsetHeight-5)+'px'
}
const formats={空白文稿:[],文献综述:['研究问题','主要观点','分歧与证据','未决问题'],访谈研究:['研究对象','访谈安排','提纲与追问','分析备忘'],问卷研究:['研究问题','构念与测量','题项设计','预测试'],课题申报:['选题依据','研究内容','研究方法','预期贡献'],审稿回复:['审稿意见','核查依据','回复与修改'],史料辨析:['待考问题','版本与来源','互证与存疑'],课堂研讨:['主题','阅读材料','讨论问题']}
function addDoc(d){project.docs.unshift(d);enter(project,d);changed(false);$('#title').select()}
Object.assign(actions,{
 close:closeDlg,dismiss:()=>{(modal.open?$('#warning'):$('#error')).hidden=true},
 retry:flush,root:()=>call('root'),theme:()=>{document.documentElement.dataset.theme=state.theme=state.theme==='dark'?'light':'dark';changed(false)},
 menu(){
  if(document.body.classList.contains('zen'))return actions.focus()
  if(innerWidth>1000){document.body.classList.toggle('collapsed');fit();return}
  show('项目导航','<section class="mobileNav">'+$('#side nav').innerHTML+'</section>')
  $('#modal section').addEventListener('click',e=>{if(e.target.closest('button'))closeDlg()})
 },
 projects(){enter(null);changed(false)},
 archived(){actions.projects();renderHome(true)},
 open(id){const p=state.projects.find(x=>x.id===id);if(p.archived)return actions.archive(id);enter(p);changed(false)},
 archive(id){
  const p=state.projects.find(x=>x.id===id)
  p.archived=!p.archived;renderHome(!p.archived);changed(false);say(p.archived?'已归档，可在已归档项目中恢复':'项目已恢复')
 },
 newProject:()=>newProject(),rename:id=>newProject(state.projects.find(x=>x.id===id)),
 create(id){
  const input=modal.open?$('#projectName'):$('#first')
  const name=input.value.trim()
  if(!name||state.projects.some(p=>p.id!==id&&p.name===name)){
   input.focus();input.setAttribute('aria-invalid','true');throw Error(name?'已有同名项目，请换一个名称。':'请输入项目名称。')
  }
  if(id){state.projects.find(x=>x.id===id).name=name;closeDlg();renderHome();changed(false)}
  else createProject(name)
 },
 demo(){createProject('社区阅览室观察 · 示例',true)},
 doc(id){enter(project,project.docs.find(d=>d.id===id));changed(false)},
 newDoc(){show('新建文稿','<section class="grid">'+Object.keys(formats).map((n,i)=>btn('from:'+i,n,i?'BookOpen':'FilePlus2')).join('')+'</section>')},
 from(i){
  const [name,heads]=Object.entries(formats)[+i],d=fresh(heads.length?name:'')
  if(heads.length){const delta=new Delta();for(const h of heads)delta.insert(h).insert('\n',{header:1}).insert('\n');d.ops=delta.ops;d.cursor=heads[0].length+1}
  addDoc(d)
 },
 version(){checkpoint('手动保存');changed(false);return flush().then(ok=>{if(ok){if(modal.open)actions.history();say('已保存版本')}})},
 history(){show('历史版本','<section><p>保留最近 12 个版本，恢复时另建文稿。</p>'+btn('version','保存当前版本','Save')+paper.versions.map((v,i)=>btn('restore:'+i,v.label+' · '+when(v.time)+' · '+plain(v.ops).length+' 字符','History','wide')).join('')+'</section>')},
 restore(i){const v=paper.versions[i];addDoc({...fresh(),...v,id:uid(),title:(v.title||'未命名')+'（恢复）',updated:Date.now()})},
 focus(){
  const z=document.body.classList.toggle('zen'),b=$('[data-a=focus]')
  b.title=z?'退出专注':'专注写作';b.setAttribute('aria-label',b.title);b.innerHTML=ico(z?'Minimize2':'Maximize2')
  fit();returnToText()
 },
 fmt:format13,jump(i){place(+i);editor.getLine(+i)[0].domNode.scrollIntoView({block:'center'})}
})
function start(raw){
 const obj=raw?JSON.parse(raw):{schema:'confield14',projects:[],active:'',theme:'light'}
 if(obj.schema!=='confield14'||!Array.isArray(obj.projects))throw Error('数据格式不兼容')
 state=obj;document.documentElement.dataset.theme=state.theme
 enter(state.projects.find(p=>p.id===state.active&&!p.archived))
}
async function init(){
 $('#format').innerHTML=editorBar();buildEditor()
 for(const k of ['title','question'])$('#'+k).oninput=e=>{
  if(!paper)return
  paper[k]=e.target.value;fit();changed();if(k==='title'){nav();$('#docHeading').textContent=paper.title||'未命名文稿'}
 }
 window.addEventListener('resize',fit)
 $('#scroll').onscroll=()=>$('#selection').hidden=true
 $('#selection').onmousedown=e=>e.preventDefault()
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('#selection'))$('#selection').hidden=true})
 try{start(await call('load'));await call('ready')}
 catch{
  locked=true
  show('工作区未打开','<section><p>未覆盖原数据。请先在本机工作区备份文件，再尝试恢复近期副本。</p>'+btn('root','打开工作区','Folder')+btn('recover','读取近期副本','History')+'</section>')
  $('#modal header button').hidden=true
 }
}
actions.recover=async()=>{
 try{
  const raw=await call('backup')
  if(!raw)throw Error()
  start(raw);locked=false;await call('ready');say('已读取近期副本，请先核对内容。')
 }catch{fail('近期副本无法打开，请保留本机工作区，使用独立备份恢复。')}
}

