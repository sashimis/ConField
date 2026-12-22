const writingShelf=()=>state.projects.find(p=>p.personal)
modal.addEventListener('close',()=>{
 if(!state||project||modal.open||!$('#reader').hidden||locked)return
 if(teachingOn){if(modal.classList.contains('kb'))renderTeaching();return}
 const initial=$('#first')?.value
 renderHome(viewingArchive)
 if($('#first'))$('#first').value=initial||''
})
const workspaceName=p=>p.personal?bi('Independent drafts','独立文稿'):p.name
const personalShelf=()=>({id:uid(),personal:true,name:'',docs:[],items:[],pins:[],favorites:[],templates:[],updated:Date.now()})
function makePersonal(title=''){
 // Keep independent drafts in the existing draft store, without requiring a named project.
 let shelf=writingShelf()
 const doc=fresh(title.trim()||bi('Draft ','文稿 ')+((shelf?.docs.length||0)+1))
 if(!shelf){
  shelf=personalShelf()
  state.projects.push(shelf)
 }
 shelf.docs.unshift(doc);shelf.updated=Date.now()
 enter(shelf,doc);changed(false)
}
function recentReading(){
 return Object.values(state.readingPositions?.[readingScope()]||{}).filter(x=>{
  const e=getEntry(x.id)
  return e&&!e.archived&&(!x.file||e.files.some(f=>f.id===x.file))
 }).sort((a,b)=>b.time-a.time)
}
function recordPosition(s){
 if(!s.ready||reading!==s||!getEntry(s.id)||!s.file&&!getEntry(s.id).csl)return
 state.readingPositions??={}
 const positions=state.readingPositions[s.scope]??={}
 positions[s.id]={id:s.id,file:s.file,physical:s.physical,total:s.total||null,time:Date.now()}
 changed(false)
}
function homeRow(action,icon,title,sub){
 return '<button class="deskItem" data-a="'+action+'">'+ico(icon)+'<span><b>'+esc(title)+'</b><small>'+esc(sub)+'</small></span>'+ico('ChevronRight',15)+'</button>'
}
function recentItems(){
 return recentReading().map(s=>{
  const e=getEntry(s.id)
  return homeRow('readEntry:'+s.id,glyph(e.kind),e.title,[s.physical?'PDF '+s.physical+' / '+(s.total||'?'):'',recordLabel(e)||kindNames()[e.kind]].filter(Boolean).join(' · '))
 })
}
function personalHome(){
 const area=$('.homeBody'),start=$('.start')
 const docs=(writingShelf()?.docs||[]).slice().sort((a,b)=>b.updated-a.updated)
 const items=recentItems()
 const recent=state.entries.filter(e=>!e.archived).sort((a,b)=>b.updated-a.updated)
 const newNotes=recent.filter(e=>!e.csl).slice(0,3)
 const content=(title,body)=>'<section class="deskSection"><h2>'+title+'</h2>'+body+'</section>'
 const quick=btn('teaching',bi('Teaching','教学工作台'),'GraduationCap','tone16')+btn('catalog:reference',bi('Read','读文献'),'BookOpen')+btn('entry:note',bi('New note','记笔记'),'NotebookPen')+btn('newPersonal',bi('New draft','写文稿'),'FilePenLine','primary')
 let rows=items.slice(0,4)
 if(!rows.length)rows=recent.filter(e=>e.csl).slice(0,3).map(e=>homeRow('readEntry:'+e.id,'BookOpen',e.title,recordLabel(e)||kindNames()[e.kind]))
 if(items.length>4)rows.push(btn('recentList',bi('Reading history','全部阅读记录'),'History'))
 const read=rows.length?content(items.length?bi('Continue reading','继续阅读'):bi('Recently added','最近入库'),rows.join('')):''
 const nextMeetings=terms16().filter(x=>!x.t.closed).map(({c,t})=>({c,t,l:t.lessons.find(l=>l.status==='planned')})).filter(x=>x.l)
 const courses=nextMeetings.length?content(bi('Teaching · next planned','教学 · 下一课'),nextMeetings.slice(0,3).map(({c,t,l})=>homeRow('classUsage:'+c.id+':'+t.id+':'+l.id,'GraduationCap',c.name+' · '+sessionTitle(l),termTitle(t)+' · '+displayDay(t,l,true))).join('')):''
 const writing=docs.length?content(bi('Independent drafts','独立文稿'),docs.slice(0,5).map(d=>homeRow('personalDoc:'+d.id,'FileText',d.title||tr('Untitled draft'),when(d.updated))).join('')+(docs.length>5?btn('personalList',bi('All drafts','全部独立文稿'),'Files'):'')):''
 const notes=newNotes.length?content(bi('Latest notes','最近笔记'),newNotes.map(e=>homeRow('readEntry:'+e.id,glyph(e.kind),e.title,getEntry(e.related)?.title||recordLabel(e)||kindNames()[e.kind])).join('')):''
 const library='<div class="personalTop"><h1>'+bi('My desk','个人工作台')+'</h1><div class="row">'+quick+'</div></div>'
 const intro=!recent.length&&!docs.length?'<div class="firstReading">'+btn('chooseFiles',bi('Import PDFs or references','导入 PDF 或题录'),'FolderInput','pickFiles')+btn('catalog:all',bi('Browse library','浏览知识库'),'LibraryBig')+btn('openLegacyImport',bi('Import workspace','导入旧工作区'),'Database')+'</div>':''
 const header=area.querySelector('h1')
 const title=document.createElement('h2')
 title.textContent=header.textContent;header.replaceWith(title)
 const unfinished=formList()+pageRecovery()+recoveryList(false)
 area.insertAdjacentHTML('afterbegin',library+intro+(unfinished?'<div class="deskDrafts">'+unfinished+'</div>':'')+'<div class="personalColumns"><div>'+courses+read+notes+'</div><div>'+writing+'</div></div>')
 if(start){
  start.querySelector('.mark').remove()
  start.querySelector('h2').remove()
  start.querySelector('[data-a=create]').classList.remove('primary')
 }
}
function openDestination(text,ref,linked){
 const groups=state.projects.filter(p=>!p.archived&&p.docs.length)
 const options=groups.map(p=>'<optgroup label="'+esc(workspaceName(p))+'">'+p.docs.map(d=>'<option value="'+d.id+'">'+esc(d.title||tr('Untitled draft'))+'</option>').join('')+'</optgroup>').join('')
 show(bi('Choose a draft','写入哪篇文稿'),'<section><label>'+bi('Destination','目标文稿')+'<select id="writingTarget"><option value="new">'+bi('New independent draft','新建独立文稿')+'</option>'+options+'</select></label>'+
 field('draftName',tr('Draft title'),'',150)+'<p id="appendInfo" hidden>'+bi('Append at the end of the draft','追加到所选文稿末尾')+'</p>'+
 (text?'<p class="note15">'+esc(text)+'</p>':'')+'</section><footer>'+btn('close',bi('Cancel','取消'),'X')+btn('sendWriting',linked?bi('Choose page','选择页码'):bi('Insert','写入文稿'),'FilePenLine','primary')+'</footer>')
 $('#writingTarget').onchange=e=>{
  $('#draftName').parentElement.hidden=e.target.value!=='new'
  $('#appendInfo').hidden=e.target.value==='new'
 }
 actions.sendWriting=async()=>{
  const dest=$('#writingTarget').value
  const group=groups.find(p=>p.docs.some(d=>d.id===dest))
  const doc=group?.docs.find(d=>d.id===dest)
  if(dest!=='new'&&!doc)throw Error(bi('Choose another draft.','请选择另一篇文稿。'))
  if((doc?plain(doc.ops).length:0)+text.length+(ref||linked?1:0)>limit)throw Error(tr('This draft is full. Start a new draft.'))
  const name=$('#draftName').value
  if(doc)enter(group,doc)
  else makePersonal(name)
  place(editor.getLength()-1)
  if(linked)return locateEntry(linked,{},null,'',1,text)
  fromReader(text,ref)
  await flush()
 }
}
function readerCommands(e){
 const linked=getEntry(e.related)?.csl
 const plainNote=btn('writeMemo',linked?bi('Text only','只插入文字'):bi('Insert note','插入笔记'),'TextQuote',linked?'':'primary')
 return '<footer>'+btn('saveMemo',bi('Save note','保存笔记'),'NotebookPen')+
 (e.csl?btn('writeMemo',bi('Note + citation','笔记带引文'),'TextQuote')+btn('readCite',bi('Cite','引用'),'Quote','primary'):plainNote+
 (linked?btn('linkedNote',bi('Note + citation','笔记带引文'),'Quote','primary'):''))+'</footer>'
}
Object.assign(actions,{
 newPersonal(){makePersonal();$('#title').select()},
 personalDoc(id){
  const p=writingShelf(),doc=p?.docs.find(d=>d.id===id)
  if(doc){enter(p,doc);changed(false)}
 },
 personalList(){
  show(bi('Independent drafts','独立文稿'),'<section>'+writingShelf().docs.map(d=>homeRow('personalDoc:'+d.id,'FileText',d.title||tr('Untitled draft'),when(d.updated))).join('')+'</section>')
 },
 recentList(){show(bi('Reading history','全部阅读记录'),'<section>'+recentItems().join('')+'</section>')},
 linkedNote(){
  const note=getEntry(reading.id),linked=getEntry(note.related)
  const text=$('#readerMemo').value.trim()||note.body
  if(!text.trim())throw Error(bi('Write a note first.','请先输入笔记。'))
  if(!linked?.csl)throw Error(bi('Check the linked reference.','请核对关联文献。'))
  if(!paper)return openDestination(text,null,linked)
  return locateEntry(linked,{},null,'',1,text)
 },
 reuseCitation(index){
  const r=refList()[+index]
  if(r?.entry)return locateEntry(r.entry,r.ref,null)
  if(r?.item)return openSource(r.item.id,r.ref,null)
 }
})
