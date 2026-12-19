const aliases={
 compare:'literature review compare sources compare papers',counter:'counterexample counterargument alternative explanation conflicting evidence',trace:'reading notes reference cards citation cards',
 archive:'archives history corroborate accounts',check:'check footnotes references citations verify links',review:'peer review response revisions',proposal:'funding proposal grant application',interview:'interview questions qualitative fieldwork',concept:'operationalization measurement indicators variables',talk:'conference talk slides presentation defense',survey:'questionnaire scales survey design',teaching:'seminar discussion classroom'
}
const tasks=()=>[...skills.filter(t=>t.id!=='local'),...project.templates]
function tools(){
 show('Research tools','<section><input type="search" aria-label="Search tools" id="search" placeholder="Counterexamples, literature review, citations"><div class="row filters">'+btn('filter:all','All')+btn('filter:fav','Favorites')+btn('filter:mine','My templates')+'</div><div id="results"></div></section><footer>'+btn('template','New template','Plus')+'</footer>','large')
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
 const selected=new Set(used().map(i=>i.id))
 const issue=refList().some(r=>!r.valid)
 if(id==='check'){
  show('Check citations','<section><p>'+quantity(refList().length,'citation')+' across '+quantity(used().length,'source')+'. '+(issue?'Remove broken citations and insert them again.':'This checks links within the project, not whether the sources support the argument.')+'</p>'+refList().map((r,i)=>btn('ref:'+i,r.label,'Quote','wide')).join('')+'</section>')
  return
 }
 const min=t.engine==='matrix'?2:t.engine==='trace'?1:0
 if(min>project.items.length){
  show(t.title,'<section><p>Add at least '+quantity(min,'source')+'. </p>'+btn('import','Import sources','Import','primary')+btn('note','New note','NotebookPen')+'</section>');return
 }
 show(t.title,'<section><small>Local template · Review before inserting</small>'+
 (selection?'<label class="row"><input type="checkbox" id="scope" checked>Use selected text</label>':'')+
 (needs&&project.items.length?'<details '+(selected.size<min?'open':'')+'><summary>Choose sources</summary>'+project.items.map(i=>'<label class="row"><input class="pick" type="checkbox" value="'+i.id+'" '+(selected.has(i.id)?'checked':'')+'>'+esc(i.code+' · '+i.name)+'</label>').join('')+'</details>':'')+
 '<div id="parts"></div></section><footer>'+btn('allParts','Clear all')+'<span id="chosen" role="status"></span><span class="grow"></span>'+btn('put:end','Add to end','ArrowDownToLine')+btn('put:here',caret.length?'Insert after selection':'Insert at cursor','TextCursorInput','primary')+'</footer>','large')
 const update=()=>{
  const picked=$$('.pick:checked').map(b=>project.items.find(i=>i.id===b.value))
  const q=($('#scope')?.checked?selection:paper.question)||'[Fill in]'
  const lines=picked.length<min?[]:t.engine==='matrix'?['Guiding question: '+q,...picked.map(i=>i.code+' · '+types[i.kind][0]+'\nWhat was observed? Where is the evidence in this source?\nWhat can this source not explain?'),'Where do these accounts disagree? What other evidence could resolve it?']:
   t.engine==='trace'?picked.map(i=>i.code+' · '+types[i.kind][0]+'\nLocation in source:\nKey passage and context:\nProposed interpretation:'):
   t.steps.map(v=>v.replace(/\{question\}|\{sources\}/g,m=>m==='{question}'?q:picked.map(i=>i.code).join(', ')||'[Fill in]'))
  $('#parts').innerHTML=lines.map((t,j)=>'<label class="part"><input type="checkbox" checked value="'+j+'"><span>'+esc(t)+'</span></label>').join('')||'<p>Choose at least '+quantity(min,'source')+'. </p>'
  const count=()=>{
   const n=$$('#parts input:checked').length
   $('#chosen').textContent='Selected '+n+' / '+lines.length
   $('[data-a=allParts] span').textContent=n===lines.length?'Clear all':'Select all'
   $$('[data-a^="put:"]').forEach(b=>b.disabled=!n)
  }
  actions.allParts=()=>{const flag=$$('#parts input:checked').length!==lines.length;$$('#parts input').forEach(b=>b.checked=flag);count()}
  actions.put=k=>{
   const text=$$('#parts input:checked').map(b=>lines[+b.value]).join('\n\n')
   if(text.length+editor.getLength()+2>limit)throw Error('Select fewer sections and try again.')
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
 if(list.some(r=>!r.valid))throw Error('Fix broken citations before exporting.')
 const files=used().filter(i=>i.size).map(({code,id,digest})=>({code,id,digest}))
 if(files.length){
  const invalid=await call('verify',{project:project.id,files})
  if(invalid.length)throw Error('Missing or changed copies: '+invalid.join(', ')+'. Restore the copies or reimport the files and replace their citations.')
 }
 const title=paper.title||'Untitled draft'
 const foot=r=>r.label
 if(ext==='md'){
  const notes=[]
  const body=toMarkdown(paper,k=>notes.push(foot(reference(k))))
  return base64('# '+title+'\n\n'+body+'\n\n'+notes.map((n,i)=>'[^'+(i+1)+']: '+n).join('\n'))
 }
 const {Document,Paragraph,TextRun,Packer,HeadingLevel}=docx
 const para=children=>new Paragraph({children,spacing:{after:90}})
 const run=(text,size=22)=>new TextRun({text,size,font:{eastAsia:'SimSun',ascii:'Times New Roman'}})
 const footnotes={}
 const children=[new Paragraph({heading:HeadingLevel.TITLE,children:[run(title,34)]}),...wordParts(paper,reference,para,run,foot,footnotes)]
 return Packer.toBase64String(new Document({creator:'ConField',title,footnotes,sections:[{children}]}))
}
Object.assign(actions,{
 tools,task,audit:()=>task('check'),
 filter(g){
  const q=$('#search').value.trim().toLowerCase().replace(/^(please |help me |i want to )+/,'').split(/[\s,.?!]+/).filter(Boolean)
  const rows=tasks().filter(t=>(g==='all'||(g==='mine'?t.personal:project.favorites.includes(t.id)))&&q.every(w=>[t.title,t.desc,aliases[t.id]].join(' ').toLowerCase().includes(w)))
  $$('.filters button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.a==='filter:'+g))
  $('#results').innerHTML=rows.map(t=>'<div class="row tool">'+btn('task:'+t.id,t.title,t.icon)+icon('star:'+t.id,project.favorites.includes(t.id)?'BookmarkCheck':'Bookmark',project.favorites.includes(t.id)?'Remove from favorites':'Add to favorites')+'</div>').join('')||'<p>No matching tools. Change the search or select All.</p>'
 },
 star(id){
  const list=project.favorites
  if(list.includes(id))list.splice(list.indexOf(id),1);else list.push(id)
  changed();actions.filter($('.filters [aria-pressed=true]').dataset.a.split(':')[1])
  $('[data-a="star:'+id+'"]')?.focus()
 },
 template(){
  show('New template','<section>'+field('templateName','Template name')+'<label>Template text<textarea id="steps" rows="8" maxlength="6000">Question: {question}\n\nSource IDs: {sources}\n\nWhat still needs verification?</textarea></label></section><footer>'+btn('saveTemplate','Save template','Check','primary')+'</footer>')
 },
 saveTemplate(){
  const title=$('#templateName').value.trim(),text=$('#steps').value.trim()
  if(!title||!text)throw Error('Enter a name and template text.')
  project.templates.push({id:uid(),title,steps:text.split(/\n\n+/),engine:'form',icon:'NotebookPen',personal:true})
  changed();tools();actions.filter('mine')
 },
 export(){
  show('Export draft','<section><p>The export includes the draft and '+quantity(refList().length,'citation')+'. Footnotes include source IDs and locations, not filenames, the research question or source memos.</p><p>Review the evidence and check the text for identifying information.</p>'+btn('output:docx','Word document · native footnotes','FileText','wide')+btn('output:md','Markdown · footnote markers','Download','wide')+'</section>')
 },
 async output(ext){
  if(!plain(paper.ops).trim())throw Error('Add text to your draft before exporting.')
  const holder=$('#modal section')
  const buttons=$$('#modal button')
  if(holder){
   buttons.forEach(b=>b.disabled=true)
   holder.insertAdjacentHTML('beforeend','<p role="status" id="verify">Checking source copies. Large files may take a moment…</p>')
  }
  try{
   const body=await makeBody(ext)
   if(holder&&!holder.isConnected)return
   if(await call('export',{ext,title:paper.title||'Draft',body})){closeDlg();say('Draft exported')}
  }finally{buttons.forEach(b=>b.disabled=false);$('#verify')?.remove()}
 }
})
const startup=init()

