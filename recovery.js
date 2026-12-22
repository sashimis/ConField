// Confirmed work, unfinished forms and recoverable deletions have different lifetimes.
const safeLabel=()=>bi('Backup & recovery','备份与恢复')
const safeButton=()=>btn('vault',safeLabel(),'ShieldCheck')
const formNames=()=>({new:bi('New course','新建课程'),info:bi('Course record','课程档案'),term:bi('Term settings','开课设置'),reuse:bi('Reuse','复用学期'),add:bi('Add session','新增课次'),edit:bi('Adjust session','调整课次'),weights:bi('Assessment','考核占比')})
function formList(){
 const drafts=Object.values(state?.teachingDrafts||{})
 if(!drafts.length)return ''
 return '<div class="recoverList pending163"><b>'+bi('Unsubmitted teaching forms','未提交的教学表单')+'</b>'+drafts.map(d=>btn('resumeForm:'+d.id,formNames()[d.mode]+' · '+d.name,'FilePenLine','wide')).join('')+'</div>'
}
let resumedForm
function bindForm(mode){
 const el=$('#modal section'),{c,t,l}=currentClass()
 const draft=resumedForm||{id:uid(),mode,course:c?.id,term:t?.id,lesson:l?.id}
 resumedForm=null
 el.dataset.draft=draft.id
 const inputs=()=>[...el.querySelectorAll('input[id],select[id],textarea[id]')]
 if(draft.fields){
  if(mode==='weights')$('#parts16').innerHTML=draft.weights.map(weightRow).join('')
  else for(const field of inputs())if(Object.hasOwn(draft.fields,field.id)){
   if(field.type==='checkbox')field.checked=draft.fields[field.id]
   else field.value=draft.fields[field.id]
   if(field.type==='date')field.classList.toggle('emptyDate16',!field.value)
  }
  if(mode==='weights')updateTotal16()
  if(mode==='reuse')el.oninput?.({target:$('#termWeeks')})
 }
 const record=()=>{
  const data=Object.fromEntries(inputs().map(f=>[f.id,f.type==='checkbox'?f.checked:f.value]))
  draft.fields=data;draft.name=data.courseName||data.meetingTopic||[c?.name,data.termName||t?.name].filter(Boolean).join(' · ')||formNames()[mode]
  if(mode==='weights')draft.weights=components16()
  draft.updated=Date.now()
  state.teachingDrafts??={};state.teachingDrafts[draft.id]=draft
  changed(false)
 }
 el.addEventListener('input',record)
 el.addEventListener('change',record)
 if(mode==='weights')el.addEventListener('click',e=>{if(e.target.closest('[data-remove-part],[data-a=addPart16]'))queueMicrotask(()=>{if(el.isConnected)record()})})
 el.insertAdjacentHTML('afterbegin','<div class="formState164"><small id="formSaved" role="status"></small>'+btn('discardForm',bi('Discard draft','放弃草稿'),'Trash2')+'</div>')
 const cancel=$('#modal footer [data-a=close] span')
 if(cancel)cancel.textContent=bi('Close · keep draft','关闭并暂存')
 updateFormStatus()
}
function updateFormStatus(){
 const label=$('#formSaved')
 if(!label)return
 const pending=state.teachingDrafts?.[label.closest('section').dataset.draft]
 $('#modal [data-a=discardForm]').hidden=!pending
 label.textContent=!pending?bi('Changes are drafted until you confirm.','修改后自动暂存，确认后生效。'):saveFailed?bi('Draft not saved','草稿未保存'):dirty?tr('Saving…'):bi('Draft saved · not submitted','已暂存，尚未提交')
}
actions.discardForm=()=>{
 const id=$('#modal section')?.dataset.draft
 if(!id||!state.teachingDrafts?.[id])return
 const box=$('#warning')
 box.hidden=false
 box.innerHTML=bi('Discard this unsubmitted form? Existing records will not change.','放弃这份未提交的表单？已保存的正式记录不变。')+btn('dismiss',bi('Keep editing','继续填写'),'Pencil')+btn('confirmDiscardForm',bi('Confirm discard','确认放弃'),'Trash2','danger16')
 box.scrollIntoView({block:'nearest'})
 actions.confirmDiscardForm=()=>exclusiveWrite(async()=>{
  if($('#modal section')?.dataset.draft!==id||box.hidden)return
  const teachingDrafts={...state.teachingDrafts};delete teachingDrafts[id]
  await call('save',{raw:JSON.stringify({...state,teachingDrafts})})
  state.teachingDrafts=teachingDrafts;closeDlg();renderTeaching()
 })
}
function finishForm(){
 const id=$('#modal section')?.dataset.draft
 if(id&&state.teachingDrafts)delete state.teachingDrafts[id]
}
function resumeForm(id){
 const d=state.teachingDrafts?.[id]
 if(!d||!validUUID(id))return
 const c=state.courses.find(x=>x.id===d.course),t=c?.terms.find(x=>x.id===d.term),l=t?.lessons.find(x=>x.id===d.lesson)
 if(d.mode!=='new'&&(!c||!t||(!l&&['edit','add'].includes(d.mode))||(t.closed&&!['info','reuse'].includes(d.mode)))){
  return show(formNames()[d.mode],'<section><p>'+bi('The original session is missing or closed. Recover the record first, or copy the text below.','原课次已移除或锁定。请先还原或解锁，亦可复制以下内容。')+'</p><textarea readonly>'+esc(formText(d))+'</textarea></section>')
 }
 openTeaching(c,t,l)
 resumedForm=d
 if(d.mode==='weights')weights16()
 else if(['edit','add'].includes(d.mode))sessionForm(d.mode==='add')
 else courseForm(d.mode)
}
const formText=d=>[d.name,...Object.values(d.fields||{}).filter(x=>typeof x==='string')].join('\n')
function vaultHelp(){
 return '<p class="hint163">'+bi('Use an independent disk. A backup includes current records, drafts, history and linked copies, not old snapshots. It is not encrypted.','选择独立磁盘。备份包含当前记录、草稿、版本历史和关联文件，不含过往操作快照。文件未额外加密。')+'</p>'
}
function lockedActions(){
 return btn('previewBackup',bi('Check a backup','选择并核验备份'),'FolderOpen','wide')+
 btn('previewPrevious',bi('Check previous copy separately','在独立副本中检查近期记录'),'History','wide')+
 btn('otherSpaces',bi('Switch workspace','切换工作区'),'Folders','wide')+btn('root',tr('Workspace folder'),'HardDrive','wide')
}
function rescue(){
 show(tr('Cannot open workspace'),'<section><p class="notice162">'+bi('Writing is blocked. Your original folder will not be overwritten. Check a backup and open it as a separate workspace.','已停止写入。不要覆盖现有文件夹。可核验备份，在新的独立工作区打开。')+'</p>'+lockedActions()+'</section>')
 $('#modal header button').hidden=true
}
function vault(){
 if(locked)return rescue()
 show(safeLabel(),'<section class="vault163">'+
  btn('backupCopy',bi('Create a verified backup…','创建并核验备份…'),'HardDrive','primary wide')+vaultHelp()+
  '<h3>'+bi('Bring data back','找回资料')+'</h3>'+
  btn('trash',bi('Recently deleted & replaced','最近删除与替换'),'History','wide')+
  btn('previewBackup',bi('Restore from a backup…','从备份恢复…'),'FolderOpen','wide')+
  btn('openLegacyImport',bi('Migrate from V1.6.2 or earlier','从 V1.6.2 或更早版本迁移'),'Import','wide')+
  '<h3>'+bi('Local workspaces','本机工作区')+'</h3>'+
  btn('otherSpaces',bi('Switch workspace','切换工作区'),'Folders','wide')+
  btn('root',tr('Workspace folder'),'Folder','wide')+formList()+'</section>')
}
const backVault=()=>btn('vault',bi('Back','返回'),'ArrowLeft')
async function vaultWork(task){
 if(importing)return
 if(!locked)return exclusiveWrite(task)
 importing=true
 try{return await task()}finally{importing=false}
}
async function backupCopy(){
 return vaultWork(async()=>{
  $('#modal section')?.insertAdjacentHTML('afterbegin','<p role="status" id="verify163">'+bi('Choose a folder. Keep this window open during verification.','请选择备份位置，核验结束前请勿退出。')+'</p>')
  let out
  try{out=await call('backupCopy')}finally{$('#verify163')?.remove()}
  if(!out)return
  show(bi('Backup verified','备份已核验'),'<section><p>'+bi('Linked copies checked: ','已核验关联副本：')+out.files+'</p><p class="path163">'+esc(out.path)+'</p><p>'+bi('To move to another Mac, copy this whole folder. Choose Restore from a backup and select the copied folder.','换电脑时请复制整个文件夹，在新机点“从备份恢复”，选择这份文件夹。')+'</p></section><footer>'+backVault()+btn('close',bi('Done','完成'),'Check','primary')+'</footer>')
 })
}
function afterSwitch(name){
 locked=true
 show(bi('Restart to finish','请重新打开闻见'),'<section><p>'+bi('Quit and reopen ConField to use the selected copy. Your original folder remains available in Switch workspace.','请按 ⌘Q 退出再重新打开。原目录未被覆盖，可在“切换工作区”中找回。')+'</p><p class="path163">'+esc(name)+'</p></section>')
 $('#modal header button').hidden=true
}
async function previewBackup(prior=false){
 return vaultWork(async()=>{
  const result=await call(prior?'previewPrevious':'previewBackup')
  if(!result)return
  const x=JSON.parse(result.raw)
  if(!Array.isArray(x.entries)||!Array.isArray(x.projects)||!checkCourseData(x.courses))throw Error(tr('Incompatible workspace format'))
  let activated=false
  const metrics=[[bi('Library','知识条目'),x.entries.length],[bi('Drafts','文稿'),x.projects.reduce((n,p)=>n+p.docs.length,0)],[bi('Courses','课程'),x.courses.length],[bi('PDFs','文献 PDF'),x.entries.reduce((n,e)=>n+e.files.length,0)]]
  show(bi('Review a separate copy','核对独立副本'),'<section><b class="path163">'+esc(result.name)+'</b><dl class="counts162">'+metrics.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>'+
   '<p class="notice162">'+bi('Open a separate workspace after restart. This does not merge or replace your current work.','重启后进入新副本。不合并、不覆盖原工作区。')+'</p>'+
   (prior?'<p>'+bi('The previous copy may be older and may need its PDF index rebuilt.','近期副本可能不是最新版，PDF 可能需要重新索引。')+'</p>':'')+'</section><footer>'+backVault()+btn('activateCopy',bi('Use this separate copy','使用独立副本'),'Check','primary')+'</footer>','',()=>{
    if(!activated)call('discardPreview').catch(()=>{})
    delete actions.activateCopy
   })
  actions.activateCopy=()=>vaultWork(async()=>{const name=await call('activateCopy');activated=true;afterSwitch(name)})
  if(locked)$('#modal header button').hidden=true
 })
}
async function otherSpaces(){
 const {names,current,dates={}}=await call('workspaces')
 const label=n=>n.startsWith('Recovered-')?bi('Recovered copy · ','恢复副本 · ')+(dates[n]?when(dates[n])+' · ':'')+n.slice(-6):
  n==='Workspace-Safe'||n==='TestUser'?bi('Main workspace','主工作区'):bi('Folder not found','目录不可用')
 show(bi('Switch workspace','切换工作区'),'<section><p class="path163">'+bi('Current: ','当前：')+esc(label(current))+'</p><small>'+bi('Select another folder to open after restarting. No data is merged.','选择另一目录，确认后重启生效，不合并内容。')+'</small>'+
 names.filter(x=>x!==current).map(n=>btn('chooseSpace:'+n,label(n),'Folder','wide')).join('')+'</section><footer>'+backVault()+'</footer>')
 if(locked)$('#modal header button').hidden=true
 actions.chooseSpace=name=>chooseSpace(name,label(name))
}
function chooseSpace(name,title=name){
 show(bi('Switch after restart?','重启后切换？'),'<section class="path163">'+esc(title)+'</section><footer>'+backVault()+btn('switchCopy:'+name,bi('Confirm switch','确认切换'),'Check','primary')+'</footer>')
 if(locked)$('#modal header button').hidden=true
}
Object.assign(actions,{vault,backupCopy,previewBackup:()=>previewBackup(),previewPrevious:()=>previewBackup(true),otherSpaces,chooseSpace,
 switchCopy:name=>vaultWork(async()=>afterSwitch(await call('switchCopy',{name}))),resumeForm})
function actionRecord(reason,next,removed){
 const {c,t,l}=currentClass()
 const r={reason,time:String(Date.now())}
 if(reason==='draft'&&paper&&!next.projects.some(p=>p.docs.some(d=>d.id===paper.id)))return {...r,id:paper.id,parent:project.id,name:paper.title||tr('Untitled draft')}
 if(reason==='remove'){
  const file=removed[0],e=getEntry(file.owner)
  return {...r,id:file.id,parent:e.id,name:e.title+' · '+e.files.find(f=>f.id===file.id).name}
 }
 if(!c||!t)return {}
 const item={...r,course:c.id,term:t.id,id:l.id,name:c.name+' · '+termTitle(t)}
 if(reason==='course')return {...item,name:c.name}
 if(reason==='session'||reason==='template')item.name+=' · '+sessionTitle(l)
 return reason==='draft'?{}:item
}
const recoveryKinds=()=>({draft:bi('Draft','文稿'),remove:'PDF',course:bi('Course','课程'),term:bi('Term','开课'),session:bi('Session','课次'),template:bi('Before replacement','替换前')})
async function trash(){
 const rows=await call('recycleList')
 const list=rows.filter(row=>{
  if(!Object.hasOwn(recoveryKinds(),row.reason)||state.recovered?.includes(row.key))return false
  if(row.reason==='remove')return !getEntry(row.parent)?.files.some(f=>f.id===row.id)
  if(row.reason==='draft')return !state.projects.some(p=>p.docs.some(d=>d.id===row.id))
  if(row.reason==='course')return !state.courses.some(c=>c.id===row.course)
  if(row.reason==='term')return !state.courses.some(c=>c.terms.some(t=>t.id===row.term))
  if(row.reason==='session')return !state.courses.some(c=>c.terms.some(t=>t.lessons.some(l=>l.id===row.id)))
  return true
 }).sort((a,b)=>+b.time- +a.time)
 show(bi('Recently deleted & replaced','最近删除与替换'),'<section class="vault163"><p>'+bi('Recover one item. Later drafts and unrelated records stay in place.','一次只找回选中的内容，保留之后新增的文稿和无关记录。')+'</p>'+
 (list.map((r,i)=>btn('reviewItem:'+i,recoveryKinds()[r.reason]+' · '+r.name+' · '+when(+r.time),'History','wide')).join('')||'<small>'+bi('No recoverable actions in this workspace.','此工作区暂无可还原的操作。')+'</small>')+'</section><footer>'+backVault()+'</footer>')
 actions.reviewItem=async i=>{
  const r=list[+i],old=JSON.parse(await call('recycleRead',{key:r.key}))
  const {next,files,focus}=restorePlan(r,old)
  const mark=rev
  show(bi('Review recovery','核对还原内容'),'<section><b>'+esc(r.name)+'</b><p>'+bi('Linked files to restore: ','需要一并还原的副本：')+files.length+'</p><p>'+bi('Keep newer work. If a required copy is missing, nothing will be committed.','保留后续工作。需要的副本不完整时，本次还原会停止。')+'</p></section><footer>'+btn('trash',bi('Back','返回'),'ArrowLeft')+btn('recoverOne',bi('Recover item','确认还原'),'History','primary')+'</footer>','',()=>{delete actions.recoverOne})
  actions.recoverOne=()=>exclusiveWrite(async()=>{
   assertTransfer(mark===rev,bi('Review again.','工作区已改变，请重新核对。'))
   await call('recycleCommit',{raw:JSON.stringify(next)})
   let rebuild=false
   for(const {owner,file} of files)try{await call('indexPdf',{project:owner,id:file.id,digest:file.digest})}catch{rebuild=true}
   closeDlg();start(JSON.stringify(next))
   if(focus?.entry)await focusEntry(getEntry(focus.entry))
   say(rebuild?bi('Recovered. Reindex the PDF in your library.','已还原。请在知识库重新索引 PDF。'):bi('Recovered. Later work retained.','已还原，后续工作已保留。'))
  })
 }
}
function restorePlan(r,old){
 const next=structuredClone(state),files=[]
 const ok=x=>assertTransfer(x,bi('The parent record changed, is closed, or already contains this item. Restore missing dependencies or reopen the term first.','所属记录缺失、已结课或内容已存在。请先还原所需资料或解锁对应学期。'))
 const get=(list,id)=>list?.find(x=>x.id===id)
 const addFile=(id,key)=>{
  const e=get(next.entries,id),src=get(get(old.entries,id)?.files,key)
  ok(e&&src)
  if(get(e.files,key)){ok(get(e.files,key).digest===src.digest);return}
  e.files.push(src);prepare(e);files.push({owner:id,file:src})
  for(const [k,d] of Object.entries(next.pageDrafts||{})){
   const parts=k.split(':').slice(-3)
   if(parts[0]===id&&parts[1]===key)delete d.detached
  }
  for(const n of next.entries)if(n.detachedPage?.entry===id&&n.detachedPage?.file===key&&!n.origin&&n.related===id){
   n.origin=n.detachedPage;delete n.detachedPage
  }
 }
 let focus
 if(r.reason==='draft'){
  const p=get(next.projects,r.parent),doc=get(get(old.projects,r.parent)?.docs,r.id)
  ok(p&&doc&&!get(p.docs,r.id))
  for(const v of [doc,...doc.versions])for(const op of v.ops){
   const key=op.insert?.source13
   if(!key)continue
   const ref=v.refs[key];ok(ref)
   if(ref.entry){ok(get(next.entries,ref.entry));if(ref.file)addFile(ref.entry,ref.file)}
   else ok(get(p.items,ref.id))
  }
  p.docs.unshift(doc);p.active=doc.id;next.active=p.id;next.inTeaching=false
 }else if(r.reason==='remove'){
  ok(!get(get(next.entries,r.parent)?.files,r.id));addFile(r.parent,r.id);focus={entry:r.parent}
 }else{
  const source=get(old.courses,r.course),saved=get(source?.terms,r.term)
  let c=get(next.courses,r.course),t=get(c?.terms,r.term)
  ok(source&&saved)
  if(r.reason==='course'){
   ok(!c);c=source;t=saved;next.courses.unshift(c)
   for(const term of c.terms)for(const a of term.links)if(!get(next.entries,a.entry)){
    const e=get(old.entries,a.entry);ok(e?.demoCourse===c.id&&!e.files.length);next.entries.push(e)
   }
  }else if(r.reason==='term'){
   ok(c&&!t&&!c.terms.some(x=>courseKey(x.name)===courseKey(saved.name)&&courseKey(x.group)===courseKey(saved.group)))
   c.terms.unshift(saved);t=saved
  }else if(r.reason==='session'){
   const row=get(saved.lessons,r.id)
   ok(t&&!t.closed&&row&&!get(t.lessons,r.id)&&row.week<=t.weeks)
   t.lessons.push(row);t.lessons.sort((a,b)=>a.week-b.week||Number(a.extra)-Number(b.extra))
   ok(!conflicts16(t,row.id))
   t.links.push(...saved.links.filter(a=>a.lesson===r.id))
  }else if(r.reason==='template'){
   ok(t)
   // Restore pre-replacement text as a separate entry; never overwrite later edits.
   const src=r.kind==='outline'?saved.outline:get(saved.lessons,r.id)
   ok(src)
   const labels=r.kind==='outline'?outlineFields():planFields()
   const body=Object.keys(labels).map(k=>src[k]?labels[k]+'\n'+src[k]:'').filter(Boolean)
   if(r.kind==='outline')body.push(...saved.weights.map(w=>w.label+' '+w.weight+'%'))
   const e=prepare({...newEntry('teaching',r.name+bi(' · recovered',' · 恢复副本')),body:body.join('\n\n')})
   next.entries.unshift(e);focus={entry:e.id}
  }else ok(false)
  if(!focus){next.inTeaching=true;next.classView={course:c.id,term:t.id,lesson:r.id,tab:'calendar'}}
 }
 ok(checkCourseData(next.courses))
 ;(next.recovered??=[]).push(r.key)
 return {next,files,focus}
}
actions.trash=trash
async function emergencyCopy(){
 const text=teachingOn?JSON.stringify({course:currentClass().c,unfinished:state.teachingDrafts},null,2):
   paper?plain(paper.ops):JSON.stringify({entries:pendingEntries(),notes:state.pageDrafts},null,2)
 if(await call('export',{ext:'txt',title:bi('Emergency copy','未保存内容_应急副本'),body:base64(text)}))
  say(bi('Saved separately. Retry the workspace save.','内容已另存，请继续重试工作区保存。'))
}
actions.emergencyCopy=emergencyCopy
