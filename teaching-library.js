function classLink(e,role,lesson=''){
 return {entry:e.id,lesson,role,title:e.title,info:recordLabel(e),stamp:e.updated}
}
function linkHealth(link){
 const source=getEntry(link.entry)
 if(!source)return bi('Unavailable','条目不可用')
 if(source.archived)return bi('Archived','已归档')
 if(source.updated!==link.stamp||source.title!==link.title)return bi('Library updated','知识库已更新')
 return ''
}
function resourceRow(t,a,showLesson=false){
 const e=getEntry(a.entry),index=t.links.indexOf(a)
 const warning=linkHealth(a),l=t.lessons.find(x=>x.id===a.lesson)
 return '<div class="linked16">'+ico(glyph(e?.kind)||'File')+'<div class="linkText16"><b>'+esc(a.title)+'</b>'+
 '<small>'+esc([roles16()[a.role],showLesson&&l?sessionTitle(l):'',a.info].filter(Boolean).join(' · '))+'</small>'+
 (warning?'<small class="warn16">'+warning+'</small>':'')+'</div><div class="tools16">'+
 (e?icon('related15:'+e.id,'BookOpen',bi('View in library','在知识库查看')):'')+
 (e&&!e.archived&&!t.closed&&warning?icon('refresh16:'+index,'RefreshCw',bi('Review changes','核对更新')):'')+
 (e&&!e.archived&&!t.closed&&a.role!=='calendar'&&!linkHealth(a)&&(e.teachingPattern||e.body)?btn('apply16:'+index,e.teachingPattern?bi('Use template','套用'):bi('Excerpt','摘入'),'ClipboardPaste'):'')+
 (!t.closed?icon('remove16:'+index,'Unlink',bi('Unlink','解除关联')):'')+'</div></div>'
}
function resourcesFor(t,lesson='',role=''){
 const list=t.links.filter(a=>a.lesson===lesson&&(!role||a.role===role))
 return list.map(a=>resourceRow(t,a)).join('')||'<p class="caption">'+bi('No linked materials','尚未关联资料')+'</p>'
}
function resourceView(t){
 const books=t.links.filter(a=>a.role==='book'&&!a.lesson),other=t.links.filter(a=>!books.includes(a))
 return '<div class="resource16"><div class="sectionTitle16"><h2>'+bi('Course books','选用教材')+'</h2><span class="grow"></span>'+
 (!t.closed?btn('pick16::book',bi('Select from library','从知识库选择'),'BookPlus','tone16'):'')+'</div>'+
 (books.map(a=>resourceRow(t,a)).join('')||'<p class="caption">'+bi('No textbooks selected','尚未选择教材')+'</p>')+
 '<div class="sectionTitle16"><h2>'+bi('Course and session materials','学期与课次资料')+'</h2><span class="grow"></span>'+
 (!t.closed?btn('pick16::reading',bi('Link material','关联资料'),'Link'):'')+'</div>'+
 (other.map(a=>resourceRow(t,a,true)).join('')||'<p class="caption">'+bi('No links yet','暂无关联')+'</p>')+
 '<div class="resourceTools16">'+btn('catalog:teaching',bi('Teaching library','知识库 · 教学资料'),'LibraryBig')+btn('entry:reference',bi('New reference','新增文献'),'BookOpen')+
 btn('entry:teaching',bi('New material','新建教学资料'),'FilePlus2')+btn('importTeaching',tr('Import teaching text'),'FileInput')+
 btn('publish16:calendar',bi('Save calendar to library','日历存入知识库'),'CalendarPlus')+'</div></div>'
}
function teachingUses(e){
 const linked=[]
 for(const {c,t} of terms16(true))for(const a of t.links.filter(a=>a.entry===e.id)){
  const l=t.lessons.find(x=>x.id===a.lesson)
  linked.push(btn('classUsage:'+c.id+':'+t.id+':'+a.lesson,[c.name+(c.archived?bi(' (Archived)','（已归档）'):''),termTitle(t),l?sessionTitle(l):'',roles16()[a.role]].filter(Boolean).join(' · '),'GraduationCap','wide'))
 }
 if(!linked.length&&!activeCourses16().length)return ''
 return '<h4>'+bi('Used in teaching','教学使用')+'</h4>'+linked.join('')+
 (!e.archived&&terms16().some(x=>!x.t.closed)?btn('fromKB:'+e.id,bi('Link to a course','关联到课程'),'BookPlus','tone16'):'')
}
function roleFor(e){
 return e?.teachingPattern?.kind||(e?.csl?.type==='book'?'book':'reading')
}
function pick16(lesson='',role='reading',fixed=''){
 const scopes=terms16().filter(x=>!x.t.closed)
 if(!scopes.length)throw Error(bi('Reopen a term or start a course first.','请先新建课程或开启学期。'))
 const {t}=currentClass()
 const target=scopes.find(x=>x.t===t)||scopes[0]
 const termOptions=Object.fromEntries(scopes.map(x=>[x.t.id,x.c.name+' · '+termTitle(x.t)]))
 const entry=fixed?getEntry(fixed):null
 const scope=fixed?selectField('pickerTerm',bi('Course and class','课程与班级'),termOptions,target.t.id):
 '<b>'+esc(target.c.name+' · '+termTitle(target.t))+'</b>'
 show(bi('Link from personal library','从个人知识库关联'),'<section id="pick16">'+scope+
 '<div class="two16">'+selectField('pickerRole',bi('Use as','用途'),roles16(),role)+
 selectField('pickerLesson',bi('Scope','适用范围'),{},'')+'</div>'+
 (entry?'<b>'+esc(entry.title)+'</b><small>'+esc(recordLabel(entry))+'</small>':
 '<div class="search16">'+ico('Search')+'<input id="find16" type="search" aria-label="'+bi('Search library','检索知识库')+'" placeholder="'+bi('Title, author, keyword or ISBN','题名、作者、标签或 ISBN')+'"></div>'+
 '<div class="two16">'+selectField('pickerKind',bi('Category','资料类别'),{all:bi('All','全部'),...kindNames()},role==='book'?'reference':'all')+
 '<div class="row">'+btn('entry:reference',bi('New reference','新增文献'),'BookPlus')+btn('entry:teaching',bi('New material','新建教学资料'),'FilePlus2')+'</div></div>'+
 '<div id="choices16" role="group" aria-label="'+bi('Results','检索结果')+'"></div>')+
 '</section><footer><span id="pickCount16" role="status"></span><span class="grow"></span>'+btn('close',bi('Cancel','取消'),'X')+
 btn('addLinks16',bi('Link selected','确认关联'),'Link','primary')+'</footer>','large')
 const selected=new Set(fixed?[fixed]:[])
 const dest=()=>scopes.find(x=>x.t.id===($('#pickerTerm')?.value||target.t.id))
 const linked=id=>dest().t.links.some(a=>a.entry===id&&a.role===val16('pickerRole')&&a.lesson===val16('pickerLesson'))
 const count=()=>{
  const n=[...selected].filter(id=>!linked(id)).length
  $('#pickCount16').textContent=n?bi('Selected: ','已选 ')+n:entry&&linked(fixed)?bi('Already linked','已有关联'):bi('Select at least one item','请勾选资料')
  $('[data-a=addLinks16]').disabled=!n
 }
 const update=()=>{
  if(!fixed){
   const q=val16('find16').toLowerCase(),kind=val16('pickerKind')
   const list=state.entries.filter(e=>!e.archived&&(kind==='all'||e.kind===kind)&&(!q||[e.title,e.tags,e.folder,e.body,e.search,recordLabel(e)].join(' ').toLowerCase().includes(q)))
   $('#choices16').innerHTML=list.map(e=>'<label><input type="checkbox" value="'+e.id+'" '+(linked(e.id)?'disabled checked':selected.has(e.id)?'checked':'')+'><span><b>'+esc(e.title)+'</b><small>'+esc([kindNames()[e.kind],recordLabel(e),linked(e.id)?bi('Linked','已关联'):''].filter(Boolean).join(' · '))+'</small></span></label>').join('')||'<p class="caption">'+bi('No matching entries. Change the category or search.','没有匹配记录，请更换类别或关键词。')+'</p>'
  }
  count()
 }
 const setTerm=()=>{
  const rows=dest().t.lessons
  $('#pickerLesson').innerHTML=options16({'':bi('Whole term','整个学期'),...Object.fromEntries(rows.map(l=>[l.id,sessionTitle(l)]))},lesson)
  update()
 }
 if(!fixed){
  $('#find16').oninput=update;$('#pickerKind').onchange=update
  $('#choices16').onchange=e=>{if(e.target.checked)selected.add(e.target.value);else selected.delete(e.target.value);count()}
  $('#find16').focus()
 }else $('#pickerTerm').onchange=setTerm
 $('#pickerRole').onchange=update;$('#pickerLesson').onchange=update
 setTerm()
 actions.addLinks16=()=>{
  const {c,t}=dest(),l=val16('pickerLesson'),type=val16('pickerRole')
  if(t.closed)return
  for(const id of selected){
   const e=getEntry(id)
   if(e&&!e.archived&&!linked(id))t.links.push(classLink(e,type,l))
  }
  const session=t.lessons.find(x=>x.id===l)
  openTeaching(c,t,session,session?'calendar':type==='outline'?'outline':'resources')
  if(session)showLesson()
  say(bi('Material linked','已关联知识库资料'))
 }
}
function template16(t,l,kind,keepKeys=new Set()){
 const omitted={count:0},flags=[]
 const src=kind==='plan'?l:t.outline
 const labels=kind==='plan'?planFields():outlineFields()
 const fields={}
 for(const [k,label] of Object.entries(labels)){
  const key=kind+':'+k,info=inspectReusableText(src[k])
  if(info.flagged){
   flags.push({key,label,hits:info.hits,preview:info.text.slice(0,80)})
   if(keepKeys.has(key))fields[k]=info.text
   else{omitted.count++;fields[k]=''}
  }else fields[k]=info.text
 }
 const weights=kind==='outline'?t.weights.map((w,idx)=>{
  const key='weight:'+idx,info=inspectReusableText(w.label)
  if(!info.flagged)return {label:w.label,weight:w.weight}
  flags.push({key,label:roles16().assessment+' · '+w.label,hits:info.hits,preview:w.label})
  if(keepKeys.has(key))return {label:w.label,weight:w.weight}
  omitted.count++
  let cleaned=w.label
  for(const h of info.hits)cleaned=cleaned.replaceAll(h,'').trim()
  cleaned=cleaned.replace(/^[\s·\-—:：,，]+|[\s·\-—:：,，]+$/g,'')
  return {label:cleaned||(bi('Component ','考核项目 ')+(idx+1)),weight:w.weight}
 }):[]
 const body=Object.entries(labels).filter(([k])=>fields[k].trim()).map(([k,title])=>title+'\n'+fields[k]).join('\n\n')
 const text=[body,...weights.map(w=>w.label+' '+w.weight+'%')].filter(Boolean).join('\n')
 return {fields,weights,kind,text,omitted:omitted.count,flags}
}
function renderFlagChoices16(flags,attr){
 if(!flags.length)return ''
 return '<div class="flagBox16"><b>'+bi('Flagged dates or identifiers (omitted unless checked to keep):','检测到具体日期或疑似个人标识（默认略过，勾选可保留原文）：')+'</b>'+
  flags.map(f=>'<label class="check16"><input type="checkbox" '+attr+'="'+esc(f.key)+'"><span><b>'+esc(f.label)+'</b> · <small>'+esc(bi('Matched: ','命中：')+f.hits.join(', '))+'</small></span></label>').join('')+'</div>'
}
function calendarCopy16(t,keep){
 const flags=[]
 let omitted=0
 const review=(key,label,value)=>{
  const info=inspectReusableText(value)
  if(!info.flagged)return value
  flags.push({key,label,hits:info.hits})
  if(keep.has(key))return value
  omitted++;return ''
 }
 const copy={...t}
 for(const key of ['period','room'])copy[key]=review(key,bi('Term schedule','学期安排'),t[key])
 copy.lessons=t.lessons.map(l=>{
  const row={...l}
  for(const k of ['topic','period','room'])row[k]=review(l.id+':'+k,weekTitle(l.week),l[k])
  return row
 })
 return {text:calendarText(copy),omitted,flags}
}
function publish16(kind){
 const {c,t,l}=currentClass()
 const keep=new Set()
 const build=()=>kind==='calendar'?calendarCopy16(t,keep):template16(t,l,kind,keep)
 let record=build()
 if(!record.text.trim()&&!record.flags.length)throw Error(bi('Add reusable content first.','请先填写可复用的教学内容。'))
 if(record.text.length>120000)throw Error(bi('Shorten this material before saving it.','资料过长，请精简后再存入知识库。'))
 const folder=inspectReusableText(c.name).flagged?'':c.name
 const defaultTitle=[folder,kind==='calendar'?termTitle(t):'',roles16()[kind],kind==='plan'?record.fields.topic:''].filter(x=>x&&!inspectReusableText(x).flagged).join(' · ')
 show(bi('Save a new library entry','另存为教学资料'),'<section>'+field('publishTitle',bi('Title','题名'),defaultTitle,500)+
 renderFlagChoices16(record.flags,'data-keep-pub')+
 '<small id="publishMeta16"></small><p class="previewText16"></p></section>'+
 submit16('saveResource16',bi('Save to library','存入知识库'),'BookPlus'),'large')
 const refresh=()=>{
  record=build()
  $('#publishMeta16').textContent=bi('Review this shared copy. Personal after-class records are excluded.','请核对共享副本，不含课后记录。')+(record.omitted?bi(' Excluded fields: ',' 排除字段：')+record.omitted:'')
  $('.previewText16').textContent=record.text||bi('(All non-empty fields were omitted by date/identifier filter. Check a box above to keep the original text.)','（当前非空字段因含具体日期或标识已被默认略过，可在上方勾选保留原文。）')
  $('[data-a=saveResource16]').disabled=!record.text.trim()
 }
 modal.querySelectorAll('[data-keep-pub]').forEach(box=>{
  box.onchange=()=>{if(box.checked)keep.add(box.dataset.keepPub);else keep.delete(box.dataset.keepPub);refresh()}
 })
 refresh()
 actions.saveResource16=async()=>{
  if(!$('#publishTitle')||importing)return
  record=build()
  const text=record.text
  if(!text.trim())throw Error(bi('Add reusable content first.','请先填写可复用的教学内容。'))
  const title=val16('publishTitle')
  if(!title)return invalidField('publishTitle',bi('Enter a title.','请填写题名。'))
  if(inspectReusableText(title).flagged)return invalidField('publishTitle',bi('Remove dates or identifiers from the shared title.','请从共享题名中移除具体日期或疑似个人标识。'))
  if(text.length>120000)throw Error(bi('Shorten this material before saving it.','资料过长，请精简后再存入知识库。'))
  if(state.entries.some(e=>e.kind==='teaching'&&courseKey(e.title)===courseKey(title)&&e.body===text))
   return invalidField('publishTitle',bi('This copy already exists. Change the title for another version.','已有相同副本，请修改题名以区分版本。'))
  const e=prepare({...newEntry('teaching',title),body:text,folder,tags:roles16()[kind]})
  if(kind!=='calendar')e.teachingPattern={kind,fields:record.fields,weights:record.weights}
  await addCourseEntry(e,kind,kind==='plan'?l.id:'',t)
 }
}
async function addCourseEntry(e,role,lesson,t){
 const button=$('[data-a=saveResource16]')
 importing=true;button.disabled=true
 try{
  if(!await flush())return
  const link=classLink(e,role,lesson)
  const courses=structuredClone(state.courses)
  if(!t.closed)courses.flatMap(c=>c.terms).find(x=>x.id===t.id).links.push(link)
  const entries=[e,...state.entries]
  await call('save',{raw:JSON.stringify({...state,courses,entries})})
  state.entries=entries
  if(!t.closed)t.links.push(link)
  closeDlg();renderTeaching();say(bi('Saved to Teaching in the library','已存入知识库的教学资料'))
 }finally{importing=false;button.disabled=false}
}
function apply16(key){
 const {t,l}=currentClass(),a=t.links[+key],e=getEntry(a.entry)
 if(!e||e.archived||t.closed)return
 const pattern=e.teachingPattern
 const lesson=t.lessons.find(x=>x.id===a.lesson)||l
 const outline=pattern?pattern.kind==='outline':a.role==='outline'||a.role==='assessment'
 const target=outline?t.outline:lesson
 const field=outline?(a.role==='assessment'?'criteria':'content'):(a.role==='plan'?'steps':'prep')
 const title=outline?roles16().outline:sessionTitle(lesson)
 const labels=outline?outlineFields():planFields()
 const replacements=pattern?Object.keys(labels).filter(k=>pattern.fields[k]?.trim()&&target[k]&&pattern.fields[k]!==target[k]):[]
 if(pattern&&outline&&pattern.weights?.length&&t.weights.length)replacements.push('weights')
 const hint=pattern?bi('Empty fields never erase text. Select existing fields to overwrite.','空白模板字段不会清除原文。仅勾选确需覆盖的已有内容。'):bi('Append to: ','追加到：')+(outline?outlineFields():planFields())[field]
 const options=replacements.map(k=>'<label class="check16"><input type="checkbox" data-replace="'+k+'"><span>'+esc(labels[k]||roles16().assessment)+' · '+esc(k==='weights'?t.weights.map(w=>w.label+' '+w.weight+'%').join(' / '):target[k].slice(0,120))+'</span></label>').join('')
 show(bi('Apply library material','使用知识库资料'),'<section><b>'+esc(title)+'</b><p>'+hint+'</p><p class="previewText16">'+esc(e.body)+'</p>'+options+'</section>'+
 submit16('confirmApply16',pattern?bi('Apply selection','确认应用'):bi('Append text','确认追加')),'large')
 actions.confirmApply16=async()=>{
  if(pattern){
   const selected=k=>!replacements.includes(k)||$('[data-replace="'+k+'"]')?.checked
   const record={...actionRecord('template'),kind:pattern.kind,id:lesson.id,name:termTitle(t)+' · '+title}
   const patch={}
   for(const k of Object.keys(labels))if(pattern.fields[k]?.trim()&&selected(k))patch[k]=pattern.fields[k]
   const weights=outline&&pattern.weights?.length&&selected('weights')?structuredClone(pattern.weights):null
   if(!Object.keys(patch).length&&!weights)throw Error(bi('Select a field to apply.','请勾选要替换的字段。'))
   return protectedChange('template',()=>{
    const next=structuredClone(state),dest=next.courses.flatMap(c=>c.terms).find(x=>x.id===t.id)
    Object.assign(outline?dest.outline:dest.lessons.find(x=>x.id===lesson.id),patch)
    if(weights)dest.weights=weights
    return {next,record}
   },()=>{
    Object.assign(target,patch)
    if(weights)t.weights=weights
    state.classView.tab=outline?'outline':'calendar';state.classView.lesson=lesson.id
    closeDlg();changeClass();if(viewTab()==='calendar')showLesson()
   })
  }else{
   const text=[target[field],e.body].filter(Boolean).join('\n')
   if(text.length>12000)throw Error(bi('The resulting text would be too long. Shorten the source or the plan.','合并后超过 12,000 字符，请先精简资料或教案。'))
   target[field]=text
  }
  state.classView.tab=outline?'outline':'calendar'
  state.classView.lesson=lesson.id
  closeDlg();changeClass()
  if(viewTab()==='calendar')showLesson()
 }
}
Object.assign(actions,{
 async importTeaching(dropped){
  const {c}=currentClass()
  const data=dropped||await call('teachingText')
  if(!data)return
  let text
  try{
   const bytes=by64(data.data)
   text=(data.ext==='docx'?await wordText(bytes):decodeText(bytes)).trim()
  }catch{throw Error(bi('Unable to extract text. Try a standard DOCX or plain text file.','无法提取正文，请另存为标准 DOCX 或纯文字后再试。'))}
  if(!text||text.length>120000||text.includes('\0'))throw Error(bi('Use 1 to 120,000 readable characters.','请检查文档，正文须为 1 至 120,000 个可读字符。'))
  editEntry({...newEntry('teaching',data.name),folder:c?.name||'',body:text})
  $('.edit15').insertAdjacentHTML('afterbegin','<small class="span15">'+bi('Text only. Check the content before saving. Layout, images, tables and notes are not retained.','仅提取正文，不保留版式、图片、表格结构或脚注。请核对后再存入知识库。')+'</small>')
 },
 pick16,publish16,apply16,
 fromKB(id){pick16('',roleFor(getEntry(id)),id)},
 classUsage(id,term,lesson){
  const c=state.courses.find(x=>x.id===id),t=c.terms.find(x=>x.id===term),l=t.lessons.find(x=>x.id===lesson)
  openTeaching(c,t,l,l?'calendar':'resources')
  if(l)showLesson()
 },
 remove16(key){
  const {t}=currentClass(),a=t.links[+key]
  if(t.closed||!a)return
  show(bi('Unlink material?','解除这项关联？'),'<section><b>'+esc(a.title)+'</b><p>'+bi('The library entry and other terms are not affected.','保留知识库原件，其他学期的关联不变。')+'</p></section>'+submit16('confirmUnlink16',bi('Unlink','确认解除'),'Unlink'))
  actions.confirmUnlink16=()=>{t.links.splice(+key,1);closeDlg();changeClass()}
 },
 refresh16(key){
  const {t}=currentClass(),a=t.links[+key],e=getEntry(a.entry)
  if(t.closed||!e||e.archived)return
  show(bi('Review linked record','核对关联版本'),'<section><h3>'+bi('In this term','本学期保存的版本')+'</h3><p>'+esc(a.title+' · '+a.info)+'</p><h3>'+bi('In the library','当前知识库')+'</h3><p>'+esc(e.title+' · '+recordLabel(e))+'</p></section>'+submit16('confirmRefresh16',bi('Update this link','更新此关联'),'RefreshCw'))
  actions.confirmRefresh16=()=>{t.links[+key]=classLink(e,a.role,a.lesson);closeDlg();changeClass()}
 }
})
