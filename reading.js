let reading=null,quickScope='all',quickQuery='',quickSeq=0
const compactReader=matchMedia('(max-width: 879px)')
function dockLayout(){
 const active=!$('#reader').hidden
 document.body.classList.toggle('reading',active)
 const overlay=active&&(!paper||compactReader.matches)
 $('#main').inert=overlay
 $('#side').inert=overlay
 document.body.classList.toggle('independent',active&&!paper)
 syncReadingColumns()
 fit()
}
compactReader.addEventListener('change',dockLayout)
function syncReadingColumns(){
 const list=$('#savedNotes')
 if(!reading||!list)return
 const dual=!paper&&!compactReader.matches&&!smallReader.matches
 $('#reader').classList.toggle('twoPages',dual)
 if(dual)$('#reader').insertBefore(list,$('#reader .notePad'))
 else if(list.parentElement!==$('#readContent'))$('#readContent').append(list)
 list.hidden=!dual&&reading.mode!=='notes'
 const main=$('#readImage')||$('#readContent>.note15')
 if(main)main.hidden=!dual&&reading.mode!=='read'
}
function hideDock(focus=true){
 reading=null;quickSeq++
 const panel=$('#reader')
 panel.hidden=true;panel.innerHTML='';panel.classList.remove('twoPages');delete panel.dataset.view
 dockLayout()
 if(focus&&paper)returnToText()
 if(focus&&!paper){renderHome(viewingArchive);$('#main').focus({preventScroll:true})}
}
function dock(title,content,back){
 closeDlg()
 $('#selection').hidden=true
 const panel=$('#reader')
 panel.setAttribute('aria-label',title)
 panel.innerHTML='<header>'+(back?icon('backReader','ArrowLeft',paper?bi('Back to results','返回结果'):bi('Personal library','个人知识库')):ico('BookOpen'))+'<h2>'+esc(title)+'</h2>'+icon('endReader','X',paper?bi('Return to draft','返回文稿'):bi('Home','返回工作台'))+'</header>'+content
 panel.hidden=false;dockLayout()
}
function openPicker(reset=true){
 if(!paper)return
 if(reset){quickQuery='';quickScope='all'}
 reading=null
 const tabs={all:bi('All','全部'),here:bi('Cited','已引'),refs:bi('Books & articles','文献'),materials:bi('Fieldwork','材料'),notes:bi('Notes','笔记')}
 dock(bi('Find a source','查找出处'),'<div class="quickBar"><div class="search15">'+ico('Search')+'<input id="quickSearch" aria-label="'+bi('Find a source','查找出处')+'" type="search" value="'+esc(quickQuery)+'" placeholder="'+bi('Title, author, text or ID','题名、作者、内容或编号')+'"></div><div class="quickTabs">'+Object.entries(tabs).map(([k,l])=>'<button data-a="scopeQuick:'+k+'" aria-pressed="'+(quickScope===k)+'">'+l+'</button>').join('')+'</div></div><div class="quickList" id="quickResults"></div><footer>'+btn('catalog:all',bi('Personal library','个人知识库'),'LibraryBig')+btn('chooseFiles',bi('Import','导入文件'),'FolderInput')+'</footer>')
 const input=$('#quickSearch')
 input.oninput=()=>{quickQuery=input.value;act('quickResults')}
 input.onkeydown=e=>{if(!e.isComposing&&['ArrowDown','ArrowUp','Enter'].includes(e.key)){
  e.preventDefault()
  const first=$('#quickResults button')
  if(e.key==='Enter')first?.click();else first?.focus()
 }}
 input.focus();return quickResults()
}
async function quickResults(){
 const box=$('#quickResults')
 if(!box)return
 const request=++quickSeq,q=quickQuery.trim().toLowerCase()
 box.textContent=bi('Searching…','检索中…')
 const matches=q?await call('findEntries',{q}):[]
 if(request!==quickSeq||box!==$('#quickResults'))return
 const byID=new Map()
 for(const [id,file,page,snippet] of matches){
  if(!byID.has(id))byID.set(id,[])
  if(file)byID.get(id).push({file,page,snippet})
 }
 const refs=refList(),cited=new Set(refs.map(r=>r.entry?.id||r.item?.id)),pinned=projectReferences()
 const rows=[]
 for(const e of state.entries){
  if(e.archived&&!cited.has(e.id))continue
  if(q&&!byID.has(e.id)&&![e.title,e.tags,e.search,e.body,e.folder].join(' ').toLowerCase().includes(q))continue
  const hits=byID.get(e.id)||[]
  const head={id:e.id,kind:e.csl?'refs':'notes',icon:glyph(e.kind),title:e.title,updated:e.updated}
  if(quickScope==='here'){
   refs.forEach((r,index)=>{
    if(r.entry?.id!==e.id)return
    const loc=[bi('Repeat','复引'),r.ref.physical?'PDF '+r.ref.physical:'',r.ref.printed?bi('p. ','印刷页 ')+r.ref.printed:'',recordLabel(r.entry)].filter(Boolean)
    rows.push({...head,title:r.entry.title,action:'reuseCitation:'+index,sub:loc.join(' · ')})
   })
   if(cited.has(e.id))rows.push({...head,action:'readEntry:'+e.id,sub:bi('Select another location','另选位置')+' · '+recordLabel(e)})
  }else if(hits.length){
   for(const hit of hits){
    const file=e.files.find(f=>f.id===hit.file)
    const parts=['PDF '+hit.page,e.files.length>1?file?.name:'',recordLabel(e),hit.snippet]
    rows.push({...head,action:'readEntry:'+e.id+':'+hit.file+':'+hit.page,sub:parts.filter(Boolean).join(' · ')})
   }
  }else rows.push({...head,action:'readEntry:'+e.id,sub:[kindNames()[e.kind],recordLabel(e)].filter(Boolean).join(' · ')})
 }
 for(const i of project.items){
  if(q&&![i.code,i.name,i.group,i.memo,i.text,...i.marks.map(m=>m.note)].join(' ').toLowerCase().includes(q))continue
  const row={id:i.id,kind:'materials',icon:types[i.kind][1],title:i.name}
  if(quickScope==='here')refs.forEach((r,index)=>{
   if(r.item===i)rows.push({...row,action:'reuseCitation:'+index,sub:bi('Repeat · ','复引 · ')+r.label})
  })
  rows.push({...row,action:'quickItem:'+i.id,sub:(quickScope==='here'?bi('Another location · ','另选位置 · '):'')+i.code+' · '+tr(types[i.kind][0])})
 }
 const rank=r=>cited.has(r.id)?0:pinned.has(r.id)?1:r.kind==='materials'?2:3
 const list=rows.filter(r=>quickScope==='all'||(quickScope==='here'?cited.has(r.id):r.kind===quickScope)).sort((a,b)=>rank(a)-rank(b)||(b.updated||0)-(a.updated||0))
 const sections=[bi('Cited in this draft','本稿已引'),bi('In this project','项目关联'),bi('Project sources','项目材料'),bi('Personal library','个人知识库')]
 let prev=-1
 box.innerHTML=list.map(row=>{
  const group=rank(row),label=group===prev?'':'<h3>'+sections[group]+'</h3>';prev=group
  return label+'<button class="quickRow" data-a="'+row.action+'">'+ico(row.icon)+'<span><b>'+esc(row.title)+'</b><small>'+esc(row.sub)+'</small></span>'+ico('ChevronRight',15)+'</button>'
 }).join('')||'<div class="empty15"><p>'+bi('No matching sources','未找到匹配的出处')+'</p>'+btn('catalog:all',bi('Browse all entries','浏览全部条目'),'LibraryBig')+'</div>'
 bindListKeys(box)
}
function bindListKeys(box,isCatalog=false){
 const items=[...box.querySelectorAll('button')]
 const activate=el=>{
  items.forEach(x=>x.tabIndex=x===el?0:-1)
  if(isCatalog&&el&&innerWidth>860)actions.select15(el.dataset.a.split(':')[1])
 }
 items.forEach((el,i)=>{
  el.tabIndex=(isCatalog?el.getAttribute('aria-pressed')==='true':i===0)?0:-1
  el.onkeydown=ev=>{
   const offset=ev.key==='ArrowDown'?1:ev.key==='ArrowUp'?-1:0
   if(!offset)return
   ev.preventDefault()
   if(i+offset<0){$(isCatalog?'#query15':'#quickSearch').focus();return}
   const target=items[i+offset]
   if(target){activate(target);target.focus()}
  }
 })
}
const smallReader=matchMedia('(max-height:620px), (max-width:480px)')
const readingScope=()=>!project||project.personal?'personal':project.id
function readerKey(s){return [s.scope||readingScope(),s.id,s.file,s.physical].join(':')}
function pageBuffers(){
 return Object.entries(state?.pageDrafts||{}).flatMap(([key,v])=>{
  const parts=key.split(':')
  const legacy=parts.length===3,scope=legacy?'legacy':parts.shift()
  const [id,file,page]=parts,e=getEntry(id)
  if(!e||!v.text?.trim()||(!legacy&&scope!==readingScope()))return []
  return [{id,file,physical:+page||null,key,legacy,title:e.title,...v}]
 }).sort((a,b)=>(b.updated||0)-(a.updated||0))
}
function pageRecovery(){
 const items=pageBuffers()
 if(!items.length)return ''
 const caption=bi('Unfinished page notes','未完成的阅读笔记')
 return '<details class="recoverList pageRecovery" open><summary>'+caption+' · '+items.length+'</summary>'+items.map(i=>btn('resumePage:'+encodeURIComponent(i.key),(i.detached?bi('PDF removed · ','原 PDF 已移除 · '):i.legacy?bi('Previous preview · ','旧版待认领 · '):'')+i.title+(i.physical?' · PDF '+i.physical:'')+' · '+i.text.slice(0,38),'FilePenLine','wide')).join('')+'</details>'
}
function resumePage(key,verified){
 const buffer=pageBuffers().find(b=>b.key===decodeURIComponent(key))
 if(!buffer)return
 if(buffer.detached)return detachedDraft(buffer)
 if(buffer.legacy){
  const to=readerKey(buffer)
  if(state.pageDrafts[to])throw Error(bi('Save the current page note first.','请先保存当前页的草稿。'))
  if(!verified)return show(bi('Recover an older note','找回旧版阅读草稿'),'<section><p>'+esc(buffer.text)+'</p></section><footer>'+btn('close',bi('Cancel','取消'),'X')+btn('resumePage:'+key+':confirmed',bi('Move here','移入当前阅读范围'),'FileInput','primary')+'</footer>')
  state.pageDrafts[to]=state.pageDrafts[buffer.key];delete state.pageDrafts[buffer.key];changed(false)
 }
 startReading(buffer.id,buffer.file,buffer.physical)
 setReaderMode('compose')
}
function startReading(id,file,physical,printed,selected){
 const e=getEntry(id)
 if(!e)throw Error(bi('Select an available entry.','请选择可用条目。'))
 const origin=e.origin
 if(origin&&e.related===origin.entry&&getEntry(origin.entry)&&file===undefined&&(!origin.file||getEntry(origin.entry).files.some(f=>f.id===origin.file)))
  return startReading(origin.entry,origin.file||'',origin.physical,origin.printed,e.id)
 const last=file===undefined?state.readingPositions?.[readingScope()]?.[id]:null
 const resume=last&&e.files.some(f=>f.id===last.file)?last:null
 const target=file??resume?.file??e.files[0]?.id??''
 const source=e.files.find(x=>x.id===target)
 if(target&&!source)throw Error(bi('Attachment unavailable. Check the entry in your library.','附件不可用，请在知识库中核对条目。'))
 reading={id,scope:readingScope(),file:target,physical:source?+physical||resume?.physical||1:null,total:source?.index?.total,
  printed:printed||'',selected,recentNote:selected,mode:selected?'notes':'read'}
 renderReading()
}
function setReaderMode(mode,focus=true){
 const s=reading
 if(!s)return
 if(!smallReader.matches&&mode==='compose')mode='read'
 if(mode==='notes'&&!$('#savedNotes .pageNote'))mode='read'
 s.mode=mode
 const panel=$('#reader')
 panel.dataset.view=mode
 for(const b of $$('.pageModes button'))b.setAttribute('aria-pressed',String(b.dataset.a==='readerMode:'+mode))
 $('#savedNotes').hidden=mode!=='notes'
 if($('#readImage'))$('#readImage').hidden=mode!=='read'
 if($('#readContent>.note15'))$('#readContent>.note15').hidden=mode!=='read'
 syncReadingColumns()
 $('#readContent').scrollTop=0
 if(!focus)return
 if(mode==='notes'){
  const target=$('#savedNotes .selectedNote button')||$('#savedNotes button')
  target?.focus({preventScroll:true});target?.scrollIntoView({block:'nearest'})
 }else if(mode==='compose')$('#readerMemo').focus()
 else $('#readContent').focus({preventScroll:true})
}
smallReader.addEventListener('change',()=>{if(reading)setReaderMode(reading.mode)})
function renderReading(){
 const s=reading,e=getEntry(s.id)
 const note=state.pageDrafts?.[readerKey(s)]
 const heading=!paper?bi('Personal reading','个人研读'):e.csl?bi('Read & cite','研读与引用'):bi('Read note','阅读笔记')
 const files=e.files.map(f=>'<option value="'+f.id+'" '+(s.file===f.id?'selected':'')+'>'+esc(f.name)+'</option>').join('')
 const location=s.file?'<div class="readPage">'+icon('flipPage:-1','ChevronLeft',bi('Previous page','上一页'))+'<label>PDF <input id="readerPage" type="number" min="1" value="'+s.physical+'"></label><span id="pageTotal"></span>'+icon('flipPage:1','ChevronRight',bi('Next page','下一页'))+icon('flipPage:0','CornerDownLeft',bi('Go','跳转'))+btn('pageText',bi('Text','文字'),'TextQuote')+icon('expandPage','Maximize2',bi('Enlarge','放大原页'))+'</div>':''
 const hint=bi('Printed page','印刷页码')
 const tabs='<div class="pageModes">'+btn('readerMode:read',bi('Source','原文'),'BookOpen')+btn('readerMode:notes',bi('Notes','笔记'),'Notebook')+btn('readerMode:compose',bi('Write','写笔记'),'Pencil','composeMode')+icon('readerInfo','Info',bi('Source details','条目与附件'))+'</div>'
 dock(heading,'<div class="readerHead"><div class="readerMeta"><h3>'+esc(e.title)+'</h3><small>'+esc(recordLabel(e))+'</small>'+
 (files?'<select id="readerFile" aria-label="'+bi('Attachment','附件')+'">'+files+'</select>':'')+'</div>'+location+'</div>'+tabs+
 '<div id="readContent" tabindex="0" role="region" aria-label="'+bi('Reading','原文')+'">'+
 (s.file?'<div id="readImage"></div>':'<p class="note15">'+esc(e.body||e.csl?.abstract||bi('No PDF attached.','此条目未附 PDF。'))+'</p>')+
 '<div id="savedNotes"></div></div>'+
 '<div class="notePad">'+(e.csl?'<div class="memoMeta"><select id="memoType" aria-label="'+bi('Note type','笔记类型')+'"><option value="idea">'+bi('My note','个人笔记')+'</option><option value="excerpt">'+bi('Quotation','原文摘录')+'</option></select><label>'+hint+'<input id="readerPrinted" maxlength="60" placeholder="'+bi('Optional','选填')+'" value="'+esc(note?.printed??s.printed)+'"></label></div>':'')+
 '<textarea id="readerMemo" rows="3" maxlength="12000" aria-label="'+bi('Reading note','阅读笔记')+'" placeholder="'+bi('Note for this location…','记录此处的观点或疑问…')+'">'+esc(note?.text||'')+'</textarea><small id="readerStatus" role="status"></small></div>'+
 readerCommands(e),true)
 const input=$('#readerMemo')
 const saveBuffer=()=>{
  state.pageDrafts??={}
  const key=readerKey(s),text=input.value
  s.printed=$('#readerPrinted')?.value.trim()||''
  s.recentNote=null
  if(text||s.printed)state.pageDrafts[key]={text,printed:s.printed,excerpt:$('#memoType')?.value==='excerpt',updated:Date.now()}
  else delete state.pageDrafts[key]
  changed(false)
 }
 input.oninput=saveBuffer
 if($('#readerPrinted')){
  $('#memoType').value=note?.excerpt?'excerpt':'idea'
  $('#memoType').onchange=saveBuffer
  $('#readerPrinted').oninput=saveBuffer
  $('#readerPrinted').onkeydown=ev=>{if(ev.key==='Enter'&&!ev.isComposing){ev.preventDefault();act('readCite')}}
 }
 if(s.file){
  $('#readerPage').onkeydown=ev=>{if(ev.key==='Enter'&&!ev.isComposing){ev.preventDefault();act('flipPage:0')}}
  $('#readerFile').onchange=ev=>startReading(s.id,ev.target.value,1)
  loadPage(s)
 }else{s.ready=true;recordPosition(s)}
 savedNotes(s)
 updateReaderStatus()
 $('#readContent').onmousedown=e=>{if(e.target.closest('[data-a=extractMemo]'))e.preventDefault()}
 setReaderMode(s.mode,s.mode!=='read')
 if(s.mode==='read'){
  if(s.file)$('#readerPage').focus()
  else if(smallReader.matches)$('#readContent').focus()
  else ($('#readerPrinted')||input).focus()
 }
}
function savedNotes(s){
 const notes=state.entries.filter(i=>!i.archived&&i.related===s.id&&i.origin&&i.origin.file===s.file&&i.origin.physical===s.physical)
 const tab=$('[data-a="readerMode:notes"]')
 tab.disabled=!notes.length
 tab.querySelector('span').textContent=bi('Notes','笔记')+' '+notes.length
 if(!notes.length){
  $('#savedNotes').innerHTML='<p class="pageBlank">'+bi('No notes at this location','此处还没有笔记')+'</p>'
  return
 }
 $('#savedNotes').innerHTML=notes.map(n=>'<div class="pageNote'+(n.id===s.selected?' selectedNote':'')+'"><small>'+esc([n.origin.excerpt?bi('Quotation','原文摘录'):bi('Note','笔记'),n.origin.printed&&bi('p. ','印刷页 ')+n.origin.printed].filter(Boolean).join(' · '))+'</small><p>'+esc(n.body)+'</p>'+btn('useMemo:'+n.id,bi('Insert into draft','插入正文'),'TextQuote')+'</div>').join('')
}
function updateReaderStatus(){
 if(!$('#readerStatus'))return
 const quote=$('#memoType')?.value==='excerpt'&&!$('#readerPrinted').value.trim()
 $('#readerStatus').textContent=saveFailed?tr('Save failed'):quote?bi('Check quotation marks and printed page','摘录请核对引号和印刷页码'):dirty?tr('Saving…'):$('#readerMemo').value?bi('Note draft autosaved','笔记草稿已暂存，尚未入库'):bi('Notes stay linked to this location','笔记与当前位置关联')
}
async function loadPage(s){
 const frame=$('#readImage')
 s.ready=false
 frame.textContent=tr('Loading page…')
 try{
  const fileObj=getEntry(s.id)?.files.find(f=>f.id===s.file)
  const data=await call('preview',{project:s.id,id:s.file,page:s.physical,...(fileObj?.external_path?{externalPath:fileObj.external_path}:{})})
  if(reading!==s||!frame.isConnected)return
  s.total=data.total
  $('#pageTotal').textContent='/ '+s.total
  $('#readerPage').max=s.total
  frame.innerHTML='<img alt="PDF '+s.physical+'" src="data:image/jpeg;base64,'+data.data+'">'
  const layer=document.createElement('div')
  layer.className='textLayer';layer.hidden=true
  const extract=document.createElement('p')
  extract.textContent=data.text||bi('No text layer. Read the original page.','没有可选文字，请阅读原页。')
  layer.append(extract)
  if(data.text)layer.insertAdjacentHTML('beforeend',btn('extractMemo',bi('Copy selection to note','摘录选区到笔记'),'TextQuote'))
  frame.append(layer)
  $('[data-a="flipPage:-1"]').disabled=s.physical<=1
  $('[data-a="flipPage:1"]').disabled=s.physical>=s.total
  s.ready=true
  recordPosition(s)
 }catch{frame.textContent=tr('Preview unavailable. Check the file format or open the copy in Finder.')}
}
function readerRef(){
 const s=reading
 if(!s.ready||s.file&&+$('#readerPage').value!==s.physical)throw Error(bi('Open the selected page first.','请先打开要引用的原页。'))
 return {entry:s.id,file:s.file,physical:s.physical,printed:$('#readerPrinted')?.value.trim()||''}
}
function fromReader(text,ref){
 if(!text&&!ref)throw Error(bi('Write a note first.','请先输入笔记。'))
 if(!paper)return openDestination(text,ref)
 const pos=caret.index+caret.length
 const patch=new Delta()
 if(text)patch.insert(text)
 const key=uid()
 if(ref)patch.insert({source13:key})
 if(editor.getLength()-1+patch.length()>limit)throw Error(tr('This draft is full. Start a new draft.'))
 if(compactReader.matches)hideDock(false)
 if(ref){
  paper.refs[key]=structuredClone(ref)
 }
 writeAt(patch,pos)
}
Object.assign(actions,{
 resumePage,readerMode:setReaderMode,
 readerInfo(){
  const s=reading,e=getEntry(s.id)
  show(e.title,'<section><p>'+esc(recordLabel(e))+'</p>'+e.files.map(f=>btn('readEntry:'+s.id+':'+f.id+':'+(f.id===s.file?s.physical:1),f.name,'FileText','wide')).join('')+'</section>')
 },
 endReader:()=>hideDock(),backReader:()=>paper?openPicker(false):catalog('all'),quickResults,
 scopeQuick(k){quickScope=k;return openPicker(false)},
 quickItem(id){if(compactReader.matches)hideDock(false);return openSource(id)},
 readEntry:startReading,
 flipPage(dir){
  const n=+dir?reading.physical+Number(dir):+$('#readerPage').value
  if(!Number.isInteger(n)||n<1||reading.total&&n>reading.total)throw Error(tr('Enter a page number in range.'))
  if(n!==reading.physical)startReading(reading.id,reading.file,n)
 },
 pageText(){
  if(!reading.ready)return
  setReaderMode('read',false)
  const layer=$('#readImage .textLayer')
  layer.hidden=!layer.hidden;$('#readImage img').hidden=!layer.hidden
  $('[data-a=pageText]').setAttribute('aria-pressed',!layer.hidden)
  $('#readContent').scrollTop=0
 },
 extractMemo(){
  const sel=getSelection()
  if(!sel.rangeCount||!$('.textLayer p').contains(sel.getRangeAt(0).commonAncestorContainer)||!sel.toString().trim())throw Error(bi('Select a passage in the text first.','请先选中要摘录的文字。'))
  const memo=$('#readerMemo'),text=[memo.value,sel.toString().trim()].filter(Boolean).join('\n')
  if(text.length>memo.maxLength)throw Error(bi('Shorten the selection first.','请缩短摘录。'))
  if($('#memoType'))$('#memoType').value='excerpt'
  memo.value=text;memo.oninput();setReaderMode('compose',false);memo.focus()
 },
 expandPage(){
  if(!reading.ready)return
  show(getEntry(reading.id).title,'<section>'+$('#readImage img').cloneNode(true).outerHTML.replace(' hidden=""','')+'</section>','large zoomRead')
 },
 async saveMemo(){
  const s=reading,origin=readerRef(),text=$('#readerMemo').value.trim()
  if(getEntry(s.id)?.csl)origin.snapshot=structuredClone(getEntry(s.id).csl)
  if($('#memoType')?.value==='excerpt')origin.excerpt=true
  if(!text)throw Error(bi('Write a note first.','请先输入笔记。'))
  const before=state.pageDrafts?.[readerKey(s)]
  const entry=prepare({...newEntry('note',text.slice(0,50)),origin,related:s.id,body:text})
  if(before)entry.id=before.noteId??=entry.id
  const button=$('[data-a=saveMemo]')
  if(button.disabled)return
  button.disabled=true
  try{await saveEntries([entry])}finally{button.disabled=false}
  if(state.pageDrafts&&state.pageDrafts[readerKey(s)]===before){
   delete state.pageDrafts[readerKey(s)]
   if(reading===s){$('#readerMemo').value='';s.recentNote=entry.id}
  }
  if(reading===s){
   s.selected=entry.id
   if(!$('#readerMemo').value&&$('#memoType'))$('#memoType').value='idea'
   savedNotes(s)
   if(!$('#readerMemo').value)setReaderMode('notes')
  }
  changed(false)
  if(!await flush())return
  say(bi('Reading note saved','已保存阅读笔记'))
 },
 useMemo(id){const e=getEntry(id);fromReader(e.body,getEntry(e.related)?.csl?e.origin:null)},
 readCite(){fromReader('',readerRef())},
 writeMemo(){
  const ref=readerRef(),e=getEntry(ref.entry)
  if(reading.recentNote&&!$('#readerMemo').value)return actions.useMemo(reading.recentNote)
  const text=$('#readerMemo').value.trim()||(!e.csl?e.body:'')
  if(!text)throw Error(bi('Write a note first.','请先输入笔记。'))
  if($('#memoType')?.value==='excerpt')ref.excerpt=true
  fromReader(text,e.csl?ref:null)
 }
})
function compactForm(){
 const area=$('.edit15')
 const extra=document.createElement('details')
 extra.className='span15 extraMeta'
 extra.innerHTML='<summary>'+bi('More metadata and links','更多著录字段与关联')+'</summary><div class="grid"></div>'
 area.append(extra)
 function arrange(){
  const type=$('#refType').value
  const fields=['container','publisher','place15','translation','edition','pages','vol','issue','doi','isbn','url','language15','relation15']
  const primary={
   'article-journal':['container','vol','issue','pages','doi'],book:['publisher','place15','edition','translation','isbn'],
   chapter:['container','publisher','pages','isbn'],webpage:['url'],thesis:['publisher','place15'],report:['publisher','url'],
   'paper-conference':['container','pages','doi']
  }[type]||['publisher','url']
  const anchor=$('#reading15').parentElement
  for(const id of fields){
   const label=$('#'+id).parentElement
   if(primary.includes(id))area.insertBefore(label,anchor)
   else extra.lastElementChild.append(label)
  }
 }
 $('#refType').addEventListener('change',arrange)
 arrange()
}
