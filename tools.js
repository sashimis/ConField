const aliases={
 compare:'literature review compare sources compare papers',counter:'counterexample counterargument alternative explanation conflicting evidence',trace:'reading notes reference cards citation cards',
 archive:'archives history corroborate accounts',check:'check footnotes references citations verify links',review:'peer review response revisions',proposal:'funding proposal grant application',interview:'interview questions qualitative fieldwork',concept:'operationalization measurement indicators variables',talk:'conference talk slides presentation defense',survey:'questionnaire scales survey design',teaching:'seminar discussion classroom'
}
const tasks=()=>[...skills.map(t=>isChinese()?{...t,...chineseSkills[t.id]}:t),...project.templates]
const chineseAliases={
 compare:'写文献综述 文献对比 资料对照 比较文献 写综述',counter:'找反证 找反例 反驳观点 相反解释 替代解释',
 trace:'读书笔记 文献笔记 文献卡片',archive:'史料比对 交叉验证 多重证据',check:'核对引文 检查脚注 查引用 出处校验',
 review:'回复审稿意见 审稿意见回复 返修',proposal:'课题申请 写项目书',interview:'访谈问题 采访提纲 提问清单',
 concept:'概念界定 指标设计 变量定义',talk:'做ppt 学术汇报 答辩',survey:'问卷设计 调查表',teaching:'课堂研讨 教学设计'
}
function tools(){
 show(tr('Research tools'),'<section><input type="search" aria-label="'+tr('Search tools')+'" id="search" placeholder="'+tr('Counterexamples, literature review, citations')+'"><div class="row filters">'+btn('filter:all',tr('All'))+btn('filter:fav',tr('Favorites'))+btn('filter:mine',tr('My templates'))+'</div><div id="results"></div></section><footer>'+btn('template',tr('New template'),'Plus')+'</footer>','large')
 $('#search').oninput=()=>actions.filter('all')
 $('#search').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('#results button')?.click()}}
 actions.filter('all');$('#search').focus()
}
function used(){return [...new Set(refList().map(r=>r.item).filter(Boolean))]}
function task(id){
 const current=tasks().find(x=>x.id===id)
 const t={...current,steps:current.steps.map(v=>v.replaceAll('{\u95ee\u9898}','{question}').replaceAll('{\u6750\u6599}','{sources}'))}
 const selection=editor.getText(caret.index,caret.length).trim()
 const needs=!!['matrix','trace'].includes(t.engine)||t.steps.join('').includes('{sources}')
 const selected=new Set(refList().map(r=>r.entry?.id||r.item?.id))
 const order=new Map([...selected].map((id,i)=>[id,i]))
 const options=[...project.items.map(i=>({id:i.id,name:i.code+' · '+i.name,line:i.code+' · '+tr(types[i.kind][0]),code:i.code})),
  ...state.entries.filter(e=>e.csl&&(!e.archived||selected.has(e.id))).map(e=>({id:e.id,name:e.title+' · '+recordLabel(e),line:e.title+' · '+recordLabel(e),code:e.title}))]
  .sort((a,b)=>(order.get(a.id)??(isPinned(a)?1e6:2e6))-(order.get(b.id)??(isPinned(b)?1e6:2e6)))
 const issue=refList().some(r=>!r.valid)
 if(id==='check'){
  show(tr('Check citations'),'<section><p>'+quantity(refList().length,'citation')+tr(' across ')+quantity(new Set(refList().map(r=>r.item?.id||r.entry?.id).filter(Boolean)).size,'source')+(isChinese()?'。':'. ')+(issue?tr('Remove broken citations and insert them again.'):tr('This checks links within the project, not whether the sources support the argument.'))+'</p>'+reviewWarnings()+refList().map((r,i)=>btn('ref:'+i,r.label,'Quote','wide')).join('')+'</section>')
  return
 }
 const min=t.engine==='matrix'?2:t.engine==='trace'?1:0
 if(min>options.length){
  show(t.title,'<section><p>'+tr('Add at least ')+quantity(min,'source')+(isChinese()?'。':'.')+'</p>'+btn('import',tr('Import sources'),'Import','primary')+btn('note',tr('New note'),'NotebookPen')+'</section>');return
 }
 show(t.title,'<section><small>'+tr('Local template · Review before inserting')+'</small>'+
 (selection?'<label class="row"><input type="checkbox" id="scope" checked>'+tr('Use selected text')+'</label>':'')+
 (needs&&options.length?'<details class="sourcePicks" '+(selected.size<min?'open':'')+'><summary>'+tr('Choose sources')+'</summary>'+options.map(i=>'<label class="row"><input class="pick" type="checkbox" value="'+i.id+'" '+(selected.has(i.id)?'checked':'')+'><span>'+esc(i.name)+'</span></label>').join('')+'</details>':'')+
 '<div id="parts"></div></section><footer>'+btn('allParts',tr('Clear all'))+'<span id="chosen" role="status"></span><span class="grow"></span>'+btn('put:end',tr('Add to end'),'ArrowDownToLine')+btn('put:here',caret.length?tr('Insert after selection'):tr('Insert at cursor'),'TextCursorInput','primary')+'</footer>','large')
 const update=()=>{
  const picked=$$('.pick:checked').map(b=>options.find(i=>i.id===b.value))
  const q=($('#scope')?.checked?selection:paper.question)||tr('[Fill in]')
  const lines=picked.length<min?[]:t.engine==='matrix'?[tr('Guiding question: ')+q,...picked.map(i=>i.line+'\n'+tr('What was observed? Where is the evidence in this source?')+'\n'+tr('What can this source not explain?')),tr('Where do these accounts disagree? What other evidence could resolve it?')]:
   t.engine==='trace'?picked.map(i=>i.line+'\n'+tr('Location in source:')+'\n'+tr('Key passage and context:')+'\n'+tr('Proposed interpretation:')):
   t.steps.map(v=>v.replace(/\{question\}|\{sources\}/g,m=>m==='{question}'?q:picked.map(i=>i.code).join(', ')||tr('[Fill in]')))
  $('#parts').innerHTML=lines.map((t,j)=>'<label class="part"><input type="checkbox" checked value="'+j+'"><span>'+esc(t)+'</span></label>').join('')||'<p>'+tr('Choose at least ')+quantity(min,'source')+(isChinese()?'。':'.')+'</p>'
  const count=()=>{
   const n=$$('#parts input:checked').length
   $('#chosen').textContent=tr('Selected ')+n+' / '+lines.length
   $('[data-a=allParts] span').textContent=n===lines.length?tr('Clear all'):tr('Select all')
   $$('[data-a^="put:"]').forEach(b=>b.disabled=!n)
  }
  actions.allParts=()=>{const flag=$$('#parts input:checked').length!==lines.length;$$('#parts input').forEach(b=>b.checked=flag);count()}
  actions.put=k=>{
   const text=$$('#parts input:checked').map(b=>lines[+b.value]).join('\n\n')
   if(text.length+editor.getLength()+2>limit)throw Error(tr('Select fewer sections and try again.'))
   closeDlg();insert(text,k==='end')
  }
  $('#parts').onchange=count;count()
 }
 $$('.pick,#scope').forEach(b=>b.onchange=update);update()
}
function base64(text){
 let output='',bytes=new TextEncoder().encode(text)
 for(let i=0;i<bytes.length;i+=16384)output+=String.fromCharCode(...bytes.subarray(i,i+16384))
 return btoa(output)
}
async function makeBody(ext){
 const list=refList()
 if(list.some(r=>!r.valid))throw Error(tr('Fix broken citations before exporting.'))
 const files=used().filter(i=>i.size).map(({code,id,digest})=>({code,id,digest}))
 if(files.length){
  const invalid=await call('verify',{project:project.id,files})
  if(invalid.length)throw Error(tr('Missing or changed copies: ')+invalid.join(', ')+tr('. Restore the copies or reimport the files and replace their citations.'))
 }
 const title=paper.title||tr('Untitled draft')
 const {refs,style,markers,lines}=collectReferences()
 const checked=new Set()
 for(const r of refs){
  if(!r.entry||!r.ref.file||checked.has(r.ref.file))continue
  const file=r.entry.files.find(f=>f.id===r.ref.file)
  if(!file||(await call('verify',{project:r.entry.id,files:[{id:file.id,digest:file.digest,code:'PDF',...(file.external_path?{externalPath:file.external_path}:{})}]} )).length)
   throw Error(bi('A cited PDF is missing or changed. Restore the original copy.','所引文献的 PDF 副本缺失或变动，请恢复原副本。'))
  checked.add(file.id)
 }
 let i=0
 const resolve=()=>{
  const n=i++
  return {inline:markers.has(n)&&style!=='note',text:markers.get(n)||refs[n].label}
 }
 if(ext==='md'){
  const notes=[]
  const body=toMarkdown(paper,()=>{
   const m=resolve()
   return m.inline?m.text:'[^'+notes.push(m.text)+']'
  })
  return base64('# '+title+'\n\n'+body+(lines.length?'\n\n## '+heading()+'\n\n'+lines.join('\n\n'):'')+'\n\n'+notes.map((n,i)=>'[^'+(i+1)+']: '+n).join('\n'))
 }
 const {Document,Paragraph,TextRun,Packer,HeadingLevel}=docx
 const para=children=>new Paragraph({children,spacing:{after:90}})
 const run=(text,size=22)=>new TextRun({text,size,font:{eastAsia:'SimSun',ascii:'Times New Roman'}})
 const footnotes={}
 const children=[new Paragraph({heading:HeadingLevel.TITLE,children:[run(title,34)]}),...wordParts(paper,para,run,resolve,footnotes)]
 if(lines.length)children.push(new Paragraph({heading:HeadingLevel.HEADING_1,children:[run(heading(),28)]}),...lines.map(t=>para([run(t)])))
 return Packer.toBase64String(new Document({creator:'ConField',title,footnotes,sections:[{children}]}))
}
Object.assign(actions,{
 tools,task,audit:()=>task('check'),
 filter(g){
  const q=$('#search').value.trim().toLowerCase().replace(/^(please |help me |i want to )+/,'').replace(/^(请|帮我|我想|做一下)+/,'').split(/[\s,.?!，。？！]+/).filter(Boolean)
  const rows=tasks().filter(t=>(g==='all'||(g==='mine'?t.personal:project.favorites.includes(t.id)))&&q.every(w=>[t.title,t.desc,aliases[t.id],chineseAliases[t.id],chineseSkills[t.id]?.title,skills.find(s=>s.id===t.id)?.title].join(' ').toLowerCase().includes(w)))
  $$('.filters button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.a==='filter:'+g))
  $('#results').innerHTML=rows.map(t=>'<div class="row tool">'+btn('task:'+t.id,t.title,t.icon)+icon('star:'+t.id,project.favorites.includes(t.id)?'BookmarkCheck':'Bookmark',project.favorites.includes(t.id)?tr('Remove from favorites'):tr('Add to favorites'))+'</div>').join('')||'<p>'+tr('No matching tools. Change the search or select All.')+'</p>'
 },
 star(id){
  const list=project.favorites
  if(list.includes(id))list.splice(list.indexOf(id),1);else list.push(id)
  changed();actions.filter($('.filters [aria-pressed=true]').dataset.a.split(':')[1])
  $('[data-a="star:'+id+'"]')?.focus()
 },
 template(){
  show(tr('New template'),'<section>'+field('templateName',tr('Template name'))+'<label>'+tr('Template text')+'<textarea id="steps" rows="8" maxlength="6000">'+tr('Question: ')+'{question}\n\n'+tr('Source IDs: ')+'{sources}\n\n'+tr('What still needs verification?')+'</textarea></label></section><footer>'+btn('saveTemplate',tr('Save template'),'Check','primary')+'</footer>')
 },
 saveTemplate(){
  const title=$('#templateName').value.trim(),text=$('#steps').value.trim()
  if(!title||!text)throw Error(tr('Enter a name and template text.'))
  project.templates.push({id:uid(),title,steps:text.split(/\n\n+/),engine:'form',icon:'NotebookPen',personal:true})
  changed();tools();actions.filter('mine')
 },
 export(){
  show(tr('Export draft'),'<section>'+styleBar()+reviewWarnings()+'<p>'+bi('Cited publications form the bibliography. Project sources stay in numbered footnotes.','只将引用过的文献编入文后书目。项目材料保留为编号脚注。')+'</p><p>'+tr('Review the evidence and check the text for identifying information.')+'</p>'+btn('bibliography',bi('Preview references','预览参考文献'),'BookOpen','wide')+btn('output:docx','Word','FileText','wide')+btn('output:md','Markdown','Download','wide')+'</section>')
  $('#citeStyle').onchange=e=>{paper.style=e.target.value;changed()}
  if($('.mixedVersions')){
   $('.mixedVersions').insertAdjacentHTML('afterend','<label class="row"><input id="acceptVersions" type="checkbox">'+bi('Keep separate records for this export','本次导出保留各处题录，分别列入书目')+'</label>')
  }
 },
 async output(ext){
  if($('#acceptVersions')&&!$('#acceptVersions').checked){
   $('#acceptVersions').focus()
   throw Error(bi('Confirm the different records or return to the draft to revise citations.','请确认分别著录，或返回文稿修改引文。'))
  }
  if(!plain(paper.ops).trim())throw Error(tr('Add text to your draft before exporting.'))
  const holder=$('#modal section')
  const buttons=$$('#modal button')
  if(holder){
   buttons.forEach(b=>b.disabled=true)
   holder.insertAdjacentHTML('beforeend','<p role="status" id="verify">'+tr('Checking source copies. Large files may take a moment…')+'</p>')
  }
  try{
   const body=await makeBody(ext)
   if(holder&&!holder.isConnected)return
   if(await call('export',{ext,title:paper.title||tr('Draft'),body})){closeDlg();say(tr('Draft exported'))}
  }finally{buttons.forEach(b=>b.disabled=false);$('#verify')?.remove()}
 }
})
const startup=init()

