const types={pdf:['PDF','FileText'],word:['Word','FileType'],note:['Note','NotebookPen'],table:['Table','Sheet'],audio:['Audio','AudioLines'],video:['Video','Video'],image:['Image','Image']}
const number=(x,n=2)=>String(x).padStart(n,'0')
function itemOf(p,name,kind,other={}){
 const i={id:uid(),name,kind,code:'M'+number(p.items.length+1,3),memo:'',marks:[],...other}
 p.items.push(i);return i
}
function demo(p){
 itemOf(p,tr('Tuesday at noon.md'),'note',{text:tr('Fictional example · First observation of the day\n12:10 Several readers are seated. Personal items cover part of the long table.\n12:35 Two readers leave their backpacks on their seats and walk out.\n13:00 A visitor walks along the shelves and leaves without sitting down.')})
 itemOf(p,tr('Seat counts.csv'),'table',{text:tr('Time,Readers seated,Seats with belongings only,Notes\n12:10,7,2,Initial count\n12:35,5,4,Two readers leave\n13:00,6,,No count of seats with belongings')})
 itemOf(p,tr('Interview guide.txt'),'note',{text:tr('Practice questions\nWhen do you usually visit the reading room?\nHow can you tell whether someone is using a seat?\nWhat did you do last time you could not find a seat?')})
 for(const i of p.items)i.group=tr('Lunchtime observation 01')
 const d=p.docs[0]
 d.title=tr('Empty seats at noon');d.question=tr('What makes an empty seat look unavailable?')
 d.refs.a={id:p.items[0].id,loc:tr('Line 3'),at:3}
 d.refs.b={id:p.items[1].id,loc:tr('Sheet 1 · B3'),sheet:0,at:3,col:1}
 d.ops=new Delta().insert(tr('1. Field observations')).insert('\n',{header:1}).insert(tr('At 12:35, two readers left their backpacks on their seats and walked out.')).insert({source13:'a'}).insert(tr(' The number of readers seated fell from seven to five over the same interval.')).insert({source13:'b'}).insert('\n').insert(tr('2. Questions for the next visit')).insert('\n',{header:1}).insert(tr('The counts tell us how many people were seated. They do not tell us how newcomers decided where to sit. Next time, I will note where visitors pause and which seats they approach before moving on.')+'\n').ops
}
function locationLabel(item,ref){
 switch(item.kind){
  case 'table':return (isChinese()?'表 ':'Sheet ')+(ref.sheet+1)+' · '+XLSX.utils.encode_col(ref.col)+ref.at
  case 'audio':case 'video':return ref.time+(ref.end?tr(' to ')+ref.end:'')
  case 'image':return tr('Image')
  case 'pdf':return isChinese()?'PDF 第 '+ref.at+' 页':'PDF page '+ref.at
  default:return isChinese()?'第 '+ref.at+(item.kind==='word'?' 段':' 行'):(item.kind==='word'?'Paragraph ':'Line ')+ref.at
 }
}
function reference(k){
 const ref=paper.refs[k],item=project.items.find(i=>i.id===ref?.id)
 if(ref?.entry&&getEntry(ref.entry)?.csl){
  const e=getEntry(ref.entry)
  return academicRef(ref,ref.snapshot?{...e,csl:ref.snapshot,title:ref.snapshot.title}:e)
 }
 if(!item)return {valid:false,label:tr('Source unavailable'),short:tr('Missing source')}
 const loc=locationLabel(item,ref)
 return {ref,item,valid:true,label:item.code+' · '+(['pdf','image'].includes(item.kind)?'':tr(types[item.kind][0])+' · ')+loc,short:item.code+' · '+loc}
}
function refList(){return paper.ops.filter(o=>o.insert.source13).map(o=>reference(o.insert.source13))}
function sizeText(n){
 if(n<1024)return n+' B'
 if(n<1048576)return Math.ceil(n/1024)+' KB'
 return (n/1048576).toFixed(1)+' MB'
}
function library(cite=false){
 const groups=[...new Set(project.items.map(i=>i.group).filter(Boolean))]
 show(cite?tr('Insert citation'):tr('Project sources'),'<section class="row libraryBar"><input type="search" id="find" placeholder="'+tr('Search names, IDs, sessions or memos')+'" aria-label="'+tr('Search sources')+'"><select id="kind" aria-label="'+tr('Source type')+'"><option value="">'+tr('All types')+'</option>'+Object.entries(types).map(([k,t])=>'<option value="'+k+'">'+tr(t[0])+'</option>').join('')+'</select>'+(groups.length?'<select id="eventFilter" aria-label="'+tr('Filter by session')+'"><option value="">'+tr('All sessions')+'</option>'+groups.map(g=>'<option>'+esc(g)+'</option>').join('')+'</select>':'')+'</section><section id="items"></section><footer>'+btn('note',tr('New note'),'NotebookPen')+btn('chooseFiles',bi('Drop or select files','拖入或选择文件'),'FolderInput','primary')+'</footer>',cite?'large library-dialog citing':'large library-dialog')
 function filter(){
  const q=$('#find').value.trim().toLowerCase(),kind=$('#kind').value
  $('#items').innerHTML=project.items.filter(i=>(!kind||kind===i.kind)&&(!$('#eventFilter')?.value||$('#eventFilter').value===i.group)&&[i.code,i.name,i.group,i.memo,i.text,...i.marks.map(m=>m.note)].join(' ').toLowerCase().includes(q)).map(i=>'<button class="material" data-a="item:'+i.id+'"><span class="kind '+i.kind+'">'+ico(types[i.kind][1],21)+'</span><span>'+esc(i.name)+'<small>'+i.code+' · '+tr(types[i.kind][0])+(i.group?' · '+esc(i.group):'')+' · '+quantity(i.marks.length,'marker')+(i.size?' · '+sizeText(i.size):'')+'</small></span>'+ico('ChevronRight')+'</button>').join('')||'<p>'+(project.items.length?tr('No matches. Try another keyword or filter.'):tr('No sources yet. Import a file or write a field note.'))+'</p>'
 }
 if($('#eventFilter'))$('#eventFilter').onchange=filter
 $('#find').oninput=$('#kind').onchange=filter;filter();$('#find').focus()
}
const atTime=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].map(n=>number(n)).join(':')
function parseTime(s){
 if(!/^\d{1,4}:[0-5]\d:[0-5]\d$/.test(s))throw Error(tr('Use HH:MM:SS, for example 00:02:15.'))
 return s.split(':').reduce((a,v)=>60*a+Number(v),0)
}
function mediaStamp(t){
 if(sourceSession&&$('#time')){$('#time').value=atTime(t);$('#time').focus()}
}
const by64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0))
async function wordText(bytes){
 const zip=await JSZip.loadAsync(bytes),f=zip.file('word/document.xml')
 if(!f||f._data.uncompressedSize>32000000)throw Error(tr('Cannot extract the text. Save a smaller DOCX.'))
 const raw=await f.async('string')
 if(raw.length>32000000||raw.includes('<!DOCTYPE'))throw Error(tr('Save a standard DOCX file and try again.'))
 const xml=new DOMParser().parseFromString(raw,'application/xml')
 const paras=[...xml.getElementsByTagNameNS('*','p')]
 if(!paras.length)throw Error(tr('No readable Word paragraphs found. Check the copy in Finder.'))
 return paras.map(p=>[...p.getElementsByTagNameNS('*','t')].map(t=>t.textContent).join('')).join('\n')
}
function decodeText(bytes){
 if(bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le').decode(bytes)
 try{return new TextDecoder('utf8',{fatal:true}).decode(bytes)}catch{return new TextDecoder('gb18030').decode(bytes)}
}
function drawText(s){
 const view=$('#view'),n=s.lines.length
 const start=Math.floor((s.at-1)/80)*80
 view.innerHTML=s.lines.slice(start,start+80).map((t,i)=>'<button class="line" data-a="line:'+(start+i+1)+'" aria-pressed="'+(start+i+1===s.at)+'"><small>'+number(start+i+1)+'</small><span>'+esc(t||' ')+'</span></button>').join('')
 $('#loc').value=s.at;$('#n').textContent='/ '+n
 view.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
}
function drawSheet(s){
 const sh=s.sheets[s.sheet],view=$('#view')
 const start=Math.floor((s.at-1)/60)*60
 const width=sh.width
 const title=j=>XLSX.utils.encode_col(j)
 let html='<table><thead><tr><th scope="col">'+tr('Row')+'</th>'+Array.from({length:width},(_,j)=>'<th scope="col">'+title(j)+'</th>').join('')+'</tr></thead><tbody>'
 for(let r=start;r<Math.min(start+60,sh.count);r++){
  html+='<tr><th scope="row">'+(r+1)+'</th>'
  for(let j=0;j<width;j++){
   const cell=title(j)+(r+1)
   const t=sh.rows?sh.rows[r]?.[j]:sh.data[cell]?.w??sh.data[cell]?.v
   html+='<td><button data-a="cell:'+(r+1)+':'+j+'" title="'+cell+'" aria-pressed="'+(s.at===r+1&&s.col===j)+'" aria-label="'+esc(cell+' '+(t??tr('Blank')))+'">'+esc(t??'')+'</button></td>'
  }
  html+='</tr>'
 }
 view.innerHTML=html+'</tbody></table>'
 $('#loc').value=s.at;$('#n').textContent='/ '+sh.count
 $('#addr').textContent=title(s.col)+s.at
 view.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
}
function tables(s,bytes){
 const ext=s.item.name.split('.').pop().toLowerCase()
 if(['csv','tsv'].includes(ext)){
  const text=bytes?decodeText(bytes):s.item.text
  const csv=Papa.parse(text,{delimiter:ext==='tsv'?'\t':',',dynamicTyping:false})
  if(csv.errors.length)throw Error(tr('Check delimiters and quotation marks, then import the table again.'))
  const rows=csv.data
  if(/\r?\n$/.test(text))rows.pop()
  s.sheets=[{name:tr('Data'),rows,count:rows.length,width:rows.reduce((w,r)=>Math.max(w,r.length),1)}]
 }else{
  const book=XLSX.read(bytes,{type:'array',cellFormula:false,bookVBA:false,cellHTML:false})
  s.sheets=book.SheetNames.map(name=>{
   const data=book.Sheets[name],end=XLSX.utils.decode_range(data['!ref']||'A1').e
   return {name,data,count:end.r+1,width:end.c+1}
  })
 }
 if(!s.sheets.length||s.sheets.some(sh=>!sh.count||sh.width>300||sh.count>1048576))throw Error(tr('The table is empty or has more than 300 columns. Export a smaller sheet and try again.'))
 $('#sheet').innerHTML=s.sheets.map((sh,j)=>'<option value="'+j+'">'+(j+1)+' · '+esc(sh.name)+'</option>').join('')
 $('#sheet').value=s.sheet
 $('#sheet').onchange=e=>{s.sheet=+e.target.value;s.at=1;s.col=0;drawSheet(s)}
 drawSheet(s)
}
async function page(s,n){
 if(!Number.isInteger(n)||n<1||s.total&&n>s.total)throw Error(tr('Enter a page number in range.'))
 const ticket=++s.ticket
 s.loaded=false
 $('#view').textContent=tr('Loading page…')
 const data=await call('preview',{project:project.id,id:s.item.id,page:n})
 if(sourceSession!==s||s.ticket!==ticket)return
 s.at=n;s.total=data.total
 $('#view').innerHTML='<img alt="'+tr('Source preview, page ')+n+'" src="data:image/jpeg;base64,'+data.data+'">'
 $('#view').scrollTop=0
 if($('#loc')){$('#loc').value=n;$('#n').textContent='/ '+s.total}
 s.loaded=true
}
function locationOf(s){
 if(!s.loaded)throw Error(tr('Wait for the preview to finish or check the source copy.'))
 const {item,at,sheet,col}=s
 if($('#loc')&&+$('#loc').value!==at)throw Error(tr('Select Go to confirm the location first.'))
 const point={id:item.id,at}
 if(item.kind==='table')Object.assign(point,{sheet,col})
 if(['audio','video'].includes(item.kind)){
  const time=$('#time').value.trim(),end=$('#end').value.trim()
  const t=parseTime(time)
  if(end&&parseTime(end)<=t)throw Error(tr('The end time must be later than the start.'))
  Object.assign(point,{time,end})
 }
 return {...point,loc:locationLabel(item,point)}
}
function marks(s){
 $('#marks').innerHTML=s.item.marks.map((m,j)=>btn('mark:'+j,locationLabel(s.item,m)+' · '+m.note,'Bookmark','wide')).join('')
}
async function openSource(id,ref=null,index=null){
 const item=project.items.find(i=>i.id===id)
 const kind=item.kind,media=['audio','video'].includes(kind),table=kind==='table',word=kind==='word'
 const line=kind==='note'||word
 const s={item,index,at:ref?.at||1,col:ref?.col||0,sheet:ref?.sheet||0,ticket:0}
 const loc=media?field('time',tr('Start (HH:MM:SS)'),ref?.time||'00:00:00',12)+field('end',tr('End (optional)'),ref?.end||'',12)+btn('play',tr('Open player'),'Play'):
 kind==='image'?'':(table?'<select aria-label="'+tr('Sheet')+'" id="sheet"></select><b id="addr"></b>':'')+icon('move:-1','ChevronLeft',tr('Previous location'))+'<label class="row">'+(kind==='pdf'?tr('PDF page'):word?tr('Paragraph'):tr('Row'))+'<input id="loc" type="number" value="'+s.at+'" min="1"><span id="n"></span></label>'+icon('move:1','ChevronRight',tr('Next location'))+btn('move:0',tr('Go'),'CornerDownLeft')
 show(item.code+' · '+item.name,'<section class="viewer"><div class="locator row">'+loc+'</div><div id="view" tabindex="0" role="region" aria-label="'+tr('Source content')+'">'+tr('Loading source…')+'</div><div class="row marker"><input id="remark" maxlength="500" aria-label="'+tr('Location note')+'" placeholder="'+tr('Observation or question about this location')+'">'+btn('markNow',tr('Add marker'),'BookmarkPlus')+'</div><div id="marks"></div><div class="details"><label class="memo">'+tr('Session or case ID')+'<input id="groupName" list="suggest" maxlength="64" placeholder="'+tr('e.g. A02')+'" value="'+esc(item.group)+'"><datalist id="suggest">'+[...new Set(project.items.map(i=>i.group).filter(Boolean))].map(g=>'<option value="'+esc(g)+'"></option>').join('')+'</datalist></label><label class="memo">'+tr('Source memo')+'<textarea id="memo" rows="2" maxlength="5000" placeholder="'+tr('Origin, date or usage restrictions')+'">'+esc(item.memo)+'</textarea></label></div></section><footer>'+(item.size?icon('reveal','FolderOpen',tr('Show copy in Finder')):'')+(kind==='pdf'?btn('promotePDF',bi('Link to library','关联题录'),'LibraryBig'):'')+(line?btn('draftFrom',tr('Create draft'),'FilePlus2'):'')+btn('cite',index===null?tr('Insert citation'):tr('Update citation'),'Quote','primary')+'</footer>','large source',()=>{
  sourceSession=null
 if(media)call('stop')
  returnToText()
 })
 sourceSession=s;marks(s)
 if(kind==='pdf'&&item.digest){
  const matches=state.entries.filter(e=>e.csl&&!e.archived&&e.files.some(f=>f.digest===item.digest))
  if(matches.length){
   const list=matches.map(e=>btn('related15:'+e.id,e.title,'BookOpen','wide')).join('')
   $('#marks').insertAdjacentHTML('afterend','<details><summary>'+bi('Library records with this PDF','含此 PDF 的文献题录')+' · '+matches.length+'</summary>'+list+'</details>')
  }
 }
 $('#remark').value=item.pendingMark||''
 $('#remark').oninput=e=>{item.pendingMark=e.target.value;changed(false)}
 $('#groupName').oninput=e=>{item.group=e.target.value.trim();changed(false)}
 $('#memo').oninput=e=>{item.memo=e.target.value;changed()}
 if($('#loc'))$('#loc').onkeydown=e=>{if(e.key==='Enter')act('move:0')}
 try{
  if(media){
   $('#view').innerHTML=ico(media&&kind==='video'?'Video':'AudioLines',34)+'<p>'+tr('Use the player to set the start time, or enter a time from the original recording.')+'</p>'
   $('#view').className='media';s.loaded=true;return
  }
  if(!line&&!table)return await page(s,s.at)
  const bytes=item.size?by64((await call('preview',{id,project:project.id})).data):null
  if(sourceSession!==s)return
  if(table){tables(s,bytes);$('#view').insertAdjacentHTML('beforebegin','<small>'+tr('Sheet numbers follow workbook order. Formulas show cached values only.')+'</small>')}
  else{
   const t=word?await wordText(bytes):bytes?decodeText(bytes):item.text
   if(sourceSession!==s)return
   s.lines=t.replace(/\r\n?/g,'\n').split('\n')
   if(word)$('#view').insertAdjacentHTML('beforebegin','<small>'+tr('Text only. Layout, footnotes, images and tracked changes are not preserved.')+'</small>')
   drawText(s)
  }
  s.loaded=true
 }catch(e){if(sourceSession===s){$('#view').textContent=tr('Preview unavailable. Check the file format or open the copy in Finder.');fail(e.message+tr(' Try a smaller file in a supported format.'))}}
}
Object.assign(actions,{
 library:()=>library(),citation:()=>openPicker(),field15:()=>library(true),item:id=>openSource(id),
 ref(i){
  const r=refList()[i];if(!r.valid)throw Error(tr('Remove the broken citation and cite the source again.'))
  let index=0,seen=0
  for(const op of paper.ops){
   if(op.insert.source13&&seen++===+i)break
   index+=typeof op.insert==='string'?op.insert.length:1
  }
  if(r.entry)return locateEntry(r.entry,r.ref,index)
  return openSource(r.item.id,r.ref,index)
 },
 async import(){
  if(importing)return
  importing=true
  show(tr('Import sources'),'<section><p role="status">'+tr('Copying sources without changing the originals. Large files need more time and disk space.')+'</p><p>'+tr('Supported: PDF, DOCX, TXT, MD, XLSX, XLS, CSV, TSV, audio, video and images.')+'</p></section>')
  $('#modal header button').disabled=true
  try{
   const files=await call('import',{project:project.id})
   const errors=[]
   for(const f of files){
    if(f.error)errors.push(f.error)
    else itemOf(project,f.name,f.kind,f)
   }
   if(files.length>errors.length){changed();nav();await flush()}
   library()
   if(errors.length||saveFailed)fail(errors.join(' ')+' '+(saveFailed?tr('Files copied, but the source list was not saved. Retry saving.'):''))
  }finally{importing=false;if($('#modal header button'))$('#modal header button').disabled=false}
 },
 note(mode){
  const pending=project.pendingNote
  const text=pending?.text??(mode?editor.getText(caret.index,caret.length):'')
  show(tr('New field note'),'<section>'+field('noteName',tr('Note title'),pending?.name)+'<label>'+tr('Content')+'<textarea id="bodyNote" rows="10" maxlength="120000">'+esc(text)+'</textarea></label><p>'+tr('Notes autosave as drafts. Saving a source locks its text so line numbers stay stable.')+'</p></section><footer>'+btn('commitNote',tr('Save as source'),'Check','primary')+'</footer>')
  $('#noteName').oninput=$('#bodyNote').oninput=()=>{
   const name=$('#noteName').value,text=$('#bodyNote').value
   project.pendingNote=name||text?{name,text}:null
   changed(false);nav()
  }
  if(!pending&&text)$('#bodyNote').oninput()
  $('#noteName').focus()
 },
 commitNote(){
  const text=$('#bodyNote').value
  if(!text.trim())throw Error(tr('Enter a note first.'))
  const i=itemOf(project,$('#noteName').value.trim()||tr('Field note ')+when(Date.now()),'note',{text})
  project.pendingNote=null;nav();changed();return openSource(i.id)
 },
 reveal(){return call('reveal',{project:project.id,id:sourceSession.item.id})},
 play(){return call('play',{project:project.id,id:sourceSession.item.id,time:parseTime($('#time').value.trim())})},
 line(i){const s=sourceSession;s.at=+i;drawText(s);$('#view [aria-pressed=true]').focus({preventScroll:true})},
 cell(i,j){
  const s=sourceSession
  $('#view [aria-pressed=true]')?.setAttribute('aria-pressed','false')
  s.at=+i;s.col=+j;$('#loc').value=i;$('#addr').textContent=XLSX.utils.encode_col(+j)+i
  $('[data-a="cell:'+i+':'+j+'"]').setAttribute('aria-pressed','true')
 },
 move(dir){
  const s=sourceSession,n=+dir?s.at+Number(dir):+$('#loc').value
  if(s.item.kind==='pdf')return page(s,n)
  if(!Number.isInteger(n)||n<1||n>(s.lines?.length||s.sheets?.[s.sheet]?.count||0))throw Error(tr('Enter a location in range.'))
  s.at=n;s.lines?drawText(s):drawSheet(s)
 },
 markNow(){
  const s=sourceSession,ref=locationOf(s)
  s.item.marks.push({...ref,note:$('#remark').value.trim()||tr('To verify')})
  s.item.pendingMark=$('#remark').value='';changed();marks(s)
 },
 mark(j){const s=sourceSession;return openSource(s.item.id,s.item.marks[j],s.index)},
 draftFrom(){
  const s=sourceSession
  if(!s.lines)throw Error(tr('Wait for the text to load.'))
  const t=s.lines.join('\n')
  if(t.length>limit)throw Error(tr('Split the file into drafts of at most 150,000 characters each.'))
  addDoc({...fresh(s.item.name.slice(0,150),t),sourceTextOnly:s.item.kind==='word'})
 },
 cite(){
  const s=sourceSession,r=locationOf(s),k=uid(),pos=s.index??caret.index+caret.length
  if(s.index===null&&editor.getLength()>limit)throw Error(tr('This draft is full. Start a new draft.'))
  paper.refs[k]=r;closeDlg()
  writeAt(new Delta().insert({source13:k}),pos,s.index===null?0:1)
 }
})
