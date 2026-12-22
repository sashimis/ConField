function calendarRows(t){
 return [[bi('Week','教学周'),bi('Class date','上课日期'),bi('Period','节次'),bi('Room','教室'),bi('Topic','教学主题'),bi('Hours','计入学时'),bi('Status','状态'),bi('Schedule','安排')],
 ...t.lessons.map(l=>[l.week,displayDay(t,l,true),meetingPeriod(t,l),l.room||(l.needsDate?'':t.room),l.topic,l.status==='off'?0:l.hours,rowStatus(l),
  l.extra?bi('Extra','加课'):l.needsDate?bi('Other weekly class','同周常规课'):l.date&&l.date!==dayISO(t.start,(l.week-1)*7)?bi('Rescheduled','调课'):bi('Regular','常规')])]
}
function calendarText(t){
 return calendarRows(t).map(row=>row.join('　')).join('\n')
}
async function classSpreadsheet(c,t){
 c=courseAt(c,t)
 const workbook=XLSX.utils.book_new()
 const add=(name,rows,widths)=>{
  const sheet=XLSX.utils.aoa_to_sheet(rows)
  sheet['!cols']=widths.map(wch=>({wch}))
  sheet['!rows']=rows.map((row,i)=>{
   const lines=Math.max(...row.map((value,j)=>Math.ceil([...String(value)].reduce((len,ch)=>len+(ch.charCodeAt(0)>255?2:1),0)/(widths[j]-3))))
   return {hpt:i===0?36:i===1?29:Math.min(400,Math.max(26,lines*18+6))}
  })
  sheet['!merges']=[{s:{r:0,c:0},e:{r:0,c:widths.length-1}}]
  sheet['!autofilter']={ref:XLSX.utils.encode_range({r:1,c:0},{r:rows.length-1,c:widths.length-1})}
  XLSX.utils.book_append_sheet(workbook,sheet,name)
 }
 const heading=[c.name,termTitle(t),roles16().calendar].filter(Boolean).join('   |   ')
 add(roles16().calendar,[[heading],...calendarRows(t)],[10,23,16,19,40,13,14,17])
 const a=totals(t)
 add(bi('Course','开课信息'),[[c.name],[bi('Field','项目'),bi('Value','内容')],[bi('Course','课程'),courseTitle(c)],[bi('Term','学期'),t.name],[bi('Section','教学班'),t.group],[bi('Credits','学分'),c.credits],[bi('Scheduled hours','计划学时'),a.hours],[bi('Taught hours','已授学时'),a.taught],[bi('Unscheduled','未定日期课次'),a.pending]],[28,64])
 return printWorkbook(workbook)
}
// SheetJS CE writes the data; add print layout and reusable cell formats in OOXML.
async function printWorkbook(book){
 const zip=await JSZip.loadAsync(XLSX.write(book,{type:'array',bookType:'xlsx'}))
 const xml=async path=>new DOMParser().parseFromString(await zip.file(path).async('string'),'application/xml')
 const write=(path,doc)=>zip.file(path,new XMLSerializer().serializeToString(doc))
 const tag=(p,name,attrs={},before=null)=>{
  const el=p.ownerDocument.createElementNS(p.namespaceURI,name)
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v))
  return p.insertBefore(el,before)
 }
 const styles=await xml('xl/styles.xml')
 function style(key,name,attrs){
  const list=styles.getElementsByTagName(key)[0]
  const n=list.childElementCount
  list.setAttribute('count',String(n+1))
  return [n,tag(list,name,attrs)]
 }
 const font=(size,rgb)=>{
  const [id,f]=style('fonts','font')
  tag(f,'b');tag(f,'sz',{val:size});tag(f,'color',{rgb});tag(f,'name',{val:'Calibri'})
  return id
 }
 const fill=rgb=>{
  const [id,f]=style('fills','fill')
  const p=tag(f,'patternFill',{patternType:'solid'})
  tag(p,'fgColor',{rgb});tag(p,'bgColor',{indexed:64})
  return id
 }
 const cell=(fontId,fillId,horizontal)=>{
  const [id,x]=style('cellXfs','xf',{fontId,fillId,numFmtId:0,borderId:0,xfId:0,applyFont:1,applyFill:1,applyAlignment:1})
  tag(x,'alignment',{horizontal,vertical:'center',wrapText:1})
  return id
 }
 const light=fill('FFF0F5F4'),title=cell(font(15,'FF145448'),0,'center'),label=cell(font(12,'FFFFFFFF'),fill('FF185E4A'),'center')
 const bands=[0,light].map(bg=>[cell(0,bg,'center'),cell(0,bg,'left')])
 write('xl/styles.xml',styles)
 // Repeat the course title and column labels when a long term spans printed pages.
 const meta=await xml('xl/workbook.xml')
 const names=meta.getElementsByTagName('definedNames')[0]||tag(meta.documentElement,'definedNames')
 book.SheetNames.forEach((name,localSheetId)=>{
  tag(names,'definedName',{name:'_xlnm.Print_Titles',localSheetId}).textContent="'"+name.replaceAll("'","''")+"'!$1:$2"
 })
 write('xl/workbook.xml',meta)
 for(const no of [1,2]){
  const path='xl/worksheets/sheet'+no+'.xml',doc=await xml(path),root=doc.documentElement
  const props=doc.getElementsByTagName('sheetPr')[0]||tag(root,'sheetPr',{},root.firstElementChild)
  tag(props,'pageSetUpPr',{fitToPage:1})
  const view=doc.getElementsByTagName('sheetView')[0]
  if(view)tag(view,'pane',{ySplit:2,topLeftCell:'A3',activePane:'bottomLeft',state:'frozen'},view.firstElementChild)
  for(const c of doc.getElementsByTagName('c')){
   const ref=c.getAttribute('r'),n=Number(ref.slice(1))
   c.setAttribute('s',String(n===1?title:n===2?label:bands[n%2][no===2||ref[0]==='E'?1:0]))
  }
  const after=doc.getElementsByTagName('ignoredErrors')[0]||null
  tag(root,'pageMargins',{left:0.3,right:0.3,top:0.45,bottom:0.45,header:0.2,footer:0.2},after)
  tag(root,'pageSetup',{orientation:no===1?'landscape':'portrait',paperSize:9,fitToWidth:1,fitToHeight:0},after)
  write(path,doc)
 }
 return zip.generateAsync({type:'base64',compression:'DEFLATE'})
}
function classDocument(c,t,l,kind){
 c=courseAt(c,t)
 const {Document,Packer,Paragraph,TextRun,HeadingLevel}=docx
 const heading=kind==='plan'?roles16().plan:roles16().outline
 const title=c.name+' · '+heading
 const blocks=[]
 function line(text,level=0){
  String(text||'').split(/\r?\n/).forEach(value=>blocks.push(new Paragraph({
   heading:level===2?HeadingLevel.TITLE:level===1?HeadingLevel.HEADING_1:undefined,
   spacing:{before:level?120:0,after:level?110:85,line:340},keepNext:!!level,widowControl:true,
   children:[new TextRun({text:value,size:level===2?34:level?26:22,bold:!!level,color:level?'185E4A':'18221F',font:{eastAsia:'SimSun',ascii:'Calibri'}})]
  })))
 }
 line(title,2)
 line([c.code,termTitle(t),c.area,c.credits&&c.credits+bi(' credits',' 学分')].filter(Boolean).join(' · '))
 if(kind==='plan'){
  line([weekTitle(l.week),displayDay(t,l,true),meetingPeriod(t,l),l.room||(l.needsDate?'':t.room),l.hours+bi(' hours',' 学时'),rowStatus(l)].filter(Boolean).join(' · '))
 }else{
  line(t.weeks+bi(' weeks · ',' 周 · ')+totals(t).hours+bi(' planned hours',' 计划学时'))
  if(c.summary){line(bi('Course description','课程简介'),1);line(c.summary)}
 }
 const labels=kind==='plan'?planFields():outlineFields(),src=kind==='plan'?l:t.outline
 for(const [k,label] of Object.entries(labels))if(src[k]?.trim()){line(label,1);line(src[k])}
 if(kind==='outline'&&t.weights.length){
  line(bi('Assessment weights','考核占比'),1)
  for(const a of t.weights)line(a.label+'　'+a.weight+'%')
 }
 const links=t.links.filter(a=>kind==='plan'?a.lesson===l.id&&a.role!=='plan'||(!a.lesson&&a.role==='book'):!a.lesson&&['book','reading'].includes(a.role))
 if(links.length){
  line(bi('Teaching materials','教学用书与资料'),1)
  for(const a of links)line([roles16()[a.role],a.title,a.info].filter(Boolean).join(' · '))
 }
 return Packer.toBase64String(new Document({creator:'ConField',title,sections:[{properties:{page:{size:{width:11906,height:16838},margin:{left:1320,right:1320,top:1160,bottom:1160}}},children:blocks}]}))
}
function exportCourse(only){
 const {c,t,l}=currentClass(),a=totals(t)
 if(!t)return
 const warn=t.links.filter(linkHealth)
 const warnings=[...(!t.closed?scheduleOverlaps(t).map(x=>bi('Verify possible overlap: ','请核对时间重合：')+x):[]),a.pending?bi(a.pending+' sessions have no date.',a.pending+' 次课未定日期。'):'',
  !t.weights.length?bi('No grading weights yet.','尚未设置考核占比。'):'',
  warn.length?bi('Review linked sources. Saved labels will be used: ','关联条目有变更，导出沿用本学期保存的题录：')+warn.map(x=>x.title).join(' · '):'']
 const choices=only==='plan'?['plan']:['calendar','outline','plan']
 show(bi('Export teaching materials','导出教学材料'),'<section><b>'+esc(courseAt(c,t).name+' · '+termTitle(t))+'</b>'+
  warnings.filter(Boolean).map(s=>'<small class="warn16">'+esc(s)+'</small>').join('')+
  choices.map(k=>btn('writeCourse:'+k,roles16()[k]+(k==='plan'?' · '+sessionTitle(l):'')+(k==='calendar'?' · Excel':' · Word'),k==='calendar'?'Sheet':'FileText','wide')).join('')+
  '<small>'+bi('Check dates, titles and text. Private reflections and attachments are not exported.','请核对日期、题录和正文。导出不含课后记录或附件。')+'</small></section>')
}
async function writeCourse(kind){
 if(importing||!['calendar','outline','plan'].includes(kind))return
 const {c,t,l}=currentClass()
 const isPlan=kind==='plan'
 const position=t.lessons.filter(row=>row.week===l.week)
 const suffix=position.length>1?'_'+(position.indexOf(l)+1):''
 const title=[roles16()[kind],isPlan?weekTitle(l.week)+suffix:'',t.name,t.group,courseAt(c,t).name].filter(Boolean).join('_')
 const controls=$$('#modal button')
 importing=true;controls.forEach(b=>b.disabled=true)
 try{
  // An independent export is an escape route when the workspace is unwritable.
  const persisted=await flush()
  const body=kind==='calendar'?await classSpreadsheet(c,t):await classDocument(c,t,l,kind)
  if(await call('export',{body,title,ext:kind==='calendar'?'xlsx':'docx'})){closeDlg();say(persisted?bi('Exported','已导出教学材料'):bi('Exported separately. Workspace not saved.','已导出应急副本，工作区尚未保存。'))}
 }finally{importing=false;controls.forEach(b=>b.disabled=false)}
}
Object.assign(actions,{exportCourse,writeCourse})
