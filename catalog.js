let shelf={filter:'all',q:'',id:'',ticket:0},incoming,editing,locating
const tags=s=>String(s||'').split(/[,，;；]/).map(t=>t.trim()).filter(Boolean)
const isPinned=e=>project?.pins?.includes(e.id)
const glyph=k=>({note:'NotebookPen',reference:'BookOpen',teaching:'GraduationCap',policy:'ScrollText'})[k]
function linkedProjects(e){return state.projects.filter(p=>p.pins?.includes(e.id)||p.docs.some(d=>d.ops.some(o=>d.refs[o.insert.source13]?.entry===e.id)))}
const lab=(key,title,value='',max=512)=>field(key,title,value,Math.max(max,String(value??'').length))
function selectField(key,title,values,choice){
 return '<label>'+title+'<select id="'+key+'">'+Object.entries(values).map(([k,n])=>'<option value="'+esc(k)+'" '+(k===choice?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label>'
}
const readingLabels=()=>({new:bi('Unread','未读'),reading:bi('Reading','在读'),read:bi('Read','已读'),revisit:bi('Revisit','待复读')})
function projectReferences(){
 const ids=new Set(project?.pins||[])
 for(const doc of project?.docs||[])for(const op of doc.ops){
  const id=doc.refs[op.insert.source13]?.entry
  if(id)ids.add(id)
 }
 return ids
}
function options(){
 return {all:bi('All','全部'),...kindNames(),...(project?{pinned:project.personal?bi('My writing','独立文稿'):bi('This project','本项目'),cited:bi('Cited here','本稿已引')}:{ }),starred:bi('Favorites','收藏'),archived:bi('Archived','归档')}
}
function catalog(mode){
 if(mode==='cite'&&paper)return openPicker()
 if(!$('#reader').hidden)hideDock(false)
 clearTimeout(shelf.timer)
 if(mode)shelf={filter:mode,q:'',id:'',ticket:shelf.ticket+1,sort:shelf.sort}
 if($('.kbList'))shelf.top=$('.kbList').scrollTop
 const iconsFor={all:'LibraryBig',reference:'BookOpen',note:'NotebookPen',teaching:'GraduationCap',policy:'ScrollText',pinned:'FolderOpen',cited:'Quote',starred:'Star',archived:'Archive'}
 const sort={recent:bi('Recently edited','最近修改'),title:bi('Title','按题名'),author:bi('Author','按作者'),year:bi('Newest first','出版年降序')}
 const readingSelect=shelf.filter==='reference'?'<select aria-label="'+bi('Reading status','阅读状态')+'" id="readingFilter"><option value="">'+bi('All statuses','全部阅读状态')+'</option>'+Object.entries(readingLabels()).map(([k,l])=>'<option value="'+k+'" '+(shelf.reading===k?'selected':'')+'>'+l+'</option>').join('')+'</select>':''
 const navItems=Object.entries(options()).map(([k,n])=>'<button data-a="tab15:'+k+'" aria-pressed="'+(shelf.filter===k)+'">'+ico(iconsFor[k],16)+'<span>'+n+'</span></button>').join('')
 show(bi('Personal library','个人知识库'),
  '<div class="kbTop"><div class="search15">'+ico('Search')+'<input type="search" id="query15" aria-label="'+bi('Search library','检索知识库')+'" placeholder="'+bi('Title, author, tag, note or PDF text','题名、作者、标签、笔记或 PDF 正文')+'" value="'+esc(shelf.q)+'"></div>'+
  btn('chooseFiles',bi('Import files','导入文件'),'FolderInput','pickFiles')+icon('bibImport','Import',bi('Import references','导入题录'))+icon('bibExport','Download',bi('Export references','导出题录'))+btn('entry:note',bi('New note','新建笔记'),'NotebookPen')+btn('entry:reference',bi('Add reference','新增文献'),'Plus','primary')+'</div>'+
  '<div class="kbBody"><nav class="kbTabs" aria-label="'+bi('Library sections','知识库分类')+'">'+navItems+btn('profile15',bi('Teacher profile','教师档案'),'UserRound')+btn('openLegacyImport',bi('Import workspace','导入旧工作区'),'Database')+'</nav>'+
  '<div class="kbList">'+recoveryList()+'<div class="sortRow"><div id="matches" role="status"></div>'+readingSelect+'<select aria-label="'+bi('Sort','排序')+'" id="sortRefs">'+Object.entries(sort).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></div><div id="hits"></div></div>'+
  '<div id="detail15" tabindex="0" role="region" aria-label="'+bi('Details','详情')+'"></div></div>','kb')
 $('#sortRefs').value=shelf.sort||'recent'
 $('#sortRefs').onchange=e=>{shelf.sort=e.target.value;refreshLibrary().catch(err=>fail(err.message))}
 $('#query15').onkeydown=e=>{
  if(e.isComposing||!['ArrowDown','Enter'].includes(e.key)||!shelf.list?.length)return
  e.preventDefault()
  const active=$('.hit15[aria-pressed=true]')
  if(e.key==='Enter'&&innerWidth<=860)active?.click()
  else if(e.key==='Enter')$('#detail15').focus()
  else active?.focus()
 }
 $('#query15').focus({preventScroll:true})
 if($('#readingFilter'))$('#readingFilter').onchange=e=>{shelf.reading=e.target.value;refreshLibrary().catch(err=>fail(err.message))}
 $('#query15').oninput=e=>{
  shelf.top=0;shelf.q=e.target.value;shelf.ticket++;invalidateResults()
  clearTimeout(shelf.timer);shelf.timer=setTimeout(()=>refreshLibrary().catch(e=>fail(e.message)),200)
 }
 return refreshLibrary()
}
function invalidateResults(){
 shelf.list=null
 const exp=$('#modal [data-a=bibExport]')
 if(exp)exp.disabled=true
 if($('#matches'))$('#matches').textContent=bi('Searching…','检索中…')
 if($('#hits'))$('#hits').inert=true
 if($('#detail15'))$('#detail15').inert=true
}
async function refreshLibrary(){
 if(!$('#hits'))return
 invalidateResults()
 const ticket=++shelf.ticket,q=shelf.q.trim(),box=$('#hits')
 const matches=q?await call('findEntries',{q}):[]
 if(box!==$('#hits')||ticket!==shelf.ticket)return
 const hits=new Map()
 for(const [id,file,p,snippet] of matches)if(file){
  if(!hits.has(id))hits.set(id,{page:+p,results:[]})
  hits.get(id).results.push({file,page:+p,snippet})
 }
 const ids=new Set(matches.map(r=>r[0]))
 const pinned=projectReferences()
 const cited=new Set(paper?refList().map(r=>r.entry?.id):[])
 const list=state.entries.filter(e=>{
  const f=shelf.filter
  if(f==='reference'&&shelf.reading&&(e.reading||'new')!==shelf.reading)return false
  if(f==='archived'?!e.archived:e.archived&&!['pinned','cited'].includes(f))return false
  if(f==='pinned') {if(!pinned.has(e.id))return false}
  else if(f==='cited'){if(!cited.has(e.id))return false}
  else if(f==='starred'){if(!e.star)return false}
  else if(!['all','archived'].includes(f)&&f!==e.kind)return false
  return !q||ids.has(e.id)||[e.title,e.body,e.issuer,e.search,e.folder,e.tags].join(' ').toLowerCase().includes(q.toLowerCase())
 }).sort((a,b)=>{
  if(shelf.sort==='title')return a.title.localeCompare(b.title,locale)
  if(shelf.sort==='year')return (+year(b.csl)||0)-(+year(a.csl)||0)
  if(shelf.sort==='author')return people(a.csl?.author).localeCompare(people(b.csl?.author),locale)
  return b.updated-a.updated
 })
 shelf.hits=hits;shelf.list=list
 box.inert=false;$('#detail15').inert=false
 $('#modal [data-a=bibExport]').disabled=!list.some(e=>e.csl)
 const chosen=list.find(e=>e.id===shelf.id)||list[0]
 shelf.id=chosen?.id||''
 $('#matches').textContent=isChinese()?list.length+' 条记录':quantity(list.length,'record')
 $('#hits').innerHTML=list.map(e=>'<button class="hit15" title="'+esc(e.title)+'" data-a="select15:'+e.id+'" aria-pressed="'+(chosen===e)+'">'+ico(glyph(e.kind),19)+'<span><b>'+esc(e.title)+'</b><small>'+esc(recordLabel(e)||kindNames()[e.kind])+'</small>'+(hits.has(e.id)?'<small>PDF · '+hits.get(e.id).page+'</small>':'')+'</span>'+(e.star?ico('Star',15):'')+'</button>').join('')
 bindListKeys(box,true)
 detailEntry(chosen)
 if(shelf.top){$('.kbList').scrollTop=shelf.top;shelf.top=0}
 if(!chosen)modal.classList.remove('detailOpen')
}
function detailEntry(e){
 const dest=$('#detail15');dest.scrollTop=0
 const back=btn('returnList',bi('Back to list','返回列表'),'ArrowLeft','listBack')
 if(!e){
  if(shelf.q||(shelf.filter==='reference'&&shelf.reading)){
   const terms=[shelf.q,shelf.filter==='reference'?readingLabels()[shelf.reading]:''].filter(Boolean).join(' · ')
   dest.innerHTML=back+'<div class="empty15"><h3>'+esc(options()[shelf.filter])+' · '+bi('No matches','未找到匹配记录')+'</h3><p>'+esc(terms)+'</p>'+btn('clearSearch',shelf.q?bi('Clear keywords','清除关键词'):bi('Clear reading filter','清除阅读筛选'),'RotateCcw')+'</div>'
   return
  }
  const category=['teaching','policy','note'].includes(shelf.filter)?shelf.filter:'reference'
  const empty=shelf.q||shelf.reading||['pinned','cited','starred','archived'].includes(shelf.filter)
  dest.innerHTML=back+'<div class="empty15">'+ico(glyph(category),36)+'<h3>'+bi('No entries here','这里还没有记录')+'</h3>'+(empty?btn('catalog:all',bi('Browse all entries','浏览全部条目'),'RotateCcw'):btn('entry:'+category,category==='reference'?bi('Add a reference','新增文献'):bi('New entry: ','新增')+kindNames()[category],'Plus','primary'))+'</div>'
  return
 }
 const c=e.csl,ref=c?refTypes()[c.type]||c.type:kindNames()[e.kind]
 const projects=linkedProjects(e),related=state.entries.filter(i=>i.related===e.id||i.id===e.related)
 const link=shelf.hits.get(e.id)
 const properties=c?[[bi('Reading status','阅读状态'),readingLabels()[e.reading||'new']],[bi('Author','作者'),people(c.author)],[bi('Year','年份'),year(c)],[bi('Journal / book','期刊／书名'),c['container-title']],[bi('Publisher','出版信息'),[c['publisher-place'],c.publisher].filter(Boolean).join(': ')],[bi('Edition','版次'),c.edition],[bi('Translator','译者'),people(c.translator)],[bi('Vol. / issue','卷期'),[c.volume,c.issue].filter(Boolean).join(' / ')],[bi('Pages','起止页'),c.page],['DOI',c.DOI],['ISBN',c.ISBN],['URL',c.URL]]:[[bi('Source','来源'),e.issuer],[bi('Date / term','日期／学期'),e.date]]
 const zb=(state.externalBindings||[]).find(b=>b.provider==='zotero'&&b.entry_id===e.id)
 const ob=(state.externalBindings||[]).find(b=>b.provider==='obsidian'&&b.entry_id===e.id)
 const extLinks=(zb?btn('openZotero:'+zb.remote_key,'Zotero','ExternalLink'):'')+(ob?btn('openObsidian:'+ob.remote_key,'Obsidian','ExternalLink'):'')
 dest.innerHTML=back+'<div class="row entryType">'+ico(glyph(e.kind))+'<b>'+esc(ref)+'</b><span class="grow"></span>'+icon('favorite15:'+e.id,e.star?'StarOff':'Star',e.star?tr('Remove from favorites'):tr('Add to favorites'))+icon('revisions:'+e.id,'History',tr('Version history'))+icon('hide15:'+e.id,e.archived?'ArchiveRestore':'Archive',e.archived?bi('Restore','恢复'):bi('Archive','归档'))+'</div><h3>'+esc(e.title)+'</h3>'+
 '<div class="entryTags">'+(e.folder?btn('group15:folder',e.folder,'Folder'):'')+tags(e.tags).map((t,j)=>btn('group15:'+j,t,'Tag')).join('')+'</div>'+
 '<div class="row entryActions">'+btn('readEntry:'+e.id,project?bi('Read alongside','并排研读'):bi('Read','开始研读'),project?'PanelRightOpen':'BookOpen',project?'':'primary')+(project&&c?btn('cite15:'+e.id,bi('Cite','引用到正文'),'Quote','primary'):'')+(project?btn('pin15:'+e.id,isPinned(e)?bi('Unpin','取消固定'):(project.personal?bi('Pin to writing','固定到独立文稿'):bi('Pin to project','固定到项目')),'Pin'):'')+btn('edit15:'+e.id,bi('Edit','编辑'),'Pencil')+btn('attach15:'+e.id,bi('Attach PDF','添加 PDF'),'Paperclip')+extLinks+'</div>'+
 teachingUses(e)+
 (link?'<details open><summary>'+bi('PDF results','PDF 检索结果')+' · '+link.results.length+'</summary><div class="pdfHits">'+link.results.map(r=>btn('page15:'+e.id+':'+r.file+':'+r.page,(e.files.find(f=>f.id===r.file)?.name||'PDF')+' · '+bi('Page ','页 ')+r.page+'   '+r.snippet,'Search','wide')).join('')+'</div></details>':'')+
 '<dl>'+properties.filter(([,v])=>v).map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>'+
 (c?'<h4>'+bi('Reference preview','著录预览')+'</h4><p class="formatted" id="entryPreview"></p>':'')+
 (e.body?'<h4>'+bi('Notes','笔记')+'</h4><p class="note15">'+esc(e.body)+'</p>':'')+
 (c?.abstract?'<details><summary>'+bi('Abstract','摘要')+'</summary><p>'+esc(c.abstract)+'</p></details>':'')+
 e.files.map(f=>'<div class="row attachRow">'+btn('page15:'+e.id+':'+f.id+':1',f.name,'FileText')+(f.storage_mode==='external_zotero'?btn('pinExternalPDF:'+e.id+':'+f.id,bi('Pin local copy','固定为本地副本'),'Pin'):'')+icon('index15:'+e.id+':'+f.id,'RefreshCw',bi('Rebuild text index','重新索引'))+icon('askRemoveAttach15:'+e.id+':'+f.id,'Trash2',bi('Remove attachment','移除附件'))+'</div><small>'+esc(f.status||bi('Not indexed','未索引'))+'</small>').join('')+
 '<h4>'+bi('Related entries','关联条目')+'</h4>'+related.map(i=>btn('related15:'+i.id,i.title,glyph(i.kind),'wide')).join('')+btn('annotate15:'+e.id,bi('Add linked note','新增关联笔记'),'Plus')+
 '<h4>'+bi('Projects','关联项目')+'</h4><p>'+esc(projects.map(workspaceName).join(' · ')||bi('Not used in a project yet','尚未关联项目'))+'</p>'
 if(c)try{$('#entryPreview').textContent=renderCitations([{entry:e,ref:{}}],paper?.style||'gb').lines[0]}catch{$('#entryPreview').textContent=bi('Check the bibliographic fields.','请检查题录字段。')}
}
function editEntry(e){
 if($('.kbList'))shelf.top=$('.kbList').scrollTop
 editing=structuredClone(e)
 const c=e.csl||{},bookTypes=refTypes()
 if(c.type&&!bookTypes[c.type])bookTypes[c.type]=c.type
 const meta=e.csl?
 selectField('refType',bi('Reference type','文献类型'),bookTypes,c.type)+lab('year15',bi('Year','出版年'),year(c),12)+
 '<div class="span15">'+lab('authors',bi('Authors · separate with ; and use Family, Given','作者 · 多位用分号隔开，外文可用“姓, 名”'),people(c.author),4000)+'</div>'+
 lab('container',bi('Journal or book title','期刊或书名'),c['container-title'])+lab('publisher',bi('Publisher','出版社'),c.publisher)+lab('place15',bi('Place','出版地'),c['publisher-place'])+lab('translation',bi('Translators','译者'),people(c.translator))+
 lab('edition',bi('Edition','版次'),c.edition)+lab('pages',bi('Full page range','全文起止页'),c.page)+lab('vol',bi('Volume','卷'),c.volume)+lab('issue',bi('Issue','期'),c.issue)+lab('doi','DOI',c.DOI)+lab('isbn','ISBN',c.ISBN)+lab('url','URL',c.URL)+lab('language15',bi('Language','语言'),c.language)+selectField('reading15',bi('Reading status','阅读状态'),readingLabels(),e.reading||'new'):
 selectField('kind15',bi('Category','分类'),Object.fromEntries(Object.entries(kindNames()).filter(([k])=>k!=='reference')),e.kind)+lab('issuer',bi('Source / organization','来源／发文单位'),e.issuer)+lab('date15',bi('Date, version or term','日期、版本或学期'),e.date)
 const choices=Object.fromEntries([['',bi('None','无')],...state.entries.filter(x=>x.id!==e.id).map(x=>[x.id,x.title])])
 show(e.csl?bi('Reference details','文献题录'):bi('Knowledge note','知识笔记'),'<section class="edit15">'+(linkedProjects(e).length?'<small class="span15">'+bi('Editing a shared record changes its display in linked projects. Save other editions as separate records.','修改此条目会影响关联项目的著录。不同版次请分别建条目。')+'</small>':'')+'<div class="span15">'+lab('entryTitle',bi('Title','题名'),e.title,2000)+'</div>'+meta+lab('folder15',bi('Collection','分类目录'),e.folder)+lab('tags15',bi('Tags · comma separated','标签 · 用逗号隔开'),e.tags)+selectField('relation15',bi('Related entry','关联条目'),choices,e.related)+'<label class="span15">'+bi('Notes','笔记正文')+'<textarea id="note15" rows="5" maxlength="120000">'+esc(e.body)+'</textarea></label></section><footer>'+btn('back15',bi('Back','返回'),'ArrowLeft')+btn('save15',bi('Save entry','保存条目'),'Check','primary')+'</footer>','large')
 $('#entryTitle').focus()
 $('#modal footer').insertAdjacentHTML('afterbegin','<span id="draftState" role="status"></span><span class="grow"></span><button id="discardEntry" data-a="discardEntry" hidden>'+bi('Discard draft','放弃草稿')+'</button>')
 bindEntryDraft(e)
 if(e.csl)compactForm()
}
function entryForm(){
 const val=id=>$('#'+id).value.trim()
 const e=structuredClone(editing)
 if(!val('entryTitle'))return invalidField('entryTitle',bi('Enter a title.','请填写题名。'))
 Object.assign(e,{title:val('entryTitle'),folder:val('folder15'),tags:val('tags15'),related:val('relation15'),body:val('note15'),updated:Date.now()})
 if(e.origin&&e.related!==e.origin.entry)delete e.origin
 if(e.teachingPattern&&(editing.body!==e.body||val('kind15')!=='teaching'))delete e.teachingPattern
 if(e.csl){
  const c=e.csl
  e.reading=val('reading15')
  for(const [k,id] of Object.entries({type:'refType','container-title':'container',publisher:'publisher','publisher-place':'place15',edition:'edition',page:'pages',volume:'vol',issue:'issue',ISBN:'isbn',URL:'url',language:'language15'})){
   if(val(id))c[k]=val(id);else delete c[k]
  }
  if(c.URL&&!/^https?:\/\//i.test(c.URL))return invalidField('url',bi('Use an http or https URL.','网址请使用 http 或 https。'))
  if(people(c.author)!==val('authors'))c.author=parsePeople(val('authors'))
  if(people(c.translator)!==val('translation'))c.translator=parsePeople(val('translation'))
  if(val('doi'))c.DOI=cleanId(val('doi'));else delete c.DOI
  if(year(c)!==val('year15')){
   if(!val('year15'))delete c.issued
   else if(/^\d{4}$/.test(val('year15')))c.issued={'date-parts':[[+val('year15')]]}
   else return invalidField('year15',bi('Enter a year such as 2025, or leave it empty.','请填四位年份，如 2025，或留空。'))
  }
 }else Object.assign(e,{kind:val('kind15'),issuer:val('issuer'),date:val('date15')})
 return prepare(e)
}
async function saveEntries(entries){
 for(const e of entries){
  const j=state.entries.findIndex(i=>i.id===e.id)
  if(j<0)state.entries.unshift(e);else state.entries[j]=e
 }
 changed(false)
 if(!await flush())throw Error(bi('Not saved. Check disk space and retry.','未保存，请检查空间并重试。'))
 refreshEntryLabels()
}
function refreshEntryLabels(){
 if(paper){
  for(const chip of $$('.inline-ref')){
   const s=reference(chip.dataset.slot)
   if(s.entry){
    chip.title=s.label;chip.setAttribute('aria-label',tr('Open source: ')+s.label)
    Quill.find(chip).contentNode.textContent=s.short
   }
  }
  editor.update('silent')
 }
}
async function focusEntry(e){
 shelf.q='';shelf.filter=e.archived?'archived':'all';shelf.id=e.id
 await catalog()
 if(innerWidth<=860&&$('#hits')&&shelf.id===e.id)actions.select15(e.id)
}
async function attachPDF(e,f){
 const added=!f
 if(added){
  const files=await call('attachPdf',{project:e.id})
  if(!files?.length)return
  f=files[0]
  if(f.error)throw Error(f.error)
  e.files.push(f)
  await saveEntries([prepare(e)])
 }
 const info=await call('indexPdf',{project:e.id,id:f.id,digest:f.digest,...(f.external_path?{externalPath:f.external_path}:{})})
 f.index=info
 f.status=info.text?info.text+' / '+info.total+' '+bi('pages with text','页有文本'):bi('No text layer. OCR not available.','没有文本层，暂不支持 OCR。')
 e.updated=Date.now()
 await saveEntries([e]);await focusEntry(e)
}
async function locateEntry(e,ref={},index=null,file='',page=1,memo=null){
 const target=ref.file??(file||(!ref.entry?e.files[0]?.id:'')||'')
 const isRef=!!e.csl&&!!paper
 const files=Object.fromEntries([['',bi('No attachment','不指定附件')],...e.files.map(f=>[f.id,f.name])])
 const s=locating={e,index,ref,memo,file:target,page:ref.physical||page,ticket:0}
 show(e.title,'<section class="locate15">'+(isRef?lab('printed',bi('Printed page or range (optional)','印刷页码或范围（可留空）'),ref.printed,60):'')+
 '<div class="row">'+selectField('attached15',bi('Attachment','附件'),files,target)+'<label>PDF<input type="number" id="page15" min="1" value="'+s.page+'"></label>'+btn('show15',bi('Open page','查看原页'),'BookOpen')+'</div><small>'+bi('PDF page numbers are for navigation only. Check the edition before entering printed pages.','PDF 页仅供回查，请按实际版本核对印刷页。两者不会自动换算。')+'</small><div id="scan15" tabindex="0" role="region" aria-label="PDF"></div></section><footer>'+btn('inspect15',bi('View entry','查看条目'),'Library')+(isRef?btn('place15',memo?bi('Note + citation','笔记带引文'):index===null?tr('Insert citation'):tr('Update citation'),'Quote','primary'):'')+'</footer>','large',()=>{locating=null;if(paper)returnToText()})
 $('#attached15').onchange=()=>{$('#page15').value='1';act('show15')}
 $('#page15').onkeydown=ev=>{if(ev.key==='Enter')act('show15')}
 await actions.show15()
}
function importPreview(text,ext){
 const {parsed,skipped}=importRecords(ext,text)
 const rows=[]
 incoming=parsed.map(e=>{
  const dup=duplicate(e,state.entries.concat(rows))
  rows.push(e);return {e,dup}
 })
 const caption=bi('Parsed: ','识别 ')+parsed.length+bi(' · Possible duplicates: ',' 条 · 疑似重复 ')+incoming.filter(x=>x.dup).length+bi(' · Missing titles skipped: ',' 条 · 缺题名跳过 ')+skipped.length
 show(bi('Review import','确认导入'),'<section><p>'+caption+'</p><small>'+bi('Possible duplicates start unchecked. Select a different edition to keep it separately.','疑似重复项默认不勾选。如属不同版本，可以勾选后分别保存。')+'</small>'+incoming.map(({e,dup},i)=>'<label class="part"><input class="take15" type="checkbox" value="'+i+'" '+(dup?'':'checked')+'><span>'+esc(e.title)+'<small>'+esc(recordLabel(e))+'</small>'+(dup?'<small>'+bi('Possible duplicate: ','疑似重复：')+esc(dup.title)+'</small>':'')+'</span></label>').join('')+'</section><footer>'+btn('back15',bi('Cancel','取消'),'X')+btn('commit15',bi('Import selected','导入勾选项'),'Check','primary')+'</footer>','large')
 const first=$('.take15')
 if(!first)return
 first.parentElement.insertAdjacentHTML('beforebegin','<div class="bulk15 row">'+btn('resetImport',bi('Select new only','仅选非重复项'),'ListChecks')+btn('flipImport',tr('Select all'),'CheckCheck')+'<label class="row"><input type="checkbox" id="dups15">'+bi('Show duplicates only','只看疑似重复')+'</label><span id="total15" role="status"></span></div>')
 const items=$$('.take15')
 const refresh=()=>{
  const n=items.filter(el=>el.checked).length
  $('#total15').textContent=tr('Selected ')+n+' / '+items.length
  $('[data-a=flipImport] span').textContent=n===items.length?tr('Clear all'):tr('Select all')
 }
 $('#dups15').onchange=e=>items.forEach((el,i)=>el.parentElement.hidden=e.target.checked&&!incoming[i].dup)
 actions.resetImport=()=>{items.forEach((el,i)=>el.checked=!incoming[i].dup);refresh()}
 actions.flipImport=()=>{const select=items.some(el=>!el.checked);items.forEach(el=>el.checked=select);refresh()}
 items.forEach(el=>el.onchange=refresh);refresh()
}
Object.assign(actions,{
 profile15(){
  const profile=state.profile||{}
  const labels={name:bi('Name','姓名'),institution:bi('Institution','学校／单位'),department:bi('Department','院系'),position:bi('Position','岗位／职称'),interests:bi('Research interests','研究方向')}
  show(bi('Teacher profile','教师档案'),'<section><p>'+bi('Optional local fields. Not indexed or included in reference exports.','这些字段可选填，保存在本机，不进入全文检索或题录导出。')+'</p>'+Object.entries(labels).map(([key,label])=>lab('profile-'+key,label,profile['teacher.'+key]?.value||'',250)).join('')+'</section><footer>'+btn('back15',bi('Cancel','取消'),'X')+btn('saveProfile15',bi('Confirm and save','确认保存'),'Check','primary')+'</footer>')
  actions.saveProfile15=async()=>{
   const next={}
   for(const key of Object.keys(labels)){
    const id='teacher.'+key,value=$('#profile-'+key).value.trim()
    next[id]=profile[id]?.value===value?profile[id]:{value,confirmed:Date.now(),source:'manual'}
   }
   state.profile=next;changed(false)
   if(await flush())await catalog()
  }
 },
 group15(key){const e=getEntry(shelf.id);shelf.q=key==='folder'?e.folder:tags(e.tags)[+key];shelf.filter='all';return catalog()},
 catalog,back15:()=>catalog(),bibliography,
 clearSearch(){
  if(shelf.q)shelf.q=''
  else shelf.reading=''
  shelf.top=0;return catalog()
 },
 tab15(f){if(f==='all')shelf.q='';shelf.filter=f;shelf.top=0;$('.kbList').scrollTop=0;return catalog()},
 returnList(){modal.classList.remove('detailOpen');($('.hit15[aria-pressed=true]')||$('#query15')).focus({preventScroll:true})},
 select15(id){
  shelf.id=id;$$('.hit15').forEach(el=>el.setAttribute('aria-pressed',el.dataset.a==='select15:'+id));detailEntry(getEntry(id))
  for(const el of $$('.hit15'))el.tabIndex=el.dataset.a==='select15:'+id?0:-1
  if(innerWidth<=860){modal.classList.add('detailOpen');$('.listBack').focus({preventScroll:true});modal.scrollTop=0}
 },
 related15:id=>focusEntry(getEntry(id)),
 entry:k=>editEntry(newEntry(k==='note'&&['teaching','policy'].includes(shelf.filter)?shelf.filter:k)),edit15:id=>editEntry(getEntry(id)),
 annotate15:id=>editEntry({...newEntry('note'),related:id}),
 async save15(force){
  const e=entryForm()
  if(!e)return
  const dup=duplicate(e)
  if(dup&&!force){
   fail(bi('Possible duplicate. Check the edition: ','疑似重复，请核对版本：')+dup.title)
   $('#warning').insertAdjacentHTML('beforeend',btn('save15:force',bi('Save separately','仍分别保存'),'Plus'));return
  }
  await commitEntry(e)
 },
 async favorite15(id){const e=getEntry(id);e.star=!e.star;await saveEntries([e]);await refreshLibrary()},
 async hide15(id){const e=getEntry(id);e.archived=!e.archived;await saveEntries([e]);await refreshLibrary();say(e.archived?bi('Restore this entry from Archived.','条目已归档，可从归档列表恢复。'):bi('Entry restored','条目已恢复'))},
 async pin15(id){
  const pins=project.pins??=[]
  if(isPinned(getEntry(id)))pins.splice(pins.indexOf(id),1);else pins.push(id)
  changed(false);await flush();await refreshLibrary()
 },
 async revisions(id){
  const past=await call('entryVersions',{id})
  show(tr('Version history'),'<section>'+past.map((e,j)=>'<details><summary>'+esc(when(e.updated)+' · '+e.title)+'</summary><p>'+esc(recordLabel(e))+'</p><p class="note15">'+esc(e.body)+'</p>'+(j?btn('revive15:'+j,bi('Restore as a new entry','恢复为新条目'),'History'):'')+'</details>').join('')+'</section><footer>'+btn('related15:'+id,bi('Back','返回'),'ArrowLeft')+'</footer>')
  actions.revive15=async j=>{
   const e={...past[j],id:uid(),files:[],archived:false,updated:Date.now()}
   await saveEntries([prepare(e)]);await focusEntry(e)
  }
 },
 attach15:id=>attachPDF(getEntry(id)),index15:(id,key)=>attachPDF(getEntry(id),getEntry(id).files.find(f=>f.id===key)),
 inspect15(){
  const s=locating
  const details=s.e
  const target=$('#attached15').value,physical=+$('#page15').value
  const restore={...s.ref,printed:$('#printed')?.value||'',file:target,physical}
  show(details.title,'<section><p>'+esc(recordLabel(details))+'</p><p class="formatted">'+esc(details.csl?renderCitations([{entry:details,ref:{}}],paper?.style||'gb').lines[0]:details.title)+'</p><p class="note15">'+esc(details.body)+'</p></section><footer>'+btn('resumeLocator',bi('Return to location','返回这处引文'),'ArrowLeft','primary')+'</footer>')
  actions.resumeLocator=()=>locateEntry(details,restore,s.index,target,physical,s.memo)
 },
 cite15:id=>locateEntry(getEntry(id)),page15:(id,f,n)=>startReading(id,f,+n),
 async show15(){
  const s=locating,key=$('#attached15').value,n=+$('#page15').value,view=$('#scan15'),t=++s.ticket
  $('#page15').disabled=!key
  s.file=key;s.page=n;s.ready=!key;view.hidden=!key;view.textContent=''
  if(!key)return
  if(!Number.isInteger(n)||n<1)throw Error(tr('Enter a page number in range.'))
  view.textContent=tr('Loading page…')
  try{
   const res=await call('preview',{project:s.e.id,id:key,page:n})
   if(s!==locating||t!==s.ticket)return
   view.innerHTML='<img src="data:image/jpeg;base64,'+res.data+'" alt="PDF '+n+' / '+res.total+'">'
   $('#page15').max=res.total;view.scrollTop=0;s.ready=true
  }catch(e){view.textContent=tr('Preview unavailable. Check the file format or open the copy in Finder.');throw e}
 },
 place15(){
  const s=locating,k=uid(),pos=s.index??caret.index+caret.length
  if(!s.ready||s.file&&+$('#page15').value!==s.page)throw Error(bi('Open the PDF page before citing it.','请先查看相应的 PDF 页。'))
  const printed=$('#printed').value.trim()
  const entryRef={...s.ref,entry:s.e.id,printed,file:s.file,physical:s.file?s.page:null}
  if(s.memo){closeDlg();fromReader(s.memo,entryRef);return}
  paper.refs[k]=entryRef
  closeDlg();writeAt(new Delta().insert({source13:k}),pos,s.index===null?0:1)
 },
 async bibImport(){
  const f=await call('readBibliography')
  if(f)importPreview(f.text,f.ext)
 },
 async commit15(){
  const chosen=$$('.take15:checked').map(c=>incoming[+c.value].e)
  if(!chosen.length)throw Error(bi('Select at least one record.','请至少选择一条题录。'))
  await saveEntries(chosen);await focusEntry(chosen[0]);say(bi('Imported: ','已导入：')+chosen.length)
 },
 bibExport(){
  if(!shelf.list||$('#query15')?.value!==shelf.q)throw Error(bi('Wait for the current search to finish.','请等待本次检索完成。'))
  const refs=structuredClone(shelf.list.filter(e=>e.csl))
  if(!refs.length)return
  show(bi('Export references','导出题录'),'<section><p>'+bi('References in the filtered list: ','当前筛选范围内的题录：')+refs.length+'</p><div class="exportChoices">'+btn('flipExport',tr('Clear all'),'List')+'<span id="exportCount" role="status"></span></div><div class="exportRows">'+refs.map((e,i)=>'<label class="row"><input class="exportRow" type="checkbox" checked value="'+i+'"><span>'+esc(e.title)+'</span></label>').join('')+'</div><small>'+bi('Only bibliographic metadata, including abstracts. No files or private notes.','仅导出书目元数据（含摘要），不附文件和个人笔记。')+'</small>'+[['json','CSL-JSON'],['ris','RIS'],['bib','BibTeX']].map(([k,n])=>btn('exchange:'+k,n,'Download','wide')).join('')+'</section>')
  const selected=()=>$$('.exportRow:checked').map(input=>refs[+input.value])
  const refresh=()=>{
   const n=selected().length
   $('#exportCount').textContent=tr('Selected ')+n+' / '+refs.length
   $('[data-a=flipExport] span').textContent=n===refs.length?tr('Clear all'):tr('Select all')
   $$('[data-a^="exchange:"]').forEach(b=>b.disabled=n===0)
  }
  actions.flipExport=()=>{const checked=selected().length!==refs.length;$$('.exportRow').forEach(b=>b.checked=checked);refresh()}
  $('.exportRows').onchange=refresh;refresh()
  actions.exchange=async ext=>{const items=selected();if(items.length&&await call('export',{ext,title:'References',body:base64(exchange(items,ext))}))closeDlg()}
 }
})
