// A preview is a candidate, not a mutation. Keep the live editor and the original workspace
// intact until native file verification, the safety snapshot and SQLite commit all succeed.
const validUUID=x=>typeof x==='string'&&/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(x)
const legacyNames={'Workspace':'V1.6.1 / V1.6.2 (Workspace)','Beta-15':'v1.5.4-beta.1 (Beta-15)','Preview-16':'V1.6.0 (Preview-16)','Preview-15':'V1.5.x (Preview-15)','Independent-14':'V1.4 (Independent-14)'}
const validFileID=x=>typeof x==='string'&&validUUID(x.split('.')[0])&&/^[A-F0-9-]{36}\.[a-z0-9]+$/.test(x)
function documentUses(doc,match){
 return doc.ops.some(op=>op.insert?.source13&&match(doc.refs?.[op.insert.source13]))
}
function citedInRecord(doc,match){
 return documentUses(doc,match)||(doc.versions||[]).some(v=>documentUses(v,match))
}
function assertTransfer(ok,message){
 if(!ok)throw Error(message||bi('The old workspace is incomplete or invalid. Check its backup before retrying.','旧工作区记录不完整或格式不符。请检查旧版备份后重试。'))
}
function sameRecord(a,b,omit=[]){
 const clean=o=>Object.fromEntries(Object.entries(o).filter(([k])=>!omit.includes(k)))
 return metadataKey(clean(a))===metadataKey(clean(b))
}
function identicalEntry(e,local){
 return sameRecord(e,local,['updated','search','files'])&&e.files.length===local.files.length&&
  e.files.every(f=>local.files.some(x=>x.id===f.id&&x.digest===f.digest))
}
function transferPlan(input){
 const source=JSON.parse(input.raw),older=input.kind==='v14'
 assertTransfer(source&&Array.isArray(source.projects))
 if(older){
  assertTransfer(!source.schema||source.schema==='confield14')
  source.entries=[];source.courses=[]
 }else assertTransfer(['confield15','confield16'].includes(source.schema)&&Array.isArray(source.entries)&&checkCourseData(source.courses||[]))
 const next=structuredClone(state),files=[],reindex=[],renumbered=[]
 const totals={entries:0,projects:0,docs:0,items:0,courses:0,pins:0,notes:0,pending:0,positions:0,skipped:0}
 const entries=new Map(next.entries.map(e=>[e.id,e]))
 const docIDs=new Map(next.projects.flatMap(p=>p.docs.map(d=>[d.id,p.id])))
 const repeat=bi('Different data has the same ID. Nothing was merged. Resolve the conflict in the original first: ','同一编号的内容不同，未合并。请先核对原工作区：')
 const conflict=(ok,name)=>assertTransfer(ok,repeat+name)
 const unique=list=>new Set(list.map(x=>x.id)).size===list.length
 const personal=next.projects.find(p=>p.personal)
 const oldGroup=source.projects.find(p=>p.personal)
 const isGroup=x=>x===oldGroup?.id||x===personal?.id
 const scopeOf=k=>isGroup(k)?'personal':k
 const attachmentIDs=new Map(next.entries.flatMap(e=>e.files.map(f=>[f.id,e.id])))
 const copy=(f,source,owner)=>{
  assertTransfer(validFileID(f.id)&&typeof f.digest==='string'&&f.digest.length>0)
  files.push({source,owner,id:f.id,digest:f.digest})
 }
 assertTransfer(unique(source.entries)&&unique(source.projects)&&source.projects.filter(p=>p.personal).length<=1)
 for(const e of source.entries){
  assertTransfer(validUUID(e.id)&&Object.hasOwn(kindNames(),e.kind)&&typeof e.title==='string'&&Array.isArray(e.files)&&unique(e.files))
  if(e.kind==='reference')assertTransfer(e.csl&&typeof e.csl==='object')
  const local=entries.get(e.id)
  if(local){
   conflict(identicalEntry(e,local),e.title)
   totals.skipped++
  }else{
   next.entries.push(prepare(e));entries.set(e.id,e);totals.entries++
  }
  for(const f of e.files){
   conflict(!attachmentIDs.has(f.id)||attachmentIDs.get(f.id)===e.id,e.title)
   copy(f,e.id,e.id);attachmentIDs.set(f.id,e.id)
   if(!local){
    delete f.index;f.status=bi('Reindex required','待重新索引')
    reindex.push({entry:e,file:f})
   }
  }
 }
 const validEntryRef=r=>{
  const entry=entries.get(r?.entry)
  return !!entry&&(!r.file||entry.files.some(f=>f.id===r.file))
 }
 for(const e of source.entries){
  if(e.related)assertTransfer(entries.has(e.related))
  if(e.origin)assertTransfer(validEntryRef(e.origin),bi('Cannot locate a page note attachment: ','页笔记找不到对应附件：')+e.title)
 }
 for(const p of source.projects){
  assertTransfer(validUUID(p.id)&&!entries.has(p.id)&&Array.isArray(p.docs)&&Array.isArray(p.items)&&unique(p.items)&&unique(p.docs))
  const known=next.projects.find(x=>x.id===p.id)
  conflict(!known||!!p.personal===!!known.personal,p.name)
  let dest=p.personal?personal:known
  if(!dest){
   dest={...p,items:[],docs:[],pins:[],templates:p.templates||[],favorites:p.favorites||[]}
   next.projects.push(dest);totals.projects++
  }else{
   if(!p.personal)conflict(courseKey(p.name)===courseKey(dest.name),p.name)
   if(p.pendingNote){
    conflict(!dest.pendingNote||sameRecord(dest.pendingNote,p.pendingNote),bi('Field note','田野笔记'))
    dest.pendingNote=p.pendingNote
   }
   for(const template of p.templates||[]){
    const old=dest.templates.find(x=>x.id===template.id)
    if(old)conflict(sameRecord(old,template),template.title)
    else dest.templates.push(template)
   }
   dest.favorites=[...new Set([...(dest.favorites||[]),...(p.favorites||[])])]
  }
  const codes=new Set(dest.items.map(x=>x.code))
  for(const item of p.items){
   assertTransfer(item&&Object.hasOwn(types,item.kind)&&Array.isArray(item.marks)&&typeof item.name==='string')
   if(item.size||item.digest)copy(item,p.id,dest.id)
   else assertTransfer(validUUID(item.id)&&typeof item.text==='string')
   const old=dest.items.find(x=>x.id===item.id)
   if(old){
    conflict(sameRecord(item,old,['code']),item.name);totals.skipped++;continue
   }
   if(!item.code||codes.has(item.code)){
    let n=dest.items.length+1
    while(codes.has('M'+number(n,3)))n++
    const updated='M'+number(n,3)
    renumbered.push([item.name,item.code,updated])
    item.code=updated
   }
   codes.add(item.code);dest.items.push(item);totals.items++
  }
  const ids=new Set(dest.items.map(i=>i.id))
  for(const id of p.pins||[]){
   assertTransfer(entries.has(id))
   dest.pins??=[]
   if(!dest.pins.includes(id)){dest.pins.push(id);totals.pins++}
  }
  for(const doc of p.docs){
   assertTransfer(validUUID(doc.id))
   if(older){
    doc.ops??=asDelta((doc.text||'')+'\n').ops
    doc.refs??={};doc.versions??=[];doc.cursor??=0;doc.question??=''
   }
   assertTransfer(Array.isArray(doc.versions)&&Array.isArray(doc.ops)&&doc.refs)
   for(const version of [doc,...doc.versions]){
    assertTransfer(Array.isArray(version.ops)&&version.refs)
    for(const op of version.ops){
     if(typeof op.insert==='string')continue
     const slot=op.insert?.source13,r=slot&&version.refs[slot]
     assertTransfer(r&&(r.entry?entries.get(r.entry)?.csl&&validEntryRef(r):ids.has(r.id)),
      bi('Unresolved citation in draft or version: ','文稿或历史版本有未能关联的引文：')+doc.title)
    }
   }
   conflict(!docIDs.has(doc.id)||docIDs.get(doc.id)===dest.id,doc.title)
   const old=dest.docs.find(x=>x.id===doc.id)
   if(old){conflict(sameRecord(old,doc,['updated','cursor']),doc.title);totals.skipped++;continue}
   docIDs.set(doc.id,dest.id);dest.docs.push(doc);totals.docs++
  }
  if(!dest.docs.length&&!dest.personal)dest.docs.push(fresh())
 }
 for(const c of source.courses||[]){
  const old=next.courses.find(x=>x.id===c.id)
  if(old){conflict(sameRecord(c,old),c.name);totals.skipped++;continue}
  for(const t of c.terms)assertTransfer(t.links.every(a=>entries.has(a.entry)))
  next.courses.push(c);totals.courses++
 }
 assertTransfer(checkCourseData(next.courses))
 for(const [key,value] of Object.entries(source.pendingEntries||{})){
  assertTransfer(validUUID(key)&&value.id===key&&Object.hasOwn(kindNames(),value.kind)&&value.values)
  next.pendingEntries??={}
  const prior=next.pendingEntries[key]
  if(prior)conflict(sameRecord(value,prior),bi('Unfiled entry','未提交条目'))
  else{next.pendingEntries[key]=value;totals.pending++}
 }
 const validScope=k=>k==='personal'||next.projects.some(x=>x.id===k)
 for(const [key,value] of Object.entries(source.pageDrafts||{})){
  const parts=key.split(':')
  assertTransfer(parts.length===3||parts.length===4)
  if(parts.length===4){parts[0]=scopeOf(parts[0]);assertTransfer(validScope(parts[0]))}
  const [id,file,page]=parts.slice(-3)
  assertTransfer(validUUID(id)&&entries.has(id)&&(!file||validFileID(file))&&(!page||/^\d+$/.test(page))&&typeof value.text==='string')
  if(!validEntryRef({entry:id,file}))value.detached=true
  next.pageDrafts??={}
  const k=parts.join(':'),old=next.pageDrafts[k]
  if(old)conflict(sameRecord(value,old,['updated']),bi('Page note: ','页笔记：')+entries.get(id).title)
  else{next.pageDrafts[k]=value;totals.notes++}
 }
 for(const [rawScope,positions] of Object.entries(source.readingPositions||{})){
  const scope=scopeOf(rawScope)
  assertTransfer(validScope(scope))
  next.readingPositions??={}
  const dest=next.readingPositions[scope]??={}
  for(const [id,v] of Object.entries(positions)){
   if(!validUUID(id)||!validEntryRef({entry:id,file:v.file})){totals.skipped++;continue}
   if(!dest[id]||v.time>dest[id].time){dest[id]=v;totals.positions++}
  }
 }
 assertTransfer(new TextEncoder().encode(JSON.stringify(next)).byteLength<48000000,bi('Merged workspace exceeds the save limit. Import a smaller selection.','合并后超出工作区保存上限，请改为分批导入题录。'))
 return {next,totals,files,reindex,renumbered}
}
function transferSummary(plan){
 const m=plan.totals
 const rows=[[bi('New library records','新增条目'),m.entries],[bi('New drafts','新增文稿'),m.docs],[bi('Sources','新增材料'),m.items],
 [bi('New projects / draft groups','新增项目或文稿组'),m.projects],
 [bi('New pins','新增固定关联'),m.pins],[bi('Courses','新增课程'),m.courses],[bi('Unfiled entries','条目草稿'),m.pending],
 [bi('Page drafts','页笔记草稿'),m.notes],[bi('Reading positions','阅读位置'),m.positions],[bi('Already present / skipped','已存在或跳过'),m.skipped]]
 return '<dl class="counts162">'+rows.map(([k,n])=>'<div><dt>'+k+'</dt><dd>'+n+'</dd></div>').join('')+'</dl>'+
 (plan.renumbered.length?'<details open><summary>'+bi('Renumbered sources','材料重编号')+'</summary>'+plan.renumbered.map(([label,from,to])=>'<p>'+esc(label+' · '+from+' → '+to)+'</p>').join('')+'</details>':'')
}
async function exclusiveWrite(work){
 if(importing||locked)return
 importing=true
 const controls=$$('#modal button,#modal input,#modal select')
 const disabled=controls.map(b=>b.disabled)
 controls.forEach(b=>b.disabled=true)
 try{
  if(!await flush())return
  capture()
  return await work()
 }finally{
  importing=false
  controls.forEach((b,i)=>b.disabled=disabled[i])
 }
}
function backupNotice(){
 return '<p class="notice162">'+bi('A local database snapshot is created before changes. Back up the entire workspace separately.','操作前会在 Backups 中保存数据库快照。请另行备份整个工作区。')+'</p>'
}
async function runLegacyImport(name){
 if(!Object.hasOwn(legacyNames,name))return
 await exclusiveWrite(async()=>{
  const source=await call('importLegacy',{name})
  const review=reviewMigration(source)
  let plan=review.build(new Set(),new Set())
  const mark=rev
  show(bi('Review workspace merge','核对旧工作区合并'),'<section><b>'+esc(legacyNames[name])+'</b><div id="summary164"></div>'+review.html+'<div id="exclusions164"></div>'+backupNotice()+
    '<small>'+bi('Older entry revision history and application preferences are not merged.','不迁入旧库的条目修订历史和应用偏好。')+'</small></section>'+
    '<footer>'+btn('openLegacyImport',bi('Back','返回'),'ArrowLeft')+btn('commitLegacy',bi('Verify and merge','核验并合并'),'Database','primary')+'</footer>','large review162',()=>{delete actions.commitLegacy})
  const update=(initial=false)=>{
   const allow=new Set($$('[data-duplicate164]:checked').map(x=>x.dataset.duplicate164))
   const selected=new Set($$('[data-field164]:checked').map(x=>x.dataset.field164))
   if(!initial)plan=review.build(allow,selected)
   $('#summary164').innerHTML=transferSummary(plan)+'<p>'+bi('Files to verify: ','待核验文件：')+plan.files.length+bi('. Existing records will not be overwritten.','。已有记录不覆盖。')+'</p>'
   $('#exclusions164').innerHTML=migrationExceptions(plan)
  }
  update(true)
  $('#modal section').onchange=e=>{
   if(!e.target.matches('[data-duplicate164],[data-field164]'))return
   try{update();$('#warning').hidden=true}catch(error){plan=null;fail(error.message)}
  }
  actions.commitLegacy=()=>exclusiveWrite(async()=>{
   if(!plan||plan.omitted.length&&!$('#acceptSkip164')?.checked)throw Error(bi('Confirm which records will stay in the old folder.','请先确认下方列出的暂不迁移内容。'))
   if(mark!==rev||!modal.classList.contains('review162'))throw Error(bi('The workspace changed. Refresh the preview.','工作区已变化，请重新预览。'))
   $('#modal section').insertAdjacentHTML('beforeend','<p id="mergeProgress" role="status">'+bi('Checking copies and saving…','正在校验文件并保存…')+'</p>')
   const result=await call('commitLegacy',{name,token:source.token,raw:JSON.stringify(plan.next),files:plan.files}).finally(()=>$('#mergeProgress')?.remove())
   const pid=project?.id,did=paper?.id
   state=plan.next
   project=state.projects.find(p=>p.id===pid)
   paper=project?.docs.find(d=>d.id===did)
   let failures=0
   for(const {entry,file} of plan.reindex){
    try{
     const info=await call('indexPdf',{project:entry.id,id:file.id,digest:file.digest})
     file.index=info
     file.status=info.text?info.text+' / '+info.total+bi(' pages with text',' 页有文本'):bi('No text layer','没有文字层')
    }catch{failures++}
   }
   if(plan.reindex.length){changed(false);await flush()}
   nav();if(!project)renderHome(viewingArchive)
   const warning=failures||saveFailed?'<p class="warn16">'+bi('Review the PDF index status in the library. Reindex incomplete files.','请回到知识库核对 PDF 索引状态，对未完成的附件重新索引。')+'</p>':''
   show(bi('Merge complete','合并完成'),'<section>'+transferSummary(plan)+migrationExceptions(plan,true)+'<p>'+bi('Verified files: ','已核验文件：')+plan.files.length+bi(' · Copied: ',' · 新增副本：')+result.copied+'</p>'+warning+
    '<small>'+bi('Database snapshot: ','数据库快照：')+esc(result.backup)+'</small></section><footer>'+btn('close',bi('Done','完成'),'Check')+btn('catalog:all',bi('View library','查看知识库'),'LibraryBig','primary')+'</footer>','large')
  })
 })
}
Object.assign(actions,{runLegacyImport,
 async openLegacyImport(){
  const found=await call('legacyWorkspaces')
  show(bi('Import a local workspace','导入旧工作区'),'<section><p>'+bi('Quit the old app. Review a read-only copy before committing.','先退出旧版。选择工作区可预览合并内容，确认后才会写入。')+'</p>'+
   (found.length?found.map(w=>btn('runLegacyImport:'+w.id,legacyNames[w.id],'Database','wide')).join(''):'<p>'+bi('No older local workspaces were found.','未检测到可导入的旧工作区。')+'</p>')+'</section>')
 }
})

// Delete against a proposed snapshot. A failed backup or transaction must not
// make a later autosave replay an uncommitted deletion from live memory.
async function protectedChange(reason,propose,apply){
 return exclusiveWrite(async()=>{
  const {next,removed=[],record=actionRecord(reason,next,removed)}=propose()
  const backup=await call('protectedSave',{reason,raw:JSON.stringify(next),removed,record})
  await apply(next)
  return backup
 })
}
function draftKeysFor(id,file){
 return Object.keys(state.pageDrafts||{}).filter(k=>{
  const [entry,key]=k.split(':').slice(-3)
  return entry===id&&(!file||file===key)
 })
}
function attachmentUse(id,file){
 const used=r=>r?.entry===id&&r.file===file
 const docs=state.projects.flatMap(p=>p.docs)
 const current=docs.filter(d=>documentUses(d,used))
 const past=docs.flatMap(d=>(d.versions||[]).filter(v=>documentUses(v,used)))
 const notes=state.entries.filter(e=>used(e.origin))
 const keys=draftKeysFor(id,file)
 return {current,past,notes,keys,blocked:!!(current.length||past.length)}
}
function askRemoveAttach15(id,key){
 const e=getEntry(id),f=e?.files.find(x=>x.id===key)
 if(!f)return
 const {current,past,notes,keys,blocked}=attachmentUse(id,key)
 const counts=[[bi('Citing drafts','正文引用文稿'),current.length],[bi('Citing versions','历史引用版本'),past.length],
  [bi('Saved page notes','已存页笔记'),notes.length],[bi('Unfinished notes','未完成草稿'),keys.length]]
 const impact=blocked?bi('This PDF is still cited. Keep it to protect the draft and its history.','当前文稿或历史版本仍引用这份 PDF，暂不能移除。'):
  bi('Remove only the PDF and its index. Saved notes will become text notes. Drafts stay in their original reading scope. A backup includes this file. This clears editor undo/redo.','只移除 PDF 和索引。已存页笔记转为文字笔记，未完成草稿留在原阅读范围。快照另存此文件，编辑器的撤销与重做记录会清空。')
 show(bi('Check attachment use','核对 PDF 使用情况'),'<section><b>'+esc(f.name)+'</b><div class="usage162">'+counts.map(([k,v])=>'<p>'+k+'<b>'+v+'</b></p>').join('')+'</div>'+
  '<p class="notice162">'+impact+'</p>'+[...new Set([...current,...past].map(x=>x.title||tr('Untitled draft')))].map(x=>'<small>'+esc(x)+'</small>').join('')+
 '</section><footer>'+btn('related15:'+id,bi('Keep PDF','保留 PDF'),'ArrowLeft')+(blocked?'':btn('confirmRemoveAttach15:'+id+':'+key,bi('Keep text and remove PDF','保留文字并移除 PDF'),'Trash2','danger16'))+'</footer>')
}
async function confirmRemoveAttach15(id,key){
 const e=getEntry(id),f=e?.files.find(x=>x.id===key)
 if(!f)return
 if(attachmentUse(id,key).blocked)return askRemoveAttach15(id,key)
 await protectedChange('remove',()=>{
  const {blocked,keys}=attachmentUse(id,key)
  if(blocked)throw Error(bi('This PDF is cited. Keep the attachment.','有引文使用该 PDF，请保留附件。'))
  const next=structuredClone(state)
  for(const n of next.entries){
   if(n.id===id){
    n.files=n.files.filter(file=>file.id!==key);n.updated=Date.now();prepare(n)
   }else if(n.origin?.entry===id&&n.origin.file===key){
    n.detachedPage=n.origin;delete n.origin;n.updated=Date.now();prepare(n)
   }
  }
  for(const k of keys)next.pageDrafts[k].detached=true
  for(const scope of Object.values(next.readingPositions||{}))if(scope[id]?.file===key)delete scope[id]
  return {next,removed:[{owner:id,id:key,digest:f.digest}]}
 },async next=>{
  // An editor redo operation can otherwise reinsert a citation whose attachment was removed.
  if(paper&&editor){editor.history.clear();toolbarState()}
  Object.assign(e,next.entries.find(x=>x.id===id))
  state.entries=next.entries.map(x=>x.id===id?e:x)
  state.readingPositions=next.readingPositions;state.pageDrafts=next.pageDrafts
  await focusEntry(e)
  say(bi('PDF removed. Note text preserved.','已移除 PDF，笔记文字已保留。'))
 })
}
function detachedDraft(buffer){
 const entry=getEntry(buffer.id)
 const loc=[entry.title,buffer.physical?'PDF '+buffer.physical:'',buffer.printed?bi('Printed p. ','印刷页 ')+buffer.printed:''].filter(Boolean).join(' · ')
 show(bi('Draft from a removed PDF','已移除 PDF 的笔记草稿'),'<section><small>'+esc(loc)+'</small><p>'+bi('Keep this draft here or save a text note to your shared library.','可将草稿留在此处，或另存为共享知识库的文字笔记。')+'</p><p class="note15">'+esc(buffer.text)+'</p></section><footer>'+
  btn('close',bi('Keep draft','保留草稿'),'X')+btn('fileRecovered',bi('Save to library','存为知识笔记'),'NotebookPen','primary')+'</footer>')
 actions.fileRecovered=()=>protectedChange('draft',()=>{
  const next=structuredClone(state),d=next.pageDrafts[buffer.key]
  if(!d?.detached)throw Error(bi('Reopen the draft.','请重新打开草稿。'))
  const n=prepare({...newEntry('note',d.text.slice(0,50)),related:entry.id,body:d.text,
   detachedPage:{entry:entry.id,physical:buffer.physical,printed:d.printed||'',excerpt:d.excerpt||false}})
  next.entries.unshift(n);delete next.pageDrafts[buffer.key]
  return {next}
 },async next=>{
  state.entries=next.entries;state.pageDrafts=next.pageDrafts;await focusEntry(next.entries[0])
 })
}
function sampleStamp(e){
 const {demoBaseline,...record}=e
 return metadataKey(record)
}
function safeDemoEntries(course){
 const candidates=state.entries.filter(e=>e.demoCourse===course.id&&e.demoBaseline===sampleStamp(e)&&!e.files.length)
 return candidates.filter(e=>{
  const id=e.id
  if(state.pendingEntries?.[id]||draftKeysFor(id).length||Object.values(state.readingPositions||{}).some(p=>p[id]))return false
  if(Object.values(state.pendingEntries||{}).some(d=>d.values?.relation15===id))return false
  if(state.entries.some(x=>x.related===id||x.origin?.entry===id||x.detachedPage?.entry===id))return false
  if(state.courses.some(c=>c!==course&&c.terms.some(t=>t.links.some(a=>a.entry===id))))return false
  return !state.projects.some(p=>p.pins?.includes(id)||p.docs.some(doc=>citedInRecord(doc,r=>r?.entry===id)))
 })
}
Object.assign(actions,{askRemoveAttach15,confirmRemoveAttach15})
function migrationExceptions(plan,done=false){
 const summary=plan.selected.length?'<p>'+bi('Profile fields selected: ','已选档案字段：')+esc(plan.selected.join(' · '))+'</p>':''
 if(!plan.omitted.length)return summary
 return summary+'<details open class="notice162"><summary>'+bi('Left in the old folder: ','留在原库：')+plan.omitted.length+'</summary><ul>'+plan.omitted.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></details>'+
  (done?'':'<label class="check16"><input type="checkbox" id="acceptSkip164"><span>'+bi('Skip these records and their dependencies. Merge only the independent items.','我已核对，跳过以上记录及其关联，只合并其余独立内容。')+'</span></label>')
}
function reviewMigration(input){
 const src=JSON.parse(input.raw)
 assertTransfer(src&&Array.isArray(src.projects))
 const entries=input.kind==='v14'?[]:src.entries
 assertTransfer(Array.isArray(entries)&&new Set(entries.map(e=>e.id)).size===entries.length)
 const labels={name:bi('Name','姓名'),department:bi('Department','院系'),institution:bi('Institution','学校／单位'),position:bi('Position','职称'),interests:bi('Interests','研究方向')}
 const profiles=Object.keys(labels).map(k=>'teacher.'+k).filter(k=>typeof src.profile?.[k]?.value==='string'&&src.profile[k].value)
 const fieldName=k=>labels[k.slice(8)]
 const conflicts=new Map(),duplicates=[]
 for(const e of entries){
  assertTransfer(validUUID(e.id)&&Array.isArray(e.files)&&typeof e.title==='string')
  const existing=getEntry(e.id)
  if(existing&&!identicalEntry(e,existing)){
   conflicts.set(e.id,bi('Same ID · old / current: ','同一编号有差异 · 原库 / 当前：')+e.title+' / '+existing.title)
  }else if(!existing&&e.csl){
   const other=duplicate(e)
   if(other)duplicates.push([e,other])
  }
 }
 const html='<div class="review164">'+
  (profiles.length?'<h3>'+bi('Profile · opt in separately','教师档案 · 逐项选择，默认不迁入')+'</h3>'+profiles.map(k=>{
   const has=!!state.profile?.[k]?.value
   return '<label class="check16"><input type="checkbox" data-field164="'+k+'" '+(has?'disabled':'')+'><span>'+fieldName(k)+' · '+esc(src.profile[k].value)+(has?bi(' · keep current: ',' · 保留现值：')+esc(state.profile[k].value):'')+'</span></label>'
  }).join(''):'')+
  (duplicates.length?'<h3>'+bi('Possible duplicates · select to keep separately','疑似重复 · 勾选才另存一条')+'</h3>'+duplicates.map(([e,other])=>
   '<label class="check16"><input type="checkbox" data-duplicate164="'+e.id+'"><span>'+esc(e.title+' · '+recordLabel(e))+'<br>'+bi('Current: ','当前：')+esc(other.title+' · '+recordLabel(other))+'</span></label>').join(''):'')+'</div>'
 function build(allow,selected){
  const source=structuredClone(src),blocked=new Set(conflicts.keys()),omitted=[...conflicts.values()]
  const skip=(key,label)=>{blocked.add(key);omitted.push(label)}
  for(const [e] of duplicates)if(!allow.has(e.id))skip(e.id,bi('Possible duplicate: ','疑似重复：')+e.title)
  if(input.kind!=='v14'){
   // Never silently redirect an old citation to a different local edition.
   let grew=true
   while(grew){
    grew=false
    for(const e of source.entries)if(!blocked.has(e.id)&&[e.related,e.origin?.entry,e.detachedPage?.entry].some(id=>blocked.has(id))){
     skip(e.id,bi('Related entry: ','关联条目：')+e.title);grew=true
    }
   }
   source.entries=source.entries.filter(e=>!blocked.has(e.id))
   const usedDocs=new Map(state.projects.flatMap(p=>p.docs.map(d=>[d.id,d])))
   source.projects=source.projects.filter(p=>{
    const local=p.personal?writingShelf():state.projects.find(x=>x.id===p.id)
    const changed=local&&(!p.personal&&courseKey(local.name)!==courseKey(p.name)||p.items.some(x=>local.items.some(v=>x.id===v.id&&!sameRecord(x,v,['code'])))||p.pendingNote&&local.pendingNote&&!sameRecord(local.pendingNote,p.pendingNote))
    const excluded=changed||p.pins?.some(id=>blocked.has(id))||p.docs.some(d=>citedInRecord(d,r=>blocked.has(r?.entry))||usedDocs.has(d.id)&&!sameRecord(d,usedDocs.get(d.id),['updated','cursor']))
    if(excluded)skip(p.id,bi('Entire project or writing group: ','整个项目或文稿组：')+workspaceName(p)+' · '+p.docs.length+bi(' drafts',' 篇文稿'))
    return !excluded
   })
   if(source.courses)source.courses=source.courses.filter(c=>{
    const old=state.courses.find(x=>x.id===c.id)
    const excluded=old&&!sameRecord(c,old)||c.terms.some(t=>t.links.some(a=>blocked.has(a.entry)))
    if(excluded)skip(c.id,bi('Course: ','课程：')+c.name)
    return !excluded
   })
   for(const [id,p] of Object.entries(source.pendingEntries||{})){
    if(blocked.has(id)||blocked.has(p.values?.relation15)||state.pendingEntries?.[id]&&!sameRecord(p,state.pendingEntries[id])){
     delete source.pendingEntries[id];omitted.push(bi('Entry draft: ','条目草稿：')+(p.values?.entryTitle||p.kind))
    }
   }
   for(const [k,v] of Object.entries(source.pageDrafts||{})){
    const parts=k.split(':')
    if(blocked.has(parts.at(-3))||parts.length===4&&blocked.has(parts[0])||state.pageDrafts?.[k]&&!sameRecord(v,state.pageDrafts[k],['updated'])){
     delete source.pageDrafts[k];omitted.push(bi('Page draft: ','页笔记草稿：')+(v.text||'').slice(0,24))
    }
   }
   for(const [k,positions] of Object.entries(source.readingPositions||{})){
    if(blocked.has(k)){delete source.readingPositions[k];continue}
    for(const id of Object.keys(positions))if(blocked.has(id))delete positions[id]
   }
  }
  const plan=transferPlan({...input,raw:JSON.stringify(source)})
  plan.omitted=omitted;plan.selected=[]
  for(const k of profiles)if(selected.has(k)&&!state.profile?.[k]?.value){
   plan.next.profile??={}
   plan.next.profile[k]={value:src.profile[k].value,confirmed:Date.now(),source:'manual'}
   plan.selected.push(fieldName(k))
  }
  return plan
 }
 return {html,build}
}
