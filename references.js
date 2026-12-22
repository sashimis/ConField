const bi=(en,zh)=>isChinese()?zh:en
const styleNames={gb:'GB/T 7714—2025',note:'GB/T 7714—2025',apa:'APA 7',chicago:'Chicago 18'}
const styleFiles={gb:'china-national-standard-gb-t-7714-2025-numeric',note:'china-national-standard-gb-t-7714-2025-note',apa:'apa',chicago:'chicago-author-date'}
const kindNames=()=>({reference:bi('References','参考文献'),note:bi('Notes','知识笔记'),teaching:bi('Teaching','教学资料'),policy:bi('Policies','制度资料')})
const refTypes=()=>({document:bi('Document · review metadata','文档 · 待编目'),'article-journal':bi('Journal article','期刊文章'),book:bi('Book','图书'),chapter:bi('Book chapter','书中章节'),thesis:bi('Thesis','学位论文'),report:bi('Report','报告'),'paper-conference':bi('Conference paper','会议论文'),webpage:bi('Web page','网页')})
const getEntry=id=>state.entries.find(e=>e.id===id)
const year=c=>String(c?.issued?.['date-parts']?.[0]?.[0]||c?.issued?.literal||'')
const people=a=>(a||[]).map(p=>p.literal||[p.family,p.given].filter(Boolean).join(', ')).join('; ')
const parsePeople=s=>s.split(/[;；\n]/).map(v=>v.trim()).filter(Boolean).map(n=>{
 const [family,...rest]=n.split(/[,，]/).map(v=>v.trim())
 return family&&rest.join('')?{family,given:rest.join(', ')}:{literal:n}
})
const cleanId=s=>String(s||'').trim().toLowerCase().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/,'')
const shortAuthor=c=>c.author?.[0]?.family||c.author?.[0]?.literal||c.title
function recordLabel(e){
 if(!e.csl){
  const d=e.detachedPage
  return [e.issuer,e.date,e.folder,d&&bi('PDF removed','原 PDF 已移除'),d?.physical&&'PDF '+d.physical,d?.printed&&bi('Printed p. ','印刷页 ')+d.printed].filter(Boolean).join(' · ')
 }
 const c=e.csl
 return [people(c.author),year(c),c.edition&&bi('Edition ','版次 ')+c.edition,c['container-title']||c.publisher,
  c.ISBN?'ISBN '+c.ISBN:c.DOI?'DOI '+c.DOI:'',e.files?.length?'PDF × '+e.files.length:''].filter(Boolean).join(' · ')
}
function newEntry(kind,title='',csl={}){
 const id=uid()
 return {id,kind,title,folder:'',tags:'',body:'',updated:Date.now(),files:[],related:'',...(kind==='reference'?{csl:{...csl,id,title,type:csl.type||'article-journal'}}:{})}
}
function prepare(e){
 if(e.csl){e.csl.id=e.id;e.csl.title=e.title}
 e.search=[recordLabel(e),e.csl?.DOI,e.csl?.ISBN,e.csl?.abstract,e.csl?.keyword,e.csl?.translator&&people(e.csl.translator),...e.files.map(f=>f.name)].filter(Boolean).join(' ')
 return e
}
function duplicate(e,list=state.entries){
 if(!e.csl)return
 const neat=s=>String(s||'').normalize('NFKC').replace(/[\s\-:.,，。]/g,'').toLowerCase()
 return list.find(x=>{
  if(x.id===e.id||!x.csl)return false
  const a=e.csl,b=x.csl
  if(a.DOI&&b.DOI)return cleanId(a.DOI)===cleanId(b.DOI)
  if(a.ISBN&&b.ISBN&&a.type==='book'&&b.type==='book')return neat(a.ISBN)===neat(b.ISBN)
  return neat(a.title)===neat(b.title)&&year(a)===year(b)&&neat(people(a.author))===neat(people(b.author))&&neat(a.edition)===neat(b.edition)
 })
}
// Import only bibliographic fields. Never copy a manager's local paths, notes or attachments.
const textFields=['title','type','container-title','publisher','publisher-place','volume','issue','page','edition','DOI','ISBN','ISSN','URL','language','genre','collection-title','number','abstract','keyword','event-title','event-place','original-title','page-first','number-of-pages','shortTitle']
function importRecords(ext,raw){
 if(raw.length>8000000)throw Error(bi('Choose a file under 8 MB.','请选择小于 8 MB 的文件。'))
 const txt=raw.replace(/^\uFEFF/,'').trim()
 let rows
 try{
  rows=ext==='json'?JSON.parse(txt):new Cite(txt,{forceType:ext==='bib'?'@bibtex/text':'@ris/file'}).data
  if(!Array.isArray(rows))rows=[rows]
  if(!rows.length||rows.length>1500)throw Error()
 }catch{throw Error(bi('Select valid CSL-JSON, RIS or BibTeX with 1–1,500 records.','请选择包含 1 至 1,500 条题录的 CSL-JSON、RIS 或 BibTeX 文件。'))}
 const parsed=[],skipped=[]
 for(const [idx,row] of rows.entries()){
  if(!row||typeof row.title!=='string'||!row.title.trim()){skipped.push(idx+1);continue}
  const c={}
  for(const k of textFields)if(['string','number'].includes(typeof row[k]))c[k]=String(row[k]).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').trim()
  if(!/^[a-z][a-z-]*$/i.test(c.type||''))c.type='document'
  if(c.URL&&!/^https?:\/\//i.test(c.URL))delete c.URL
  if(c.DOI)c.DOI=cleanId(c.DOI)
  for(const k of ['author','editor','translator']){
   if(Array.isArray(row[k]))c[k]=row[k].filter(p=>p&&typeof p==='object').map(p=>Object.fromEntries(['family','given','literal','suffix','non-dropping-particle','dropping-particle'].filter(l=>typeof p[l]==='string').map(l=>[l,p[l]]))).filter(p=>p.literal||p.family)
  }
  for(const key of ['issued','accessed']){
   const date=row[key],parts=date?.['date-parts']
   if(Array.isArray(parts)&&parts[0]?.[0]&&parts.every(a=>Array.isArray(a)&&a.every(n=>Number.isFinite(Number(n)))))c[key]={'date-parts':parts.slice(0,2).map(a=>a.slice(0,3).map(Number))}
   else if(typeof date?.literal==='string')c[key]={literal:date.literal}
  }
  parsed.push(prepare(newEntry('reference',c.title,c)))
 }
 return {parsed,skipped}
}
function exchange(entries,ext){
 const items=entries.filter(e=>e.csl).map(e=>({...e.csl,id:e.id}))
 if(!items.length)throw Error(bi('No references to export.','没有可导出的文献。'))
 return ext==='json'?JSON.stringify(items,null,2):new Cite(items).format(ext==='ris'?'ris':'bibtex')
}
// Property order can change on a round trip through SQLite and Swift.
function metadataKey(csl){
 return JSON.stringify(csl,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
}
function metadataConflicts(refs){
 const seen=new Map(),conflicts=new Set()
 for(const {entry} of refs){
  if(!entry?.csl)continue
  const key=metadataKey(entry.csl)
  if(seen.has(entry.id)&&seen.get(entry.id)!==key)conflicts.add(entry.id)
  seen.set(entry.id,key)
 }
 return [...conflicts]
}
function renderCitations(refs,style){
 const items=new Map(),positions=[],versions=new Map()
 refs.forEach((r,i)=>{
  if(!r.entry?.csl)return
  const key=metadataKey(r.entry.csl)
  if(!versions.has(key))versions.set(key,'source-'+versions.size)
  const id=versions.get(key)
  items.set(id,{...r.entry.csl,id})
  const citeItem={id}
  if(r.ref.printed){citeItem.locator=r.ref.printed;citeItem.label='page'}
  positions.push({citationID:'ref'+i,citationItems:[citeItem],properties:{noteIndex:style==='note'?i+1:0}})
 })
 const markers=new Map()
 if(!items.size)return {markers,lines:[]}
 const engine=new CSL.Engine({
  retrieveItem:id=>structuredClone(items.get(id)),
  retrieveLocale:lang=>styles[lang.startsWith('zh')?'zh-CN.xml':'en-US.xml']
 },styles[styleFiles[style]+'.csl'])
 const formatted=engine.rebuildProcessorState(positions,'text')
 for(const [id,,value] of formatted){
  const index=Number(id.slice(3)),loc=refs[index].ref.printed
  markers.set(index,value.trim()+(style==='gb'&&loc?' ('+loc+')':''))
 }
 engine.setOutputFormat('text')
 // The note style uses a specific locator in footnotes. Retain the full
 // journal page range in the separate numbered bibliography.
 const lines=style==='note'?renderCitations(refs,'gb').lines:engine.makeBibliography()[1].map(line=>line.trim())
 if(lines.length!==items.size||markers.size!==positions.length)throw Error(bi('Review missing reference fields.','请补全题录后重新生成。'))
 return {markers,lines}
}
function collectReferences(){
 const refs=refList(),style=paper.style||'gb'
 if(refs.some(r=>!r.valid))throw Error(tr('Fix broken citations before exporting.'))
 const formatted=renderCitations(refs,style)
 return {refs,style,...formatted}
}
function styleBar(){
 return '<label class="row styleChoice">'+bi('Citation style','引用格式')+'<select id="citeStyle">'+Object.entries(styleNames).map(([k,name])=>'<option value="'+k+'" '+((paper.style||'gb')===k?'selected':'')+'>'+name+(k==='gb'?bi(' · Numbered',' · 顺序编码'):k==='note'?bi(' · Footnotes',' · 脚注'):'')+'</option>').join('')+'</select></label>'
}
const heading=()=>bi('References','参考文献')
function bibliography(){
 const {refs,style,markers,lines}=collectReferences()
 const counts=refs.length-markers.size
 show(heading(),'<section>'+styleBar()+reviewWarnings()+'<p class="caption">'+(isChinese()?lines.length+' 条文献 · '+markers.size+' 处文献引用 · '+counts+' 处材料脚注':lines.length+' references · '+markers.size+' citations · '+counts+' source notes')+'</p><div class="bibList">'+(lines.length?lines.map(line=>'<p>'+esc(line)+'</p>').join(''):'<p>'+bi('Cite a reference to add it here.','在文稿中引用文献后，书目会显示在这里。')+'</p>')+'</div><h3>'+bi('In this draft','正文引用预览')+'</h3>'+refs.map((r,i)=>btn('ref:'+i,(markers.get(i)||r.label)+(r.entry?'   ·   '+r.entry.title:''),'Quote','wide')).join('')+'<small>'+bi('Check source metadata, page numbers and venue requirements before submission.','格式由题录生成。提交前请核对版本、印刷页码及投稿要求。')+'</small></section><footer>'+btn('catalog:cite',bi('Cite a reference','引用文献'),'BookOpen')+btn('export',tr('Export'),'Download','primary')+'</footer>','large')
 $('#citeStyle').onchange=e=>{paper.style=e.target.value;changed();bibliography()}
}
function academicRef(ref,entry){
 const label=[shortAuthor(entry.csl),year(entry.csl),ref.printed?bi('p. ','页 ')+ref.printed:''].filter(Boolean).join(' · ')
 return {entry,ref,valid:true,label:label+' · '+entry.title,short:label.length>44?label.slice(0,41)+'…':label}
}
function demoRecords(){
 const ref=prepare(newEntry('reference',bi('Shared Reading Spaces: A Fictional Study','共享阅读空间：虚构研究示例'),{type:'book',author:[{literal:bi('Example Research Group','示例研究组')}],issued:{'date-parts':[[2025]]},publisher:bi('Example Press','示例出版社'),'publisher-place':bi('Example City','示例市')}))
 ref.tags=bi('sample, public space','示例，公共空间')
 const note=prepare(newEntry('note',bi('When is a seat available?','如何判断座位是否可用？')))
 note.body=bi('Compare the headcount with the number of desks occupied by personal items. Note the observation time.','对照在座人数与仅放置个人物品的座位数，记录观察时点。')
 note.related=ref.id
 const policy=prepare(newEntry('policy',bi('Course filing checklist · sample','课程归档清单 · 示例')))
 policy.issuer=bi('Fictional college','虚构学院');policy.body=bi('Practice only: keep the syllabus version and record when it was used.','仅供试用：保存课程大纲的版本，并记录适用学期。')
 return [ref,note,policy]
}
function sampleCitations(book,observation){
 const draft=fresh(bi('Reading notes · Citation example','读书笔记 · 引用示范'))
 draft.question=bi('How can we distinguish a vacant seat from an available one?','座位上没有人，就表示别人可以坐吗？')
 draft.style='note'
 draft.refs={one:{entry:book.id,printed:'19'},two:{entry:book.id,printed:'20'},observed:observation.refs.a,counts:observation.refs.b}
 draft.ops=new Delta()
  .insert(bi('A distinction in the literature','文献中的区分')).insert('\n',{header:1})
  .insert(bi('This fictional study counts readers and occupied desks separately.','这份虚构研究把在座人数和占用座位数分开记录。')).insert({source13:'one'})
  .insert(bi(' It also records what people leave behind when they step away.','研究者还记下读者暂时离开时留在座位上的物品。')).insert({source13:'two'})
  .insert('\n').insert(bi('Returning to the field notes','回到现场记录')).insert('\n',{header:1})
  .insert(bi('At 12:35, two readers left their bags behind.','12:35，两名读者离开时把书包留在了座位上。')).insert({source13:'observed'})
  .insert(bi(' Five people remained seated.','同一时点，仍有五人坐在座位上。')).insert({source13:'counts'})
  .insert('\n').insert(bi('The count alone cannot tell us whether a newcomer would take one of those seats.','仅凭人数变化，还不能判断新来的读者是否愿意坐在放着书包的座位上。'))
  .insert('\n').ops
 return draft
}
