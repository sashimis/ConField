// Native drag URLs stay in AppKit. The web view handles only local batch IDs and metadata.
let pendingFiles=null
function acceptsFiles(){
 return state&&!locked&&!importing&&!pendingFiles&&(!modal.open||modal.classList.contains('kb')||modal.classList.contains('library-dialog'))
}
function fileHover(visible){
 $('#dragCue')?.remove()
 if(!visible)return
 const overlay=document.createElement('div')
 overlay.id='dragCue'
 const ok=acceptsFiles()
 overlay.className=ok?'':'busy'
 overlay.innerHTML='<div>'+ico(ok?'FolderInput':'CircleAlert',38)+'<strong>'+
   (ok?bi('Drop to review files','松开以预览导入'):bi('Finish the current task first','请先完成当前操作'))+'</strong>'+
   (ok?'<span>'+bi('Nothing is copied until you confirm.','确认前不复制文件。')+'</span>':'')+'</div>'
 ;(modal.open?modal:document.body).append(overlay)
}
function dropLimit(){fileHover(false);fail(bi('Select up to 100 files at a time.','每次最多选择 100 个文件，请分批导入。'))}
function dropProblem(code){
 return ({
  format:bi('Unsupported format','不支持此格式'),
  file:bi('Select a local file, not a folder or link','请选择本地文件，不支持文件夹或链接'),
  empty:bi('Empty file','文件为空'),
  large:bi('Bibliography exceeds 8 MB','题录文件超过 8 MB'),
  repeat:bi('Already in this batch','本批已包含该文件'),
  total:bi('Split bibliographies into smaller batches (8 MB and 1,500 records total).','请拆分题录：每批合计最多 8 MB、1,500 条。'),
  invalid:bi('Check the bibliography format and UTF-8 encoding','请核对题录格式与 UTF-8 编码')
 })[code]||bi('Cannot read file','无法读取文件')
}
async function reviewFiles(token,rows){
 fileHover(false)
 if(!acceptsFiles()){
  if(!pendingFiles&&!importing){
   fail(bi('Finish editing or close this dialog, then drop the files again.','请先保存或关闭当前窗口，再拖入文件。'))
   $('#warning')?.scrollIntoView({block:'center'})
  }
  return false
 }
 const fromLibrary=modal.open&&modal.classList.contains('kb')
 if(teachingOn&&!modal.open&&$('#reader').hidden&&currentClass().t&&rows.length===1&&!rows[0].error&&['docx','txt','md'].includes(rows[0].ext)){
  importing=true
  try{
   const data=await call('batchTeaching',{token,index:rows[0].index})
   await actions.importTeaching(data)
  }catch(e){fail(e.message)}
  finally{await call('batchCancel',{token}).catch(()=>{});importing=false}
  return false
 }
 const fromSources=modal.open&&modal.classList.contains('library-dialog')
 const citing=modal.classList.contains('citing')
 const active=fromLibrary?getEntry(shelf.id):null
 const job=pendingFiles={token,rows,records:[],fromLibrary,fromSources,active}
 importing=true
 try{
  show(bi('Review import','确认导入'),'<section id="batchBody"><p role="status">'+bi('Reading file list…','正在读取文件清单…')+'</p></section><footer id="batchFoot"></footer>','large batchDialog',()=>{
   if(pendingFiles===job){
    pendingFiles=null
    call('batchCancel',{token}).then(()=>{
     if(!modal.open){
      if(fromLibrary)return catalog()
      if(fromSources)library(citing)
     }
    }).catch(()=>{})
   }
  })
  $('#modal header button').disabled=true
  let bytes=0
  for(const file of rows){
   if(file.error||file.kind!=='bib')continue
   if(bytes+file.size>8000000){file.error='total';continue}
   bytes+=file.size
   try{
    const {parsed,skipped}=importRecords(file.ext,await call('batchRead',{token,index:file.index}))
    if(!parsed.length){file.error='invalid';continue}
    if(job.records.length+parsed.length>1500){file.error='total';continue}
    const existing=state.entries.concat(job.records.map(r=>r.entry))
    file.records=parsed.map(entry=>{
     const record={entry,duplicate:!!duplicate(entry,existing)}
     existing.push(entry);job.records.push(record)
     return record
    })
    file.skipped=skipped.length
   }catch{file.error='invalid'}
  }
  renderBatch(job)
  $('#modal header button').disabled=false
  return true
 }catch(e){
  pendingFiles=null;closeDlg();fail(e.message);return false
 }finally{importing=false}
}
function renderBatch(job){
 const {rows,active,fromLibrary}=job
 const projects=state.projects.filter(p=>!p.archived&&(!p.personal||p===project))
 const projectOptions=Object.fromEntries(projects.map(p=>[p.id,workspaceName(p)]))
 if(!project){
  projectOptions.personal=bi('Independent drafts','独立文稿')
  projectOptions.new=tr('New project')
 }
 const itemText=f=>'<span class="dropName">'+ico(types[f.kind]?.[1]||'FileText')+'<span>'+esc(f.name)+'<small>'+esc(f.ext.toUpperCase())+' · '+sizeText(f.size)+'</small></span></span>'
 const files=rows.map(f=>{
  if(f.error)return '<div class="dropRow bad">'+itemText(f)+'<small>'+dropProblem(f.error)+'</small></div>'
  if(f.kind==='bib'){
   const picked=f.records.filter(r=>!r.duplicate).length
   return '<details class="dropBib" open><summary>'+esc(f.name)+' · '+f.records.length+bi(f.records.length===1?' reference':' references',' 条题录')+
    (picked<f.records.length?' · '+(f.records.length-picked)+bi(f.records.length-picked===1?' possible duplicate':' possible duplicates',' 条疑似重复'):'')+
    (f.skipped?' · '+f.skipped+bi(' missing titles skipped',' 条缺题名已跳过'):'')+'</summary><div class="dropEntries">'+f.records.map(r=>'<label><input type="checkbox" data-record="'+r.entry.id+'" '+(r.duplicate?'':'checked')+'><span>'+esc(r.entry.title)+'<small>'+(r.duplicate?bi('Possible duplicate · ','疑似重复 · '):'')+esc(recordLabel(r.entry))+'</small></span></label>').join('')+'</div></details>'
  }
  const pdf=f.kind==='pdf'
  const routes={project:bi('Project source','项目材料')}
  if(f.fromProject)delete routes.project
  if(pdf){
   routes.reference=bi('New reference','新建文献题录')
   if(state.entries.length||job.records.length)routes.attach=bi('Attach to an entry','挂到已有条目')
  }
  const dest=pdf&&(fromLibrary||!project||project.personal||f.fromProject)?'reference':'project'
  const title=f.name.replace(/\.[^.]+$/,'').slice(0,2000)
  return '<div class="dropRow" data-index="'+f.index+'"><label class="dropFile"><input type="checkbox" checked>'+itemText(f)+'</label>'+
    (pdf?'<select class="dropRoute" aria-label="'+esc(f.name+' · '+bi('Destination','用途'))+'">'+Object.entries(routes).map(([k,t])=>'<option value="'+k+'" '+(dest===k?'selected':'')+'>'+t+'</option>').join('')+'</select>'+
    '<div class="pdfChoice"><label class="dropTitle">'+bi('Title','题名')+'<input type="text" maxlength="2000" value="'+esc(title)+'"></label><label class="dropTarget">'+bi('Attach to','目标条目')+'<select></select></label></div>':'<span class="fixedRoute">'+tr(types[f.kind][0])+' · '+routes.project+'</span>')+'</div>'
 }).join('')
 $('#batchBody').innerHTML='<div id="batchProject">'+selectField('batchDestination',bi('Save sources to','材料保存到'),projectOptions,project?.id||'new')+
  (project?'':field('batchNew',tr('Project name'),$('#first')?.value||''))+
  field('batchGroup',bi('Session or case ID (optional)','统一场次或个案代号（可选）'),'',64)+'</div>'+
  '<p class="dropExplain">'+(rows.some(f=>f.fromProject)
   ?bi('The library keeps a separate copy. Existing project footnotes stay unchanged.','个人知识库将另存一份附件，已有的项目材料和脚注保持不变。')
   :bi('Originals stay in place. References go to your personal library.','只复制文件，不移动原件。文献题录进入个人知识库。'))+'</p>'+
  '<div id="batchRows">'+files+'</div><small id="batchHint">'+bi('Review filenames used as titles before exporting. Check authors, year and edition manually.','文献题名默认取自文件名。导出前请核对隐私信息，并补全作者、年份和版本。')+'</small>'
 $('#batchFoot').innerHTML='<span id="batchCount" role="status"></span><span class="grow"></span>'+btn('close',bi('Cancel','取消'),'X')+btn('commitBatch',bi('Import selected','确认导入'),'Import','primary')
 function update(){
  const records=selectedRecords(job)
  const targets=records.concat(state.entries.filter(e=>!e.archived))
  let sources=0,pdfs=0,attachments=0
  for(const row of $$('.dropRow[data-index]')){
   const enabled=row.querySelector('input').checked,mode=row.querySelector('.dropRoute')
   if(!mode){if(enabled)sources++;continue}
   mode.disabled=!enabled
   const isAttach=mode.value==='attach'
   row.querySelector('.pdfChoice').hidden=!enabled||mode.value==='project'
   row.querySelector('.dropTitle').hidden=isAttach
   row.querySelector('.dropTarget').hidden=!isAttach
   if(!enabled)continue
   if(mode.value==='project'){sources++;continue}
   attachments++
   if(!isAttach){pdfs++;continue}
   const select=row.querySelector('.dropTarget select'),old=select.value
   const selected=old||(row.dataset.wasAttached||targets.length!==1?'':active?.id)
   row.dataset.wasAttached='1'
   select.replaceChildren(new Option(bi('Choose an entry','选择条目'),''))
   const choices=document.createDocumentFragment()
   for(const e of targets)choices.append(new Option(e.title+' · '+kindNames()[e.kind]+(recordLabel(e)?' · '+recordLabel(e):''),e.id))
   select.append(choices)
   if(selected&&targets.some(e=>e.id===selected))select.value=selected
  }
  $('#batchProject').hidden=!sources
  if($('#batchNew'))$('#batchNew').parentElement.hidden=$('#batchDestination').value!=='new'
  $('#batchHint').hidden=!pdfs
  $('#batchCount').textContent=batchCounts(sources,pdfs+records.length,attachments)
  $('[data-a=commitBatch]').disabled=!(sources+pdfs+attachments+records.length)
 }
 $('#batchBody').onchange=ev=>{if(!ev.target.matches('.dropTitle input,#batchNew,#batchGroup,.dropTarget select'))update()}
 update()
}
function batchCounts(sources,records,pdfs){
 return isChinese()?'项目材料 '+sources+' 项 · 新题录 '+records+' 条 · PDF 附件 '+pdfs+' 份':'Project files: '+sources+' · New references: '+records+' · PDFs attached: '+pdfs
}
function selectedRecords(job){
 const ids=new Set($$('[data-record]:checked').map(el=>el.dataset.record))
 return job.records.filter(r=>ids.has(r.entry.id)).map(r=>r.entry)
}
function batchPlan(job){
 const records=selectedRecords(job),edits=new Map(records.map(e=>[e.id,e]))
 const files=[]
 for(const row of $$('.dropRow[data-index]')){
  if(!row.querySelector('input').checked)continue
  const file=job.rows[+row.dataset.index],mode=row.querySelector('.dropRoute')?.value||'project'
  let id
  if(mode==='attach'){
   const target=row.querySelector('.dropTarget select')
   id=target.value
   if(!id){target.focus();throw Error(bi('Choose the record for this PDF.','请选择该 PDF 的目标条目。'))}
  }
  if(mode==='reference'){
   const input=row.querySelector('.dropTitle input')
   if(!input.value.trim()){input.focus();throw Error(bi('Enter the PDF title.','请填写 PDF 的题名。'))}
   const entry=newEntry('reference',input.value.trim(),{type:'document'})
   id=entry.id;edits.set(id,entry)
  }
  files.push({file,mode,id})
 }
 let dest=null,created=false
 if(files.some(f=>f.mode==='project')){
  const id=$('#batchDestination').value
  const p=id==='personal'?writingShelf():state.projects.find(i=>i.id===id&&!i.archived)
  if(p)dest={...p,items:[...p.items],updated:Date.now()}
  else if(id==='personal'){
   dest=personalShelf();dest.docs.push(fresh(bi('Draft 1','文稿 1')));created=true
  }
  else if(id==='new'){
   const name=$('#batchNew').value.trim()
   if(!name||state.projects.some(p=>!p.personal&&p.name===name)){
    $('#batchNew').focus()
    throw Error(name?tr('A project with this name already exists. Choose another name.'):tr('Enter a project name.'))
   }
   dest={id:uid(),name,items:[],docs:[fresh()],updated:Date.now(),favorites:[],templates:[]}
   created=true
  }else throw Error(bi('Choose a project.','请选择项目。'))
  if(dest.personal&&!dest.docs.length){
   const doc=fresh(bi('Draft 1','文稿 1'))
   dest.docs=[doc];dest.active=doc.id
  }
 }
 return {dest,created,files,edits,group:$('#batchGroup').value.trim()}
}
async function commitBatch(){
 const job=pendingFiles
 if(!job||importing||$('[data-a=commitBatch]')?.disabled)return
 const {dest,created,files,edits,group}=batchPlan(job)
 const token=job.token
 importing=true
 let committed=false,added=0
 const notices=[],toIndex=[]
 const progress=message=>{$('#batchProgress').textContent=message}
 try{
  $('#modal header button').disabled=true
  $('#batchBody').innerHTML='<p role="status" id="batchProgress"></p>'
  $('#batchFoot').innerHTML=''
  if(!await flush())throw Error(bi('Save the current workspace before importing.','请先保存当前工作区，再重新导入。'))
  for(const [n,{file,mode,id}] of files.entries()){
   progress(bi('Copying ','正在复制 ')+(n+1)+' / '+files.length+' · '+file.name)
   let known
   if(mode==='project')known=dest.items
   else if(mode==='attach')known=(edits.get(id)||getEntry(id)).files
   else known=[...state.entries.filter(e=>e.csl),...edits.values()].flatMap(e=>e.files)
   const out=await call('batchCopy',{token,index:file.index,project:id||dest.id,known:known.map(f=>f.digest).filter(Boolean)})
   if(out.error||out.duplicate){
    if(mode==='reference')edits.delete(id)
    notices.push(out.error||file.name+bi(' · Duplicate copy skipped',' · 相同副本已跳过'))
    continue
   }
   if(file.fromProject)out.name=file.name
   if(mode==='project'){
    itemOf(dest,out.name,out.kind,{...out,group});added++
   }else{
    const entry=edits.get(id)||structuredClone(getEntry(id))
    entry.files.push(out);entry.updated=Date.now()
    edits.set(id,entry);toIndex.push({entry,out})
   }
  }
  progress(bi('Saving…','正在保存…'))
  const incoming=[...edits.values()].map(prepare)
  const entries=incoming.concat(state.entries.filter(e=>!edits.has(e.id)))
  const projects=added?(created?[dest,...state.projects]:state.projects.map(p=>p.id===dest.id?dest:p)):state.projects
  capture()
  // Publish the proposed workspace only after SQLite accepts the entire batch.
  if(added||incoming.length){
   await call('batchCommit',{token,raw:JSON.stringify({...state,entries,projects})})
   committed=true
   state.entries=entries;state.projects=projects
   if(added&&dest.id===project?.id)project=dest
  }else await call('batchCancel',{token})
  pendingFiles=null
  for(const [i,{entry,out}] of toIndex.entries()){
   progress(bi('Indexing PDFs ','正在建立 PDF 索引 ')+(i+1)+' / '+toIndex.length)
   try{
    const info=await call('indexPdf',{project:entry.id,id:out.id,digest:out.digest})
    out.index=info
    out.status=info.text?info.text+' / '+info.total+' '+bi('pages with text','页有文本'):bi('No text layer. OCR not available.','没有文本层，暂不支持 OCR。')
    if(!info.text||info.indexed<info.total)notices.push(out.name+' · '+out.status)
   }catch{notices.push(out.name+bi(' · Saved without an index. Reindex in the library.',' · 副本已保存，请在知识库重建索引。'))}
  }
  if(toIndex.length){changed(false);if(!await flush())notices.push(bi('Retry saving the index status.','索引状态未保存，请重试。'))}
  if(added&&dest.id!==project?.id){enter(dest);changed(false);await flush()}
  else{nav();if(paper)counters();else renderHome(viewingArchive)}
  const skipped=job.rows.filter(f=>f.error)
  for(const f of skipped)notices.push(f.name+' · '+dropProblem(f.error))
  const total=job.records.filter(r=>edits.has(r.entry.id)).length+files.filter(f=>f.mode==='reference'&&edits.has(f.id)).length
  const info=batchCounts(added,total,toIndex.length)
  show(bi('Import results','导入结果'),'<section><b>'+info+'</b>'+(added?'<p>'+esc(workspaceName(dest))+'</p>':'')+notices.map(t=>'<p>'+esc(t)+'</p>').join('')+'</section><footer>'+btn('close',bi('Done','完成'),'Check')+(added?btn('library',tr('All sources'),'LibraryBig','primary'):'')+(incoming.length?btn('related15:'+incoming[0].id,bi('View in library','查看知识库'),'BookOpen',added?'':'primary'):'')+'</footer>')
 }catch(e){
  if(!committed)await call('batchCancel',{token}).catch(()=>{})
  pendingFiles=null;closeDlg()
  fail((committed?bi('Files saved. ','文件已保存。'):bi('Import canceled. ','未完成导入。'))+(e.message||String(e)))
 }finally{importing=false}
}
Object.assign(actions,{commitBatch,chooseFiles:()=>call('chooseFiles'),
 async promotePDF(){
  const item=sourceSession.item
  closeDlg()
  if(!await call('projectPDF',{project:project.id,id:item.id,digest:item.digest,name:item.name}))throw Error(bi('Try again after the current import.','请等当前导入完成后重试。'))
 }
})
