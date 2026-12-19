const types={pdf:['PDF','FileText'],word:['Word','FileType'],note:['笔记','NotebookPen'],table:['表格','Sheet'],audio:['录音','AudioLines'],video:['视频','Video'],image:['图片','Image']}
const number=(x,n=2)=>String(x).padStart(n,'0')
function itemOf(p,name,kind,other={}){
 const i={id:uid(),name,kind,code:'M'+number(p.items.length+1,3),memo:'',marks:[],...other}
 p.items.push(i);return i
}
function demo(p){
 itemOf(p,'周二午间观察.md','note',{text:'虚构示例 · 开馆后第一次观察\n12:10 阅览室内有几位读者，长桌上摆着个人物品。\n12:35 两位读者离开，书包仍放在座位上。\n13:00 一名新来的读者沿着书架走了一圈，没有坐下。'})
 itemOf(p,'分时段记录.csv','table',{text:'时段,在座人数,仅放物品的座位,备注\n12:10,7,2,第一次记录\n12:35,5,4,两人离开\n13:00,6,,未记录占座情况'})
 itemOf(p,'访谈提纲.txt','note',{text:'虚构练习材料\n你通常什么时候来阅览室？\n怎么判断一个座位有人在用？\n上一次找不到座位时，你做了什么？'})
 for(const i of p.items)i.group='午间观察 01'
 const d=p.docs[0]
 d.title='午间的空座位';d.question='空着的座位，为什么不一定有人坐下？'
 d.refs.a={id:p.items[0].id,loc:'第 3 行',at:3}
 d.refs.b={id:p.items[1].id,loc:'表 1 · B3',sheet:0,at:3,col:1}
 d.ops=new Delta().insert('一、现场观察').insert('\n',{header:1}).insert('12:35，两位读者起身离开，书包留在座位上。').insert({source13:'a'}).insert('同一时段，记录表上在座人数从七人降到五人。').insert({source13:'b'}).insert('\n').insert('二、还要问什么？').insert('\n',{header:1}).insert('记录表能说明当时有多少人在座，却不能告诉我们后来者怎样判断座位是否可用。下一次观察，可以把读者走近、停留和离开的过程记下来。\n').ops
}
function reference(k){
 const ref=paper.refs[k],item=project.items.find(i=>i.id===ref?.id)
 if(!item)return {valid:false,label:'出处已失联',short:'待修复'}
 return {ref,item,valid:true,label:item.code+' · '+(['pdf','image'].includes(item.kind)?'':types[item.kind][0]+' · ')+ref.loc,short:item.code+' · '+ref.loc}
}
function refList(){return paper.ops.filter(o=>o.insert.source13).map(o=>reference(o.insert.source13))}
function sizeText(n){
 if(n<1024)return n+' B'
 if(n<1048576)return Math.ceil(n/1024)+' KB'
 return (n/1048576).toFixed(1)+' MB'
}
function library(cite=false){
 const groups=[...new Set(project.items.map(i=>i.group).filter(Boolean))]
 show(cite?'插入引文':'项目材料','<section class="row libraryBar"><input type="search" id="find" placeholder="搜索名称、编号、场次或备忘" aria-label="搜索材料"><select id="kind" aria-label="材料类型"><option value="">全部类型</option>'+Object.entries(types).map(([k,t])=>'<option value="'+k+'">'+t[0]+'</option>').join('')+'</select>'+(groups.length?'<select id="eventFilter" aria-label="筛选场次"><option value="">全部场次</option>'+groups.map(g=>'<option>'+esc(g)+'</option>').join('')+'</select>':'')+'</section><section id="items"></section><footer>'+btn('note','写笔记','NotebookPen')+btn('import','导入材料','Import','primary')+'</footer>','large')
 function filter(){
  const q=$('#find').value.trim().toLowerCase(),kind=$('#kind').value
  $('#items').innerHTML=project.items.filter(i=>(!kind||kind===i.kind)&&(!$('#eventFilter')?.value||$('#eventFilter').value===i.group)&&[i.code,i.name,i.group,i.memo,i.text,...i.marks.map(m=>m.note)].join(' ').toLowerCase().includes(q)).map(i=>'<button class="material" data-a="item:'+i.id+'"><span class="kind '+i.kind+'">'+ico(types[i.kind][1],21)+'</span><span>'+esc(i.name)+'<small>'+i.code+' · '+types[i.kind][0]+(i.group?' · '+esc(i.group):'')+' · '+i.marks.length+' 条标记'+(i.size?' · '+sizeText(i.size):'')+'</small></span>'+ico('ChevronRight')+'</button>').join('')||'<p>'+(project.items.length?'未找到材料，请更换关键词或类型。':'暂无材料，可导入文件或直接写笔记。')+'</p>'
 }
 if($('#eventFilter'))$('#eventFilter').onchange=filter
 $('#find').oninput=$('#kind').onchange=filter;filter();$('#find').focus()
}
const atTime=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].map(n=>number(n)).join(':')
function parseTime(s){
 if(!/^\d{1,4}:[0-5]\d:[0-5]\d$/.test(s))throw Error('请按 时:分:秒 填写，如 00:02:15。')
 return s.split(':').reduce((a,v)=>60*a+Number(v),0)
}
function mediaStamp(t){
 if(sourceSession&&$('#time')){$('#time').value=atTime(t);$('#time').focus()}
}
const by64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0))
async function wordText(bytes){
 const zip=await JSZip.loadAsync(bytes),f=zip.file('word/document.xml')
 if(!f||f._data.uncompressedSize>32000000)throw Error('正文无法提取，请另存为较小的 DOCX。')
 const raw=await f.async('string')
 if(raw.length>32000000||raw.includes('<!DOCTYPE'))throw Error('请另存标准 DOCX 后重试。')
 const xml=new DOMParser().parseFromString(raw,'application/xml')
 const paras=[...xml.getElementsByTagNameNS('*','p')]
 if(!paras.length)throw Error('未读到 Word 段落，请查看副本。')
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
 let html='<table><thead><tr><th scope="col">行</th>'+Array.from({length:width},(_,j)=>'<th scope="col">'+title(j)+'</th>').join('')+'</tr></thead><tbody>'
 for(let r=start;r<Math.min(start+60,sh.count);r++){
  html+='<tr><th scope="row">'+(r+1)+'</th>'
  for(let j=0;j<width;j++){
   const cell=title(j)+(r+1)
   const t=sh.rows?sh.rows[r]?.[j]:sh.data[cell]?.w??sh.data[cell]?.v
   html+='<td><button data-a="cell:'+(r+1)+':'+j+'" title="'+cell+'" aria-pressed="'+(s.at===r+1&&s.col===j)+'" aria-label="'+esc(cell+' '+(t??'空白'))+'">'+esc(t??'')+'</button></td>'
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
  if(csv.errors.length)throw Error('分隔符或引号异常，请核对原表后重新导入。')
  const rows=csv.data
  if(/\r?\n$/.test(text))rows.pop()
  s.sheets=[{name:'数据',rows,count:rows.length,width:rows.reduce((w,r)=>Math.max(w,r.length),1)}]
 }else{
  const book=XLSX.read(bytes,{type:'array',cellFormula:false,bookVBA:false,cellHTML:false})
  s.sheets=book.SheetNames.map(name=>{
   const data=book.Sheets[name],end=XLSX.utils.decode_range(data['!ref']||'A1').e
   return {name,data,count:end.r+1,width:end.c+1}
  })
 }
 if(!s.sheets.length||s.sheets.some(sh=>!sh.count||sh.width>300||sh.count>1048576))throw Error('表格为空或超过 300 列，请选取需要的工作表另存后再导入。')
 $('#sheet').innerHTML=s.sheets.map((sh,j)=>'<option value="'+j+'">'+(j+1)+' · '+esc(sh.name)+'</option>').join('')
 $('#sheet').value=s.sheet
 $('#sheet').onchange=e=>{s.sheet=+e.target.value;s.at=1;s.col=0;drawSheet(s)}
 drawSheet(s)
}
async function page(s,n){
 if(!Number.isInteger(n)||n<1||s.total&&n>s.total)throw Error('请输入范围内的页码。')
 const ticket=++s.ticket
 s.loaded=false
 $('#view').textContent='正在读取原页…'
 const data=await call('preview',{project:project.id,id:s.item.id,page:n})
 if(sourceSession!==s||s.ticket!==ticket)return
 s.at=n;s.total=data.total
 $('#view').innerHTML='<img alt="材料预览，第 '+n+' 页" src="data:image/jpeg;base64,'+data.data+'">'
 $('#view').scrollTop=0
 if($('#loc')){$('#loc').value=n;$('#n').textContent='/ '+s.total}
 s.loaded=true
}
function locationOf(s){
 if(!s.loaded)throw Error('预览尚未完成，请检查副本后重试。')
 const {item,at,sheet,col}=s
 if($('#loc')&&+$('#loc').value!==at)throw Error('请先点“跳转”核对位置。')
 const point={id:item.id,at}
 switch(item.kind){
 case 'table':return {...point,sheet,col,loc:'表 '+(sheet+1)+' · '+XLSX.utils.encode_col(col)+at}
 case 'video':case 'audio':{
  const time=$('#time').value.trim(),end=$('#end').value.trim()
  const t=parseTime(time)
  if(end&&parseTime(end)<=t)throw Error('结束时间应晚于起点。')
  return {...point,time,end,loc:time+(end?' 至 '+end:'')}
 }
 case 'image':return {...point,loc:'图片'}
 case 'pdf':return {...point,loc:'PDF 第 '+at+' 页'}
 default:return {...point,loc:'第 '+at+(item.kind==='word'?' 段':' 行')}
 }
}
function marks(s){
 $('#marks').innerHTML=s.item.marks.map((m,j)=>btn('mark:'+j,m.loc+' · '+m.note,'Bookmark','wide')).join('')
}
async function openSource(id,ref=null,index=null){
 const item=project.items.find(i=>i.id===id)
 const kind=item.kind,media=['audio','video'].includes(kind),table=kind==='table',word=kind==='word'
 const line=kind==='note'||word
 const s={item,index,at:ref?.at||1,col:ref?.col||0,sheet:ref?.sheet||0,ticket:0}
 const loc=media?field('time','起点（时:分:秒）',ref?.time||'00:00:00',12)+field('end','终点（可选）',ref?.end||'',12)+btn('play','打开播放器','Play'):
 kind==='image'?'':(table?'<select aria-label="工作表" id="sheet"></select><b id="addr"></b>':'')+icon('move:-1','ChevronLeft','上一位置')+'<label class="row">'+(kind==='pdf'?'PDF 页':word?'段落':'行号')+'<input id="loc" type="number" value="'+s.at+'" min="1"><span id="n"></span></label>'+icon('move:1','ChevronRight','下一位置')+btn('move:0','跳转','CornerDownLeft')
 show(item.code+' · '+item.name,'<section class="viewer"><div class="locator row">'+loc+'</div><div id="view" tabindex="0" role="region" aria-label="材料内容">正在读取副本…</div><div class="row marker"><input id="remark" maxlength="500" aria-label="位置笔记" placeholder="本处观察、主题或待核问题">'+btn('markNow','记下位置','BookmarkPlus')+'</div><div id="marks"></div><div class="details"><label class="memo">场次或个案代号<input id="groupName" list="suggest" maxlength="64" placeholder="例如：A 组 02" value="'+esc(item.group)+'"><datalist id="suggest">'+[...new Set(project.items.map(i=>i.group).filter(Boolean))].map(g=>'<option value="'+esc(g)+'"></option>').join('')+'</datalist></label><label class="memo">材料备忘<textarea id="memo" rows="2" maxlength="5000" placeholder="来源、采集日期或使用限制">'+esc(item.memo)+'</textarea></label></div></section><footer>'+(item.size?icon('reveal','FolderOpen','在访达查看副本'):'')+(line?btn('draftFrom','另建文稿','FilePlus2'):'')+btn('cite',index===null?'插入引文':'更新引文','Quote','primary')+'</footer>','large source',()=>{
  sourceSession=null
 if(media)call('stop')
  returnToText()
 })
 sourceSession=s;marks(s)
 $('#remark').value=item.pendingMark||''
 $('#remark').oninput=e=>{item.pendingMark=e.target.value;changed(false)}
 $('#groupName').oninput=e=>{item.group=e.target.value.trim();changed(false)}
 $('#memo').oninput=e=>{item.memo=e.target.value;changed()}
 if($('#loc'))$('#loc').onkeydown=e=>{if(e.key==='Enter')act('move:0')}
 try{
  if(media){
   $('#view').innerHTML=ico(media&&kind==='video'?'Video':'AudioLines',34)+'<p>播放器可回填时间。时间点和区间以原始录制为准。</p>'
   $('#view').className='media';s.loaded=true;return
  }
  if(!line&&!table)return await page(s,s.at)
  const bytes=item.size?by64((await call('preview',{id,project:project.id})).data):null
  if(sourceSession!==s)return
  if(table){tables(s,bytes);$('#view').insertAdjacentHTML('beforebegin','<small>工作表序号与单元格按副本定位，公式只显示已有缓存值。</small>')}
  else{
   const t=word?await wordText(bytes):bytes?decodeText(bytes):item.text
   if(sourceSession!==s)return
   s.lines=t.replace(/\r\n?/g,'\n').split('\n')
   if(word)$('#view').insertAdjacentHTML('beforebegin','<small>仅提取正文段落，不还原排版、脚注、图片和修订。</small>')
   drawText(s)
  }
  s.loaded=true
 }catch(e){if(sourceSession===s){$('#view').textContent='暂不能预览，请检查文件格式或打开副本。';fail(e.message+' 可换成较小的标准文件重试。')}}
}
Object.assign(actions,{
 library:()=>library(),citation:()=>library(true),item:id=>openSource(id),
 ref(i){
  const r=refList()[i];if(!r.valid)throw Error('请删除失联标记后重新引用。')
  return openSource(r.item.id,r.ref)
 },
 async import(){
  if(importing)return
  importing=true
  show('导入材料','<section><p role="status">正在准备副本，原件不变。大文件需要更多时间和本机磁盘空间。</p><p>支持 PDF、DOCX、TXT、MD、XLSX、XLS、CSV、TSV、音视频和图片。</p></section>')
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
   if(errors.length||saveFailed)fail(errors.join(' ')+' '+(saveFailed?'副本已复制，材料清单未保存，请重试保存。':''))
  }finally{importing=false;if($('#modal header button'))$('#modal header button').disabled=false}
 },
 note(mode){
  const pending=project.pendingNote
  const text=pending?.text??(mode?editor.getText(caret.index,caret.length):'')
  show('写田野笔记','<section>'+field('noteName','笔记名称',pending?.name)+'<label>内容<textarea id="bodyNote" rows="10" maxlength="120000">'+esc(text)+'</textarea></label><p>草稿自动保存。确认后按原始行号引用，内容不再改写。</p></section><footer>'+btn('commitNote','确认收录','Check','primary')+'</footer>')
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
  if(!text.trim())throw Error('请先填写笔记内容。')
  const i=itemOf(project,$('#noteName').value.trim()||'田野笔记 '+when(Date.now()),'note',{text})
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
  if(!Number.isInteger(n)||n<1||n>(s.lines?.length||s.sheets?.[s.sheet]?.count||0))throw Error('请输入范围内的位置。')
  s.at=n;s.lines?drawText(s):drawSheet(s)
 },
 markNow(){
  const s=sourceSession,ref=locationOf(s)
  s.item.marks.push({...ref,note:$('#remark').value.trim()||'待核'})
  s.item.pendingMark=$('#remark').value='';changed();marks(s)
 },
 mark(j){const s=sourceSession;return openSource(s.item.id,s.item.marks[j],s.index)},
 draftFrom(){
  const s=sourceSession
  if(!s.lines)throw Error('请等段落加载完成。')
  const t=s.lines.join('\n')
  if(t.length>limit)throw Error('请将原文分篇导入，每篇最多 15 万字符。')
  addDoc(fresh(s.item.name.slice(0,150),t))
 },
 cite(){
  const s=sourceSession,r=locationOf(s),k=uid(),pos=s.index??caret.index+caret.length
  if(s.index===null&&editor.getLength()>limit)throw Error('正文已满，请分篇。')
  paper.refs[k]=r;closeDlg()
  writeAt(new Delta().insert({source13:k}),pos,s.index===null?0:1)
 }
})
