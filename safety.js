// Keep work in progress separate from confirmed library records.
const pendingEntries=()=>state.pendingEntries||{}
function recoveryList(withPages=true){
 const pages=withPages?pageRecovery():''
 const rows=Object.values(pendingEntries())
 if(!rows.length)return pages
 return '<div class="recoverList"><small>'+bi('Unfinished entries','未提交的草稿')+'</small>'+rows.map(d=>btn('resumeEntry:'+d.id,d.values.entryTitle||kindNames()[d.kind],'FilePenLine','wide')).join('')+'</div>'+pages
}
function bindEntryDraft(e){
 const fields=$$('.edit15 input,.edit15 select,.edit15 textarea')
 const draft=pendingEntries()[e.id]
 if(draft)for(const field of fields)if(Object.hasOwn(draft.values,field.id))field.value=draft.values[field.id]
 const mark=()=>{
  state.pendingEntries??={}
  state.pendingEntries[e.id]={id:e.id,kind:e.kind,base:e.updated,values:Object.fromEntries(fields.map(f=>[f.id,f.value]))}
  changed(false)
 }
 for(const f of fields){
  f.addEventListener('input',()=>{
   if(f.hasAttribute('aria-invalid')){
    f.removeAttribute('aria-invalid');f.removeAttribute('aria-describedby')
    $('#fieldIssue')?.remove()
   }
   mark()
  })
 }
 updateDraftState()
}
function updateDraftState(){
 const label=$('#draftState')
 if(!label)return
 const pending=!!pendingEntries()[editing.id]
 label.textContent=pending?(saveFailed?bi('Draft not saved','草稿未保存'):dirty?bi('Saving draft…','正在暂存…'):bi('Draft saved · not filed','草稿已暂存，尚未入库')):bi('Entry editor','编辑条目')
 $('#discardEntry').hidden=!pending
}
function invalidField(id,message){
 const input=$('#'+id)
 if(input.closest('details'))input.closest('details').open=true
 $('#fieldIssue')?.remove()
 $$('.edit15 [aria-invalid]').forEach(n=>{n.removeAttribute('aria-invalid');n.removeAttribute('aria-describedby')})
 input.insertAdjacentHTML('afterend','<small role="alert" id="fieldIssue">'+esc(message)+'</small>')
 input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby','fieldIssue')
 input.focus({preventScroll:true});input.scrollIntoView({block:'center'})
 return false
}
async function discardEntry(){
 if(!$('#discardConfirm')||$('#warning').hidden){
  $('#warning').hidden=false
  $('#warning').innerHTML=bi('Discard the unfinished changes?','确定放弃未提交的修改？')+btn('discardEntry',bi('Discard','确认放弃'),'Trash2').replace('<button','<button id="discardConfirm"')+btn('dismiss',bi('Keep editing','继续编辑'),'Pencil')
  $('#warning').scrollIntoView({block:'center'});return
 }
 const d=pendingEntries()[editing.id]
 delete state.pendingEntries[editing.id]
 changed(false)
 if(!await flush()){state.pendingEntries[editing.id]=d;changed(false);return}
 return catalog()
}
function citationProblems(){
 const rows=[...new Set(refList().map(r=>r.entry).filter(Boolean))]
 return rows.map(e=>{
  const c=e.csl,missing=[]
  if(!c.author?.length)missing.push(bi('author','作者'))
  if(!year(c))missing.push(bi('year','年份'))
  if(c.type==='document')missing.push(bi('document type','文献类型'))
  if(c.type==='book'&&!c.publisher)missing.push(bi('publisher','出版社'))
  if(c.type==='article-journal'){
   if(!c['container-title'])missing.push(bi('journal','期刊'))
   if(!c.page&&!c.number)missing.push(bi('pages or article number','页码或文章号'))
  }
  return missing.length?'<li>'+esc(e.title)+' · '+missing.join(bi(', ','、'))+'</li>':''
 }).join('')
}
function reviewWarnings(){
 const issues=citationProblems()
 const refs=refList(),conflicts=metadataConflicts(refs)
 const quotes=refs.filter(r=>r.ref?.excerpt&&!r.ref.printed)
 const text=plain(paper.ops)
 const flattened=/〔[^〕\n]*·[^〕\n]*〕/.test(text)
 const imported=paper.sourceTextOnly
 if(!issues&&!flattened&&!imported&&!conflicts.length&&!quotes.length)return ''
 return '<div class="reviewWarning"><b>'+bi('Review before sharing','交付前请核对')+'</b>'+
 (conflicts.length?'<p class="mixedVersions">'+bi('Historical and updated records will be listed separately: ','同一文献有历史题录和新题录，将分别著录：')+conflicts.map(id=>esc(getEntry(id).title)).join(' · ')+'</p>':'')+
 (quotes.length?'<p class="quoteWarning">'+bi('Check quotation marks and missing printed pages: ','原文摘录缺少印刷页码，请核对引号和出处：')+quotes.map(r=>esc(r.entry?.title||r.label)+(r.ref.physical?' (PDF '+r.ref.physical+')':'')).join(' · ')+'</p>':'')+
 (issues?'<p>'+bi('Metadata to check','以下著录项待核对')+'</p><ul>'+issues+'</ul>':'')+
 (flattened?'<p>'+bi('Some citations look like plain text. Reconnect them to include them in the bibliography.','发现疑似纯文字引文，需重新关联才能生成书目。')+'</p>':'')+
 (imported?'<p>'+bi('Imported Word text. Original footnotes and bibliography links were not rebuilt.','此稿由 Word 提取正文，原脚注和书目关联没有恢复。')+'</p>':'')+'</div>'
}
// Restore the metadata used by the saved version without changing the shared entry.
function restoreVersion(v,useCurrent=false){
 const refs=structuredClone(v.refs)
 if(useCurrent)for(const r of Object.values(refs))delete r.snapshot
 // Older checkpoints stored one copy per entry; never overwrite a per-citation snapshot.
 if(!useCurrent)for(const ref of Object.values(refs)){
  if(ref.entry&&!ref.snapshot&&v.citedMetadata?.[ref.entry])ref.snapshot=v.citedMetadata[ref.entry]
 }
 addDoc({...fresh(),question:v.question,title:(v.title||tr('Untitled'))+tr(' (restored)'),style:v.style,ops:structuredClone(v.ops),refs,sourceTextOnly:v.sourceTextOnly})
}
function chooseVersion(i){
 const v=paper.versions[i]
 const changedRefs=[]
 const seen=new Set()
 for(const ref of Object.values(v.refs)){
  const id=ref.entry,c=ref.snapshot||v.citedMetadata?.[id],key=c&&metadataKey(c)
  if(!c||seen.has(key)||metadataKey(getEntry(id)?.csl)===key)continue
  seen.add(key);changedRefs.push([id,c])
 }
 if(!changedRefs.length)return restoreVersion(v)
 show(bi('Reference data has changed','共享题录已有修改'),'<section><p>'+bi('Choose metadata for the restored draft. The shared library will not change.','选择恢复稿使用的题录。个人知识库保持不变。')+'</p>'+
 changedRefs.map(([id,c])=>'<p>'+esc(c.title+' → '+(getEntry(id)?.title||'—'))+'</p>').join('')+
 btn('restoreChoice:original',bi('Use saved metadata','按保存时的题录恢复'),'History','primary')+btn('restoreChoice:current',bi('Use current metadata','采用当前题录'),'BookOpen')+'</section>')
 actions.restoreChoice=mode=>restoreVersion(v,mode==='current')
}
Object.assign(actions,{
 resumeEntry(id){
  const d=pendingEntries()[id]
  const e=getEntry(id)||{...newEntry(d.kind),id}
  editEntry(e)
 },
 discardEntry
})
async function commitEntry(e){
 if(importing)return
 importing=true
 const form=$('.edit15')
 form.inert=true
 const buttons=$$('#modal button')
 buttons.forEach(b=>b.disabled=true)
 try{
  if(!await flush())return
  const entries=state.entries.slice(),at=entries.findIndex(x=>x.id===e.id)
  if(at<0)entries.unshift(e);else entries[at]=e
  const drafts={...pendingEntries()};delete drafts[e.id]
  await call('save',{raw:JSON.stringify({...state,entries,pendingEntries:drafts})})
  state.entries=entries;state.pendingEntries=drafts
  refreshEntryLabels()
  if(at<0)await focusEntry(e)
  else{shelf.id=e.id;await catalog()}
 }finally{form.inert=false;buttons.forEach(b=>b.disabled=false);importing=false}
}

