let teachingOn=false
let reuseKeepKeys=new Set()
const narrowTeaching=matchMedia('(max-width: 940px)')
const teachLabel=()=>tr('Teaching workspace')
const viewTab=()=>state.classView?.tab||'calendar'
const val16=id=>$('#'+id).value.trim()
function options16(values,selected){
 return Object.entries(values).map(([id,label])=>'<option value="'+esc(id)+'" '+(id===String(selected)?'selected':'')+'>'+esc(label)+'</option>').join('')
}
function input16(id,title,value='',type='text',attrs=''){
 const input='<input type="'+type+'" id="'+id+'" value="'+esc(value)+'" '+(type==='date'&&!value?'class="emptyDate16" ':'')+attrs+'>'
 return '<label>'+title+(type==='date'?'<span class="dateWrap16">'+input+'<span aria-hidden="true">'+bi('Not set','未设置')+'</span></span>':input)+'</label>'
}
function area16(id,title,text,lines=3,extra=''){
 return '<label class="area16">'+title+'<textarea id="'+id+'" rows="'+lines+'" maxlength="12000" '+extra+'>'+esc(text)+'</textarea></label>'
}
function submit16(action,label,icoName='Check'){
 const destructive=icoName==='Trash2'
 const button=btn(action,label,icoName,destructive?'danger16':'primary')
 return '<footer>'+btn('close',bi('Cancel','取消'),'X')+(destructive?button:button.replace('<button','<button data-submit'))+'</footer>'
}
function clearIssue16(){
 $('#fieldIssue')?.remove()
 $('#warning').hidden=true
 for(const el of $$('#modal [aria-invalid]')){el.removeAttribute('aria-invalid');el.removeAttribute('aria-describedby')}
}
function dateInvalid16(id){
 const n=$('#'+id)
 return n.validity.badInput||n.value&&(!dayISO(n.value)||n.value<'1900-01-01'||n.value>'2200-12-31')
}
function validCount16(id,limit){
 const n=$('#'+id)
 return n.value!==''&&n.validity.valid&&Number.isInteger(+n.value)&&+n.value>=1&&+n.value<=limit
}
function teachNav(){
 const {c}=currentClass()
 const pool=viewingArchivedCourses?archivedCourses16():activeCourses16()
 const archivedCount=archivedCourses16().length
 const list=pool.map(x=>btn('openCourse:'+x.id,x.name,'BookOpen',x===c?'selected':'')).join('')
 const archiveToggle=(archivedCount||viewingArchivedCourses)?btn('toggleArchivedCourses',viewingArchivedCourses?bi('Active courses','返回在开课程'):bi('Archived courses · ','已归档课程 · ')+archivedCount,viewingArchivedCourses?'ArrowLeft':'Archive'):''
 $('#side').innerHTML=brand()+'<nav>'+btn('projects',bi('Home','个人工作台'),'House')+btn('catalog:all',bi('Personal library','个人知识库'),'LibraryBig')+
 btn('teaching',teachLabel(),'GraduationCap','selected')+'<div class="railHead">'+(viewingArchivedCourses?bi('Archived courses','已归档课程'):bi('Courses','我的课程'))+(!viewingArchivedCourses?icon('createCourse','Plus',bi('New course','新建课程')):'')+'</div>'+list+archiveToggle+
 '</nav><div class="sideEnd">'+safeButton()+ (Object.keys(state.teachingDrafts||{}).length?btn('vault',bi('Unfinished forms','未交表单'),'FilePenLine'):'')+'</div>'
}
function teachBar(){
 const {t}=currentClass()
 $('#top').innerHTML=icon('menu','PanelLeft',tr('Toggle sidebar'))+languageControl()+'<div id="status" role="status"></div><span class="grow"></span>'+
 icon('catalog:all','LibraryBig',bi('Personal library','个人知识库'))+icon('theme','Moon',tr('Switch theme'))+
 (t?btn('exportCourse',bi('Export','导出教学材料'),'Download','primary'):btn('createCourse',bi('New course','新建课程'),'Plus','primary'))
 $('#language').value=locale
 $('#language').onchange=e=>switchLanguage(e.target.value)
 status()
}
function openTeaching(course,term,lesson,tab){
 if(!teachingOn)enter(null)
 closeDlg();hideDock(false)
 teachingOn=true;state.inTeaching=true
 document.body.classList.add('teaching16')
 if(course)viewingArchivedCourses=!!course.archived
 else if(viewingArchivedCourses&&!archivedCourses16().length)viewingArchivedCourses=false
 const {c,t,l}=currentClass()
 const chosen=course||c
 if(chosen){
  const dest=term||(chosen===c?t:chosen.terms[0])
  chooseClass(chosen,dest,lesson||(dest===t?l:null),tab||(dest===t?viewTab():'calendar'))
 }
 renderTeaching()
 $('#home').scrollTop=0;$('#main').focus({preventScroll:true})
 changed(false)
}
function renderTeaching(){
 if(!teachingOn)return
 const box=$('#home'),{c,t,l}=currentClass()
 box.setAttribute('aria-label',teachLabel())
 document.title=teachLabel()+' · ConField'
 teachNav();teachBar()
 if(!t){
  box.innerHTML='<section class="noCourse16">'+ico('GraduationCap',38)+'<h1>'+(viewingArchivedCourses?bi('No archived courses','暂无归档课程'):teachLabel())+'</h1><div class="row">'+
   (viewingArchivedCourses?btn('toggleArchivedCourses',bi('Back to courses','返回在开课程'),'ArrowLeft','primary'):
   btn('createCourse',bi('New course','新建课程'),'Plus','primary')+btn('demoCourse',bi('Open a sample course','打开示例课程'),'BookOpen'))+'</div></section>'
  return
 }
 const tab=viewTab()
 const tabs={calendar:['CalendarDays',bi('Calendar & plans','教学日历与教案')],outline:['ListChecks',bi('Syllabus & assessment','大纲与考核')],resources:['LibraryBig',bi('Materials','教材与资料')+' · '+t.links.length]}
 const pool=viewingArchivedCourses?archivedCourses16():activeCourses16()
 const courseOptions=Object.fromEntries(pool.map(x=>[x.id,x.name]))
 const terms=Object.fromEntries(c.terms.map(x=>[x.id,termTitle(x)+(x.closed?bi(' · Closed',' · 已结课'):'')]))
 const display=courseAt(c,t)
 const overlaps=t.closed?[]:scheduleOverlaps(t)
 const meta=[display.code,display.credits?display.credits+bi(' credits',' 学分'):'',t.period,t.room].filter(Boolean)
 box.innerHTML='<div class="course16"><div class="courseHead16"><div class="className16"><div><h1>'+esc(display.name)+'</h1>'+icon('courseInfo','Pencil',bi('Edit course','编辑课程档案'))+'</div><small>'+esc(meta.join(' · '))+'</small></div>'+
 '<div class="termActions16"><select class="courseSelect16" aria-label="'+bi('Course','选择课程')+'" id="whichCourse">'+options16(courseOptions,c.id)+'</select>'+
 '<select id="whichTerm" aria-label="'+bi('Term and class','学期与班级')+'">'+options16(terms,t.id)+'</select>'+
 icon('termInfo','Settings2',bi('Term settings','本学期开课设置'))+btn('copyTerm',bi('Reuse next term','复用到新学期'),'CopyPlus','tone16')+'</div></div>'+
 (c.archived?'<div class="locked16">'+ico('Archive',16)+bi('Course archived','该课程已归档')+btn('archiveCourse',bi('Restore course','恢复在开'),'ArchiveRestore')+'</div>':'')+
 '<div class="tabs16">'+Object.entries(tabs).map(([id,[glyph,label]])=>'<button data-a="tab16:'+id+'" aria-pressed="'+(tab===id)+'">'+ico(glyph,17)+'<span>'+label+'</span></button>').join('')+'</div>'+
 (t.closed?'<div class="locked16">'+ico('LockKeyhole',16)+bi('Term closed','本学期已结课')+btn('closeTerm',bi('Reopen','重新开启'),'LockOpen')+'</div>':'')+
 (overlaps.length?'<details class="warn164"><summary>'+bi('Overlapping sessions in other courses: ','与其他开课记录时间重合：')+overlaps.length+bi(' · review joint classes',' · 请核对是否合班')+'</summary>'+overlaps.map(x=>'<div>'+esc(x)+'</div>').join('')+'</details>':'')+
 '<div id="courseBody">'+(tab==='outline'?outlineView(t):tab==='resources'?resourceView(t):calendarView(t,l))+'</div></div>'
 $('#whichCourse').onchange=e=>actions.openCourse(e.target.value)
 $('#whichTerm').onchange=e=>openTeaching(c,c.terms.find(x=>x.id===e.target.value),null,'calendar')
 if(tab==='calendar')bindCalendar(t,l)
 if(tab==='outline')bindOutline(t)
}
function calendarView(t,l){
 const all=totals(t),caption=all.taught+' / '+all.hours+bi(' hours taught',' 学时已授')
 const summary='<div class="summary16">'+ico('CalendarRange')+'<b>'+t.weeks+bi(' weeks',' 周')+'</b><span>'+caption+'</span>'+
  '<span>'+bi('Plans ','教案 ')+all.designed+' / '+all.planned+'</span>'+
  (all.pending?'<span class="warn16">'+all.pending+bi(' unscheduled',' 次待排期')+'</span>':'')+
  '<span class="grow"></span>'+(!t.closed?btn('addSession',bi('Add session','新增课次'),'CalendarPlus'):'')+'</div>'
 return '<div class="calendar16">'+summary+'<div id="split16"><div id="sessionList" aria-label="'+bi('Teaching calendar','教学日历')+'" role="group">'+t.lessons.map(x=>sessionRow(t,x,l)).join('')+'</div><div id="plan16" tabindex="-1">'+lessonView(t,l)+'</div></div></div>'
}
function sessionRow(t,x,l){
 const sub=[displayDay(t,x),x.extra?bi('Extra','加课'):x.needsDate?bi('Other weekly class','同周常规课'):x.date&&x.date!==dayISO(t.start,(x.week-1)*7)?bi('Rescheduled','调课'):'',x.status==='off'?bi('Excluded','不计学时'):x.hours+bi(' h',' 学时')].filter(Boolean)
 return '<button class="session16" data-a="session16:'+x.id+'" data-state="'+x.status+'" aria-pressed="'+(x===l)+'">'+
 '<span class="week16">'+weekTitle(x.week)+'</span><span class="sessionText16"><b>'+esc(x.topic||bi('Untitled session','未填写主题'))+'</b><small>'+esc(sub.join(' · '))+'</small></span>'+
 '<span class="lessonBadge16">'+ico(x.status==='done'?'CircleCheck':x.status==='off'?'CalendarOff':x.steps.trim()?'FileCheck2':'FilePenLine',16)+
 '<span>'+(x.status!=='planned'?rowStatus(x):x.steps.trim()?bi('Ready','已备课'):bi('To plan','待备课'))+'</span></span></button>'
}
function lessonView(t,l){
 const when=[weekTitle(l.week),displayDay(t,l,true),l.period||(!l.needsDate&&t.period),l.room||(!l.needsDate&&t.room)].filter(Boolean).join(' · ')
 const header='<div class="sessionHead16"><button class="listButton16" data-a="sessionList">'+ico('ArrowLeft')+bi('Calendar','返回日历')+'</button><b>'+esc(when)+'</b>'+
 (!t.closed?icon('editSession','CalendarCog',bi('Date, hours and room','调课、学时与教室')):'')+'</div>'
 const label=planFields()
 return header+'<div class="planBar16"><h2>'+bi('Lesson plan','课次教案')+'</h2><span class="grow"></span>'+
 (t.closed?'<span>'+rowStatus(l)+'</span>':'<select id="lessonStatus" aria-label="'+bi('Session status','上课状态')+'">'+options16(lessonStates(),l.status)+'</select>')+
 icon('publish16:plan','BookPlus',bi('Save a reusable lesson plan','教案存入知识库'))+icon('exportCourse:plan','Download',bi('Export this plan','导出本次教案'))+'</div>'+
 '<fieldset class="editBlock16" '+(t.closed?'disabled':'')+'>'+input16('plan-topic',label.topic,l.topic,'text','maxlength="200"')+
 ['aim','focus','steps','prep','task'].map(k=>area16('plan-'+k,label[k],l[k],k==='steps'?5:2)).join('')+
 area16('plan-reflection',bi('After class · this term only','课后记录 · 仅本学期'),l.reflection,2)+'</fieldset>'+
 '<div class="sectionTitle16"><h3>'+bi('Session resources','本次资料')+'</h3><span class="grow"></span>'+(!t.closed?btn('pick16:'+l.id,bi('Link material','关联资料'),'Link'):'')+'</div>'+
 resourcesFor(t,l.id)
}
function bindCalendar(t,l){
 const box=$('#sessionList'),active=box.querySelector('[aria-pressed=true]')
 if(active)box.scrollTop=Math.max(0,active.offsetTop-box.clientHeight/3)
 if(t.closed)return
 $('#lessonStatus').onchange=e=>{
  const value=e.target.value
  if(value==='done'&&!meetingDate(t,l)){
   e.target.value=l.status
   actions.editSession()
   return fail(bi('Set a date before marking this session taught.','请先给这次课填写日期，再标记已上课。'))
  }
  if(l.status==='off'&&conflicts16({...t,lessons:t.lessons.map(x=>x===l?{...l,status:value}:x)},l.id)){
   e.target.value=l.status
   return fail(bi('Reschedule this class before reactivating it.','同一节次已有安排，恢复上课前请先调课。'))
  }
  if(value==='done'){l.date=meetingDate(t,l);l.period=l.period||(l.needsDate?'':t.period);l.room=l.room||(l.needsDate?'':t.room)}
  l.status=value
  const narrow=narrowTeaching.matches
  changeClass()
  if(narrow)showLesson()
  $('#lessonStatus').focus({preventScroll:true})
 }
 for(const key of [...Object.keys(planFields()),'reflection']){
  $('#plan-'+key).oninput=e=>{
   l[key]=e.target.value
   changed(false)
   if(key==='topic'||key==='steps'){
    const n=box.querySelector('[aria-pressed=true]')
    n.outerHTML=sessionRow(t,l,l)
    const a=totals(t)
    $('.summary16 span:nth-of-type(2)').textContent=bi('Plans ','教案 ')+a.designed+' / '+a.planned
   }
  }
 }
}
function outlineView(t){
 const heading='<div class="sectionTitle16"><h2>'+bi('Syllabus','教学大纲')+'</h2><span class="grow"></span>'+btn('publish16:outline',bi('Save to library','存入知识库'),'BookPlus')+'</div>'
 return '<div class="outline16"><div>'+heading+'<fieldset class="editBlock16" '+(t.closed?'disabled':'')+'>'+
 Object.entries(outlineFields()).map(([k,label])=>area16('out-'+k,label,t.outline[k],k==='content'?6:3)).join('')+'</fieldset></div>'+
 '<div class="rubric16"><div class="sectionTitle16"><h2>'+bi('Assessment','考核方案')+'</h2><span class="grow"></span>'+
 (t.closed?'':btn('weights16',bi('Edit weights','编辑占比'),'SlidersHorizontal'))+'</div>'+
 (t.weights.length?t.weights.map(p=>'<div class="weight16"><span>'+esc(p.label)+'</span><b>'+p.weight+'%</b></div>').join('')+
 '<div class="weight16 total16"><b>'+bi('Total','合计')+'</b><b>'+weightTotal(t.weights)+'%</b></div>':'<p class="caption">'+bi('No assessment components yet','尚未设置考核项目')+'</p>')+
 '<div class="sectionTitle16"><h3>'+bi('Linked syllabi','关联大纲')+'</h3><span class="grow"></span>'+(!t.closed?icon('pick16::outline','Link',bi('Link a syllabus','关联教学大纲')):'')+'</div>'+resourcesFor(t,'','outline')+'</div></div>'
}
function bindOutline(t){
 if(t.closed)return
 for(const k of Object.keys(outlineFields()))$('#out-'+k).oninput=e=>{t.outline[k]=e.target.value;changed(false)}
}
function changeClass(){
 changed(false);renderTeaching()
}
function showLesson(){
 $('.course16')?.classList.add('lessonOpen')
 $('#plan16')?.focus({preventScroll:true})
 if(narrowTeaching.matches){
  if(innerHeight<=550)$('#home').scrollTop=0
  else $('#plan16')?.scrollIntoView({block:'start'})
 }
}
function courseForm(mode){
 const {c,t}=currentClass(),reuse=mode==='reuse',newCourse=mode==='new',info=mode==='info'
 reuseKeepKeys=new Set()
 const title=newCourse?bi('New course','新建课程'):info?bi('Course record','课程档案'):reuse?bi('Reuse in a new term','复用到新学期'):bi('Term settings','开课设置')
 const copy=reuse?['books','outline','weights','plans'].map((key,i)=>'<label class="check16"><input type="checkbox" id="take-'+key+'" checked>'+[bi('Textbooks & reference links','教材与参考文献关联'),bi('Syllabus','教学大纲'),bi('Assessment','考核方案'),bi('Weekly lesson plans','常规课次教案')][i]+'</label>').join(''):''
 const edit=mode==='term',data=edit?t:{}
 const today=new Date(),suggest=(today.getFullYear())+bi(today.getMonth()<7?' Spring':' Fall',today.getMonth()<7?' 春':' 秋')
 const manageInfo=info?(c.terms.some(t=>t.closed)?'<p class="notice162">'+bi('Closed terms keep the course details saved at closure. Changes affect open terms only.','已结课学期保留封存信息。本次修改只影响在开学期。')+'</p>':'')+'<div class="row">'+btn('archiveCourse',c.archived?bi('Restore course','恢复在开'):bi('Archive course','归档课程'),c.archived?'ArchiveRestore':'Archive')+btn('askDeleteCourse',bi('Delete course','删除课程'),'Trash2','danger16')+'</div>':''
 const form=(newCourse||info?'<div class="two16">'+field('courseName',bi('Course name','课程名称'),info?c.name:'',110)+field('courseCode',bi('Course code','课程代码'),info?c.code:'',32)+'</div>'+
 '<div class="two16">'+input16('courseCredits',bi('Credits','学分'),info?c.credits:'','number','min="0" max="100" step="0.1"')+field('courseArea',bi('Program or department','适用专业或院系'),info?c.area:'',100)+'</div>':'')+
 (info?area16('courseSummary',bi('Course description · shared by terms','课程简介 · 各学期共用'),c.summary,5)+manageInfo:
 (reuse?'<div class="copy16"><b>'+esc(c.name+' · '+termTitle(t))+'</b><div class="two16">'+copy+'</div><label class="check16"><input type="checkbox" id="keepHours" checked>'+bi('Preserve hours for each reused session. The default below applies to new sessions.','保留各次课原学时，下方学时仅用于新增课次。取消勾选可统一重设。')+'</label><p class="caption">'+bi('New dates, room and class. No make-up sessions, status, reflections or past schedules.','另排日期、教室和班级。加课、调停课、授课状态、课后记录及旧日历不带入。')+'</p><p id="copyPreview16" role="status"></p><div id="changes164"></div><div id="reuseFlags16"></div></div>':'')+
 '<div class="two16">'+field('termName',bi('Term','学期'),edit?t.name:newCourse?suggest:'',60)+field('termGroup',bi('Class / section','教学班'),data.group,80)+'</div>'+
 '<div class="two16">'+input16('termStart',bi('First regular class · optional','首次常规课日期 · 可留空'),data.start,'date','min="1900-01-01" max="2200-12-31"')+
 input16('termWeeks',bi('Teaching weeks','教学周数'),newCourse?16:t.weeks,'number','min="1" max="32" step="1"')+'</div>'+
 '<div class="three16">'+input16('termHours',bi('Hours per session','每次学时'),newCourse?2:t.hours,'number','min="1" max="12" step="1"')+
 field('termPeriod',bi('Period','节次'),data.period,50)+field('termRoom',bi('Room','教室'),data.room,70)+'</div>'+
 '<small>'+bi('Record actual delivery dates and sessions per your registrar schedule. Use Add session for extra weekly classes or make-up meetings.','按教务既定排班如实登记授课情况。同周多次课或补课可在日历中新增课次。')+'</small>')
 show(title,'<section class="courseForm16" data-mode="'+mode+'">'+form+'</section>'+submit16('commitCourse:'+mode,info||edit?bi('Save','保存'):reuse?bi('Create term','确认新开课'):bi('Create course','创建课程')),'large')
 if(reuse){
  let lastFlagSig=''
  const updateSummary=()=>{
   const weeks=Math.min(32,Math.max(1,Math.floor(+val16('termWeeks')||1)))
   const {t:dest,skip,flags}=reuseTerm(t,{weeks,hours:+val16('termHours')||2},copyOptions(),reuseKeepKeys)
   const secondary=dest.lessons.filter(l=>l.needsDate).length
   const omitted=t.lessons.filter(l=>l.extra||l.week>dest.weeks).length
   $('#copyPreview16').textContent=bi('New sessions: ','新建课次：')+dest.lessons.length+bi(' · Links: ',' · 保留关联：')+dest.links.length+
    bi(' · Excluded sessions: ',' · 不带入课次：')+omitted+bi(' · Texts omitted: ',' · 默认略过文本：')+skip.count+
    (secondary?bi(' · Additional sessions to date: ',' · 同周另需登记日期：')+secondary:'')
   const changes=dest.lessons.map((row,i)=>row.hours).reduce((n,h)=>n+h,0)
   const hoursText=bi('Planned hours: ','计划学时：')+totals(t).hours+' → '+changes
   const missing=copyOptions().books?skip.links:t.links.map(a=>a.title)
   $('#changes164').innerHTML='<b>'+hoursText+'</b>'+(missing.length?'<details open><summary>'+bi('Links not carried over: ','不带入的关联：')+missing.length+'</summary>'+missing.map(name=>'<p>'+esc(name)+'</p>').join('')+'</details>':'')
   const sig=flags.map(f=>f.key).join('|')
   if(sig!==lastFlagSig){
    lastFlagSig=sig
    for(const k of [...reuseKeepKeys])if(!flags.some(f=>f.key===k))reuseKeepKeys.delete(k)
    const box=$('#reuseFlags16')
    box.innerHTML=renderFlagChoices16(flags,'data-keep-reuse')
    box.querySelectorAll('[data-keep-reuse]').forEach(cb=>{
     cb.checked=reuseKeepKeys.has(cb.dataset.keepReuse)
     cb.onchange=()=>{
      if(cb.checked)reuseKeepKeys.add(cb.dataset.keepReuse);else reuseKeepKeys.delete(cb.dataset.keepReuse)
      updateSummary()
     }
    })
   }
  }
  $('.courseForm16').oninput=e=>{if(!e.target.hasAttribute('data-keep-reuse'))updateSummary()}
  updateSummary()
 }
 bindForm(mode)
 $(newCourse||info?'#courseName':'#termName').focus()
}
modal.addEventListener('input',e=>{
 if(!e.target.closest('.courseForm16,#schedule16,#parts16'))return
 clearIssue16()
 if(e.target.type==='date')e.target.classList.toggle('emptyDate16',!e.target.value)
})
const copyOptions=()=>({...Object.fromEntries(['books','outline','weights','plans'].map(k=>[k,$('#take-'+k).checked])),keepHours:$('#keepHours')?.checked!==false})
function commitCourse(mode){
 if(!$('.courseForm16')||$('.courseForm16').dataset.mode!==mode)return
 clearIssue16()
 let {c,t,l}=currentClass()
 let record
 if(mode==='new'||mode==='info'){
  record={name:val16('courseName'),code:val16('courseCode'),area:val16('courseArea'),credits:val16('courseCredits')}
  if(!record.name)return invalidField('courseName',bi('Enter a course name.','请填写课程名称。'))
  if(state.courses.some(x=>(mode==='new'||x!==c)&&(record.code&&courseKey(x.code)===courseKey(record.code)||courseKey(x.name)===courseKey(record.name)&&!record.code&&!x.code)))
   return invalidField(record.code?'courseCode':'courseName',bi('Course already exists. Reuse it or enter a different code.','已有同一课程，请复用或填写不同的课程代码。'))
  if(!$('#courseCredits').validity.valid)return invalidField('courseCredits',bi('Use 0 to 100, in tenths.','请填写 0 到 100 之间的学分，最多一位小数。'))
  if(mode==='info'){
   for(const term of c.terms)if(term.closed)term.frozen??=archiveHeader(c)
   Object.assign(c,record,{summary:val16('courseSummary')});finishForm()
   closeDlg();changeClass();return
  }
 }
 const details={name:val16('termName'),group:val16('termGroup'),room:val16('termRoom'),period:val16('termPeriod'),
  weeks:+val16('termWeeks'),start:val16('termStart'),hours:+val16('termHours')}
 if(!details.name)return invalidField('termName',bi('Enter a term.','请填写学期，如 2027 春。'))
 if(mode!=='new'&&c.terms.some(x=>(mode!=='term'||x!==t)&&courseKey(x.name)===courseKey(details.name)&&courseKey(x.group)===courseKey(details.group)))
  return invalidField('termGroup',bi('This section already exists for the term. Change the section or term.','本学期已有这个教学班，请更换班级或学期。'))
 if(!validCount16('termWeeks',32))return invalidField('termWeeks',bi('Enter 1 to 32 weeks.','教学周数为 1 至 32。'))
 if(!validCount16('termHours',12))return invalidField('termHours',bi('Enter 1 to 12 hours.','学时为 1 至 12 的整数。'))
 if(dateInvalid16('termStart'))return invalidField('termStart',bi('Choose a valid date.','请选择有效的首次上课日期。'))
 if(mode==='term'){
  if(t.closed)return
  const removed=t.lessons.filter(row=>row.week>details.weeks)
  if(removed.some(row=>row.status!=='planned'||row.extra||row.date||row.room||row.period||row.reflection||row.hours!==t.hours||
   Object.keys(planFields()).some(k=>row[k])||t.links.some(a=>a.lesson===row.id)))
   return invalidField('termWeeks',bi('Later weeks already have content. Keep these weeks or create a separate term.','后续周次已安排教学内容，不能直接删减。请保留原周次或另开学期。'))
  const lessons=t.lessons.filter(row=>row.week<=details.weeks)
  for(let i=t.weeks+1;i<=details.weeks;i++)lessons.push(makeLesson(i,details.hours))
  if(conflicts16({...t,...details,lessons}))return invalidField('termStart',bi('The new schedule overlaps a dated session. Check dates and periods.','该排期与已有课次重叠，请核对日期和节次。'))
  for(const row of lessons)if(row.status!=='done'&&!row.extra&&row.hours===t.hours)row.hours=details.hours
  Object.assign(t,details,{lessons})
  if(!lessons.includes(l))state.classView.lesson=lessons[0].id
 }else{
  const dest=mode==='reuse'?reuseTerm(t,details,copyOptions(),reuseKeepKeys).t:newOffering(details)
  if(mode==='new'){c={...record,id:uid(),summary:'',terms:[]};viewingArchivedCourses=false;state.courses.unshift(c)}
  c.terms.unshift(dest);chooseClass(c,dest)
 }
 finishForm();closeDlg();changeClass()
}
function canRemoveLesson16(t,l){
 return l.extra||t.lessons.filter(x=>x.week===l.week).length>1
}
function sessionForm(adding){
 const {t,l}=currentClass()
 if(t.closed)return
 const src=adding?makeLesson(l.week,t.hours,true):l
 const weeks=Object.fromEntries(Array.from({length:t.weeks},(_,i)=>[i+1,weekTitle(i+1)]))
 const movable=adding||canRemoveLesson16(t,l)
 const kindPicker=adding?selectField('sessionKind',bi('Session type','课次性质'),{
  extra:bi('Extra / make-up (this term only)','加课／补课（仅本学期）'),
  regular:bi('Regular class (reusable next term)','常规课次（随教案跨学期复用）')
 },'extra'):''
 show(adding?bi('Add session','新增课次'):bi('Adjust session','调整课次'),
  '<section id="schedule16">'+kindPicker+'<div class="two16">'+(movable?selectField('sessionWeek',bi('Teaching week','教学周'),weeks,String(src.week)):'<b>'+weekTitle(l.week)+'</b>')+
  input16('meetingHours',bi('Hours','课次学时'),src.hours,'number','min="1" max="12" step="1"')+'</div>'+
  input16('meetingDay',adding||l.extra||l.needsDate?bi('Class date','上课日期'):bi('Override date · blank uses regular schedule','授课／调课日期 · 留空按首课推算'),src.date,'date','min="1900-01-01" max="2200-12-31"')+
  '<div class="two16">'+field('meetingPeriod',bi('Period','节次'),src.period,50)+field('meetingRoom',bi('Room','教室'),src.room,70)+'</div>'+
  input16('meetingTopic',bi('Topic','主题'),src.topic,'text','maxlength="200"')+
  (!adding&&canRemoveLesson16(t,l)?btn('removeSession',bi('Remove session','删除此次课'),'Trash2','danger16'):'')+
  '</section>'+submit16('saveMeeting:'+(adding?'add':'edit'),bi('Save','保存')))
 bindForm(adding?'add':'edit')
 $('#meetingDay').focus()
}
function saveMeeting(mode){
 const {t,l}=currentClass()
 if(t.closed||!$('#schedule16'))return
 clearIssue16()
 if(!validCount16('meetingHours',12))return invalidField('meetingHours',bi('Enter 1 to 12 hours.','请输入 1 至 12 的整数。'))
 if(dateInvalid16('meetingDay'))return invalidField('meetingDay',bi('Choose a valid date.','请选择有效日期。'))
 const isExtra=mode==='add'?($('#sessionKind')?.value!=='regular'):l.extra
 const record=mode==='add'?makeLesson(l.week,t.hours,isExtra):{...l}
 if(mode==='add'&&!isExtra)record.needsDate=true
 Object.assign(record,{week:+($('#sessionWeek')?.value||l.week),date:val16('meetingDay'),period:val16('meetingPeriod'),room:val16('meetingRoom'),
  hours:+val16('meetingHours'),topic:val16('meetingTopic'),extra:isExtra})
 if(record.status==='done'&&!meetingDate(t,record))return invalidField('meetingDay',bi('A completed class needs a date.','已上课的课次需要日期。'))
 if(conflicts16({...t,lessons:t.lessons.filter(x=>x.id!==record.id).concat(record)},record.id))
  return invalidField('meetingPeriod',bi('Another session has this date and period. Change the date or period.','同一天已有相同节次，请更换日期或节次。'))
 if(mode==='add')t.lessons.push(record)
 else Object.assign(l,record)
 t.lessons.sort((a,b)=>a.week-b.week||Number(a.extra)-Number(b.extra))
 finishForm();state.classView.lesson=record.id
 closeDlg();changeClass();showLesson()
}
function weightRow(v){
 return '<div class="component16">'+input16('part-'+uid(),bi('Component','考核项目'),v.label,'text','maxlength="80"')+
 input16('weight-'+uid(),bi('Weight (%)','占比 (%)'),v.weight,'number','step="0.01" min="0.01" max="100"')+
 icon('unused16','Trash2',bi('Remove component','移除此项')).replace('data-a="unused16"','data-remove-part')+'</div>'
}
function components16(){
 return $$('.component16').map(row=>({label:row.querySelector('input').value.trim(),weight:+row.querySelector('[type=number]').value}))
}
function updateTotal16(){
 const total=weightTotal(components16())
 $('#total16').textContent=bi('Total: ','合计：')+total+'%'
 $('#total16').classList.toggle('warn16',total!==100)
}
function weights16(){
 const {t}=currentClass()
 if(t.closed)return
 const content=t.weights.length?t.weights:[{label:'',weight:''}]
 show(bi('Assessment weights','设置考核占比'),'<section><div id="parts16">'+content.map(weightRow).join('')+'</div><div class="row">'+btn('addPart16',bi('Add component','添加考核项目'),'Plus')+'<span class="grow"></span><b role="status" id="total16"></b></div></section>'+submit16('commitWeights',bi('Save','保存')))
 $('#parts16').oninput=updateTotal16
 $('#parts16').onclick=e=>{const b=e.target.closest('[data-remove-part]');if(b){b.closest('.component16').remove();updateTotal16()}}
 updateTotal16()
 bindForm('weights')
}
const unreferencedCourseSamples=safeDemoEntries
Object.assign(actions,{
 teaching:()=>openTeaching(),
 toggleArchivedCourses(){
  viewingArchivedCourses=!viewingArchivedCourses
  const next=(viewingArchivedCourses?archivedCourses16():activeCourses16())[0]
  if(next)chooseClass(next,next.terms[0])
  renderTeaching()
  changed(false)
 },
 createCourse:()=>courseForm('new'),courseInfo:()=>courseForm('info'),copyTerm:()=>courseForm('reuse'),commitCourse,
 archiveCourse(){
  const {c}=currentClass()
  if(!c)return
  c.archived=!c.archived
  closeDlg()
  viewingArchivedCourses=false
  const next=activeCourses16()[0]
  chooseClass(next,next?.terms[0])
  changeClass()
  say(c.archived?bi('Course archived','课程已归档'):bi('Course restored','课程已恢复'))
 },
 askDeleteCourse(){
  const {c}=currentClass()
  if(!c)return
  if(c.terms.some(t=>t.closed))throw Error(bi('Reopen closed terms before deleting this course, or archive the course instead.','该课程含已结课锁定的学期。请先解锁相应学期后再删除，或改用归档课程。'))
  const samples=unreferencedCourseSamples(c)
  show(bi('Delete course?','确认删除这门课程？'),'<section><b>'+esc(courseTitle(c))+'</b><p>'+bi('Deletes all terms and lesson plans under this course. Saved library entries stay intact.','将删除该课程下的全部开课学期与教案。个人知识库中的正式条目保持不变。')+'</p>'+
   (samples.length?'<label class="check16"><input type="checkbox" id="cleanDemoEntries">'+bi('Also remove unused, unchanged examples','同时移除未修改且未使用的示例条目')+'</label><ul class="demoList162">'+samples.map(e=>'<li>'+esc(e.title)+'</li>').join('')+'</ul>':'')+backupNotice()+
   '</section>'+submit16('confirmDeleteCourse',bi('Delete course','确认删除'),'Trash2'))
 },
 async confirmDeleteCourse(){
  const {c}=currentClass()
  if(!c||c.terms.some(t=>t.closed))return
  const dropSamples=$('#cleanDemoEntries')?.checked?new Set(unreferencedCourseSamples(c).map(e=>e.id)):new Set()
  return protectedChange('course',()=>({next:{...state,courses:state.courses.filter(x=>x!==c),entries:state.entries.filter(e=>!dropSamples.has(e.id)),classView:{}}}),next=>{
   state.courses=next.courses;state.entries=next.entries
   if(viewingArchivedCourses&&!archivedCourses16().length)viewingArchivedCourses=false
   const course=(viewingArchivedCourses?archivedCourses16():activeCourses16())[0]
   chooseClass(course,course?.terms[0])
   closeDlg();changeClass();say(bi('Course deleted · snapshot saved','课程已删除，已留快照'))
  })
 },
 openCourse(id){const c=state.courses.find(x=>x.id===id);if(c)openTeaching(c)},
 tab16(tab){state.classView.tab=tab;changeClass();$('[data-a="tab16:'+tab+'"]').focus({preventScroll:true})},
 session16(id){
  const scroll=$('#sessionList').scrollTop
  state.classView.lesson=id
  changeClass()
  $('#sessionList').scrollTop=scroll
  if(narrowTeaching.matches)showLesson()
  else $('#sessionList [aria-pressed=true]').focus({preventScroll:true})
 },
 sessionList(){
  $('.course16').classList.remove('lessonOpen')
  const active=$('#sessionList [aria-pressed=true]')
  active.focus()
  active.scrollIntoView({block:'nearest'})
 },
 termInfo(){
  const {c,t}=currentClass()
  show(termTitle(t),'<section><p>'+esc(c.name)+'</p>'+(!t.closed?btn('editTerm',bi('Edit term and schedule','修改开课信息与常规排课'),'CalendarCog','wide'):'')+
   btn('copyTerm',bi('Reuse in a new term','复用到新学期'),'CopyPlus','wide')+btn('closeTerm',t.closed?bi('Reopen for editing','重新开启编辑'):bi('Close term and lock plans','结课并锁定教学安排'),'LockKeyhole','wide')+
   (c.terms.length>1&&!t.closed?btn('askDeleteTerm',bi('Delete this term offering','删除本次开课记录'),'Trash2','wide danger16'):'')+'</section>')
 },
 askDeleteTerm(){
  const {c,t}=currentClass()
  if(!t||t.closed||c.terms.length<=1)return
  show(bi('Delete term offering?','确认删除本次开课记录？'),'<section><b>'+esc(c.name+' · '+termTitle(t))+'</b><p>'+bi('Deletes only this term schedule and its lesson plans. Other terms and library originals remain intact.','仅删除本学期的授课与教案记录；该课程的其他学期及知识库原件不受影响。')+'</p>'+backupNotice()+'</section>'+submit16('confirmDeleteTerm',bi('Delete term','确认删除'),'Trash2'))
 },
 async confirmDeleteTerm(){
  const {c,t}=currentClass()
  if(!t||t.closed||c.terms.length<=1)return
  const terms=c.terms.filter(x=>x!==t)
  return protectedChange('term',()=>({next:{...state,courses:state.courses.map(x=>x===c?{...c,terms}:x),classView:{course:c.id,term:terms[0].id}}}),()=>{
   c.terms=terms;chooseClass(c,c.terms[0])
   closeDlg();changeClass();say(bi('Term removed · snapshot saved','开课记录已删除，已留快照'))
  })
 },
 editTerm:()=>courseForm('term'),
 closeTerm(){
  const {c,t}=currentClass()
  if(!t.closed)t.frozen=archiveHeader(c)
  else delete t.frozen
  t.closed=!t.closed;closeDlg();changeClass()
 },
 editSession:()=>sessionForm(false),addSession:()=>sessionForm(true),saveMeeting,
 removeSession(){
  const {t,l}=currentClass()
  if(!canRemoveLesson16(t,l)||t.closed)return
  show(bi('Remove session?','确认删除这次课？'),'<section><p>'+esc(sessionTitle(l))+'</p><p>'+bi('Removes this plan and its links, not library entries. This cannot be undone.','同时删除本次教案和资料关联，无法撤销。知识库条目保留。')+'</p></section>'+submit16('confirmRemoval',bi('Remove','确认删除'),'Trash2'))
 },
 async confirmRemoval(){
  const {c,t,l}=currentClass()
  if(!canRemoveLesson16(t,l)||t.closed)return
  const lessons=t.lessons.filter(x=>x!==l),links=t.links.filter(a=>a.lesson!==l.id)
  const terms=c.terms.map(x=>x===t?{...t,lessons,links}:x)
  return protectedChange('session',()=>({next:{...state,courses:state.courses.map(x=>x===c?{...c,terms}:x)}}),()=>{
   Object.assign(t,{lessons,links})
   chooseClass(c,t,t.lessons.find(x=>x.week===l.week)||t.lessons[0])
   closeDlg();changeClass()
  })
 },
 weights16,
 addPart16(){
  $('#parts16').insertAdjacentHTML('beforeend',weightRow({label:'',weight:''}))
  $('#parts16 .component16:last-child input').focus()
 },
 commitWeights(){
  const {t}=currentClass()
  if(t.closed)return
  clearIssue16()
  const rows=components16(),seen=new Set()
  for(const [i,p] of rows.entries()){
   const [label,n]=$$('.component16')[i].querySelectorAll('input')
   if(!p.label||seen.has(courseKey(p.label)))return invalidField(label.id,bi('Use a distinct component name.','请填写不重复的考核项目。'))
   seen.add(courseKey(p.label))
   if(!p.weight||!n.validity.valid)return invalidField(n.id,bi('Enter a value from 0.01 to 100.','请输入 0.01 至 100，最多两位小数。'))
  }
  if(!rows.length||!assessValid(rows))throw Error(bi('Weights must add up to 100%.','考核占比合计应为 100%。'))
  t.weights=rows;finishForm();closeDlg();changeClass()
 }
})
function demoCourse(){
 const existing=state.courses.find(c=>c.demo)
 if(existing){existing.archived=false;viewingArchivedCourses=false;return openTeaching(existing)}
 const c={id:uid(),demo:true,name:bi('Field observation & interviewing','田野观察与访谈方法'),code:'SOC 206',area:bi('Social inquiry · Sample','社会研究 · 虚构示例'),credits:'2',summary:bi('A fictional seminar on fieldwork.','用虚构案例练习田野记录、访谈设计与证据核对。'),terms:[]}
 const t=newOffering({name:bi('Fall 2026','2026 秋'),group:bi('Section A','研讨班 A'),room:bi('North 302','北楼 302'),period:bi('Periods 3–4','第 3–4 节'),weeks:16,hours:2,start:'2026-09-08'})
 const zh=['从好奇到研究问题','进入现场与知情同意','观察单位与记录方法','设计半结构式访谈','现场观察练习','追问与倾听','整理访谈逐字稿','比较两份现场笔记','寻找反例','材料编码练习','从编码到主题','核对来源与引文','伦理与匿名化','小组互评','课堂展示','研究反思']
 const en=['From curiosity to a question','Access and consent','Units of observation','Interview design','Observation workshop','Probing and listening','Transcription','Comparing field notes','Counterexamples','Coding materials','Developing themes','Verifying sources','Ethics and anonymity','Peer review','Presentations','Reflection']
 t.outline={objectives:bi('Formulate a question and prepare a source-based observation report.','能把日常观察转化为可研究的问题，独立整理材料，写出有出处的观察报告。'),
 content:bi('Observation, interviewing, analysis and a final report.','以公共阅读空间为例，练习现场记录、访谈设计、材料分析与报告写作。'),
 methods:bi('Paired observations, workshops and peer feedback.','双人观察、课堂实作与小组互评。'),
 criteria:bi('Assess the quality of records and the link between claims and sources.','依据记录的完整性、证据与结论的对应关系及反思质量评价。')}
 t.weights=[{label:bi('Field notes','观察笔记'),weight:30},{label:bi('Interview design','访谈设计'),weight:30},{label:bi('Final report','期末报告'),weight:40}]
 t.lessons.forEach((l,i)=>{
  l.topic=bi(en[i],zh[i])
  if(i<2){l.status='done';l.aim=bi('Explain the purpose of the exercise.','明确本次任务和记录边界。');l.steps=bi('Example, practice, debrief.','案例导入，分组练习，讨论反馈。')}
 })
 const l=t.lessons[2]
 Object.assign(l,{aim:bi('Distinguish people from occupied seats.','能区分在座人数与座位占用数，给出可复核的记录规则。'),focus:bi('Agreement between observers.','同一现象怎样划分观察单位？'),steps:bi('10 min · Examine the example\n45 min · Record independently\n35 min · Compare records and revise the rules','10 分钟｜比较两份阅览室观察记录\n45 分钟｜两人独立记录，标出判断不一致的地方\n35 分钟｜讨论差异，修订观察规则'),prep:bi('Read chapter 2 and bring a blank observation sheet.','阅读教材第二章，准备一张空白观察表。'),task:bi('Submit a field note with the coding rules.','提交一份附有判断规则的观察笔记。')})
 const book=prepare({...newEntry('reference',bi('Field Methods: A Fictional Reader','田野研究入门（虚构教材）'),{type:'book',edition:'2',publisher:bi('Sample Press','示例出版社'),author:[{literal:bi('Sample Teaching Group','示例教学组')}],issued:{'date-parts':[[2025]]}}),demoCourse:c.id})
 const note=prepare({...newEntry('teaching',bi('Reading room observation sheet','阅览室观察记录表（示例）')),body:bi('Time, people present, occupied seats, uncertainty.','记录时点、在座人数、物品占座数、无法判断的情形。'),folder:c.name,demoCourse:c.id})
 for(const e of [book,note])e.demoBaseline=sampleStamp(e)
 state.entries.unshift(book,note)
 t.links.push(classLink(book,'book'),classLink(note,'reading',l.id))
 c.terms.push(t);viewingArchivedCourses=false;state.courses.unshift(c);openTeaching(c,t,l,'calendar')
}
actions.demoCourse=demoCourse
