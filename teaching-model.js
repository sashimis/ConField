// A course is permanent. All mutable delivery data belongs to one offering.
let viewingArchivedCourses=false
const activeCourses16=()=>state.courses.filter(c=>!c.archived)
const archivedCourses16=()=>state.courses.filter(c=>!!c.archived)
const planFields=()=>({
 topic:bi('Topic','课次主题'),aim:bi('Learning outcomes','课次目标'),focus:bi('Key points and difficulties','重点与难点'),
 steps:bi('Activities and timing','教学过程与时间分配'),prep:bi('Preparation and readings','课前准备与阅读'),task:bi('Assignment','课后任务')
})
const outlineFields=()=>({
 objectives:bi('Learning outcomes','课程目标'),content:bi('Content and sequence','教学内容与进度安排'),
 methods:bi('Teaching methods','教学方法'),criteria:bi('Assessment criteria','评价标准与考核要求')
})
const lessonStates=()=>({planned:bi('Planned','待上课'),done:bi('Taught','已上课'),off:bi('Cancelled','停课')})
const roles16=()=>({book:bi('Textbook','教材'),outline:bi('Syllabus','教学大纲'),plan:bi('Lesson plan','教案'),reading:bi('Reading','参考资料'),calendar:bi('Teaching calendar','教学日历'),assessment:bi('Assessment','考核方案')})
const courseTitle=c=>[c.code,c.name].filter(Boolean).join(' · ')
const termTitle=t=>[t.name,t.group].filter(Boolean).join(' · ')
const weekTitle=w=>bi('Week '+w,'第 '+w+' 周')
const sessionTitle=l=>weekTitle(l.week)+' · '+(l.topic||bi('Untitled session','未填写主题'))
const courseKey=s=>String(s||'').trim().normalize('NFKC').replace(/\s+/g,' ').toLowerCase()
const rowStatus=l=>lessonStates()[l.status]
function currentClass(){
 const sel=state.classView||{}
 const pool=viewingArchivedCourses?archivedCourses16():activeCourses16()
 const c=pool.find(x=>x.id===sel.course)||pool[0]
 const t=c?.terms.find(x=>x.id===sel.term)||c?.terms[0]
 const l=t?.lessons.find(x=>x.id===sel.lesson)||t?.lessons[0]
 return {c,t,l}
}
function chooseClass(c,t,l,tab='calendar'){
 viewingArchivedCourses=!!c?.archived
 state.classView=c&&t?{course:c.id,term:t.id,lesson:(l||t.lessons[0]).id,tab}:{}
}
function dayISO(date,days=0){
 if(!date)return ''
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return ''
 const d=new Date(date+'T00:00:00Z')
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)return ''
 d.setUTCDate(d.getUTCDate()+days)
 return d.toISOString().slice(0,10)
}
function meetingDate(t,l){
 return l.date||(l.extra||l.needsDate?'':dayISO(t.start,7*(l.week-1)))
}
function displayDay(t,l,full=false){
 const iso=meetingDate(t,l)
 if(!iso)return bi('Unscheduled','待排期')
 const date=new Date(iso+'T00:00:00Z')
 return (full?iso:iso.slice(5))+' '+new Intl.DateTimeFormat(locale,{weekday:'short',timeZone:'UTC'}).format(date)
}
function totals(t){
 const active=t.lessons.filter(l=>l.status!=='off')
 const hours=list=>list.reduce((a,l)=>a+l.hours,0)
 return {hours:hours(active),taught:hours(active.filter(l=>l.status==='done')),pending:active.filter(l=>!meetingDate(t,l)).length,
  planned:active.length,designed:active.filter(l=>l.topic.trim()&&l.steps.trim()).length}
}
function meetingPeriod(t,l){return l.period||(l.needsDate?'':t.period)}
function slotKey(text){
 return courseKey(text).replace(/\s+/g,'').replace(/[‐‑‒–—−－~～至]/g,'-')
}
function archiveHeader(c){
 return Object.fromEntries(['name','code','area','summary','credits'].map(k=>[k,c[k]||'']))
}
function courseAt(c,t){return t?.closed&&t.frozen?{...c,...t.frozen}:c}
function scheduleOverlaps(t){
 const busy=new Map()
 for(const {c,t:other} of terms16()){
  if(other.id===t.id||other.closed)continue
  for(const row of other.lessons){
   const day=meetingDate(other,row),slot=slotKey(meetingPeriod(other,row))
   if(day&&slot&&row.status!=='off'){
    const key=day+'|'+slot
    if(!busy.has(key))busy.set(key,new Set())
    busy.get(key).add(c.name+' · '+termTitle(other))
   }
  }
 }
 return t.lessons.flatMap(row=>{
  if(row.status==='off')return []
  const day=meetingDate(t,row),slot=meetingPeriod(t,row)
  return [...(busy.get(day+'|'+slotKey(slot))||[])].map(name=>day+' · '+slot+' · '+name)
 })
}
function conflicts16(t,only=null){
 if(only){
  const row=t.lessons.find(x=>x.id===only)
  if(!row||row.status==='off')return false
  const day=meetingDate(t,row),slot=slotKey(meetingPeriod(t,row))
  return !!day&&!!slot&&t.lessons.some(x=>x!==row&&x.status!=='off'&&meetingDate(t,x)===day&&slotKey(meetingPeriod(t,x))===slot)
 }
 const times=new Set()
 return t.lessons.some(l=>{
  const day=meetingDate(t,l),slot=slotKey(meetingPeriod(t,l))
  if(!day||!slot||l.status==='off')return false
  const key=day+'|'+slot
  if(times.has(key))return true
  times.add(key)
  return false
 })
}
function makeLesson(week,hours,extra=false){
 return {id:uid(),week,hours,extra,date:'',room:'',period:'',status:'planned',reflection:'',
  topic:'',aim:'',focus:'',steps:'',prep:'',task:''}
}
function newOffering(details){
 const t={id:uid(),...details,closed:false,links:[],weights:[],outline:{objectives:'',content:'',methods:'',criteria:''}}
 t.lessons=Array.from({length:t.weeks},(_,i)=>makeLesson(i+1,t.hours))
 return t
}
// Flag concrete calendar dates and personal/roster identifiers without wiping chapter, page, headcount or year spans.
function inspectReusableText(value){
 const text=String(value||'')
 if(!text.trim())return {text,flagged:false,hits:[]}
 const rules=[
  /\b(?:19|20|21)\d{2}[-/.](?:1[0-2]|0?[1-9])[-/.](?:3[01]|[12]\d|0?[1-9])\b/g,
  /(?:(?:19|20|21)\d{2}\s*年\s*(?:1[0-2]|0?[1-9])\s*月(?:\s*(?:3[01]|[12]\d|0?[1-9])\s*[日号]?)?|(?:^|[^\d])(?:1[0-2]|0?[1-9])\s*月\s*(?:3[01]|[12]\d|0?[1-9])\s*[日号]?)/g,
  /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(?:3[01]|[12]\d|[1-9])(?:st|nd|rd|th)?\b/gi,
  /\bMay\s+(?:3[01]|[12]\d|[1-9])(?:st|nd|rd|th)?\b/g,
  /\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g,
  /(?<!\d)\d{8,}(?!\d)/g,
  /(?:花名册|成绩单|考勤表|学生名单|student\s+roster|gradebook|attendance\s+sheet|学号\s*[:：#]?\s*\d{5,}|student\s*(?:id|number)\s*[:：#]?\s*\d{5,})/gi
 ]
 const found=new Set()
 for(const re of rules){
  for(const m of text.matchAll(re)){
   const token=m[0].trim()
   if(token)found.add(token)
  }
 }
 const hits=[...found]
 return {text,flagged:hits.length>0,hits}
}
function reusableText(value,skip,keep=false){
 const info=inspectReusableText(value)
 if(info.flagged&&!keep){
  skip.count++
  return ''
 }
 return info.text
}
// Copy only reusable content. Never clone an entire term, an attendance record or an adjustment.
function reuseTerm(source,details,options,keepKeys=new Set()){
 const t=newOffering(details),skip={count:0,materials:0},flags=[]
 const checkField=(key,label,raw)=>{
  const info=inspectReusableText(raw)
  if(!info.flagged)return info.text
  flags.push({key,label,hits:info.hits,preview:info.text.slice(0,80)})
  if(keepKeys.has(key))return info.text
  skip.count++
  return ''
 }
 if(options.outline){
  const labels=outlineFields()
  for(const k of Object.keys(labels))t.outline[k]=checkField('outline:'+k,roles16().outline+' · '+labels[k],source.outline[k])
 }
 if(options.weights&&source.weights.length){
  t.weights=source.weights.map((w,idx)=>{
   const key='weight:'+idx,info=inspectReusableText(w.label)
   if(!info.flagged)return {label:w.label,weight:w.weight}
   flags.push({key,label:roles16().assessment+' · '+w.label,hits:info.hits,preview:w.label})
   if(keepKeys.has(key))return {label:w.label,weight:w.weight}
   skip.count++
   let cleaned=w.label
   for(const h of info.hits)cleaned=cleaned.replaceAll(h,'').trim()
   cleaned=cleaned.replace(/^[\s·\-—:：,，]+|[\s·\-—:：,，]+$/g,'')
   return {label:cleaned||(bi('Component ','考核项目 ')+(idx+1)),weight:w.weight}
  })
 }
 const mapped=new Map(),filledWeeks=new Set()
 skip.links=[]
 if(options.plans){
  const pLabels=planFields()
  for(const old of source.lessons){
   if(old.week>t.weeks||old.extra)continue
   let dest
   if(!filledWeeks.has(old.week)){
    filledWeeks.add(old.week)
    dest=t.lessons[old.week-1]
   }else{
    dest=makeLesson(old.week,details.hours||t.hours,false)
    dest.needsDate=true
    t.lessons.push(dest)
   }
   if(options.keepHours!==false)dest.hours=old.hours
   for(const fk of Object.keys(pLabels)){
    dest[fk]=checkField('lesson:'+old.id+':'+fk,weekTitle(old.week)+' · '+pLabels[fk],old[fk])
   }
   mapped.set(old.id,dest.id)
  }
  t.lessons.sort((a,b)=>a.week-b.week||Number(a.extra)-Number(b.extra))
 }
 if(options.books)for(const link of source.links){
  const e=getEntry(link.entry)
  if(!e||e.archived||!['book','reading'].includes(link.role)||(link.lesson&&!mapped.has(link.lesson))){
   skip.materials++
   const reason=!e||e.archived?bi('Unavailable or archived','不可用或已归档'):!['book','reading'].includes(link.role)?bi('Term-specific record','原学期记录'):bi('Session omitted','未复用对应课次')
   skip.links.push((link.title||e?.title||'')+' · '+reason);continue
  }
  t.links.push({entry:link.entry,lesson:link.lesson?mapped.get(link.lesson):'',role:link.role,title:link.title,info:link.info,stamp:link.stamp})
 }
 t.reusedFrom=source.id
 return {t,skip,flags}
}
function weightTotal(rows){return rows.reduce((sum,v)=>sum+Math.round(v.weight*100),0)/100}
function assessValid(rows){
 return !rows.length||(weightTotal(rows)===100&&rows.every(v=>v.label.trim()&&Number.isFinite(v.weight)&&v.weight>0&&v.weight<=100))
}
function terms16(includeArchived=false){
 return state.courses.filter(c=>includeArchived||!c.archived).flatMap(c=>c.terms.map(t=>({c,t})))
}
function checkCourseData(courses){
 if(!Array.isArray(courses))return false
 const ids=new Set()
 const valid=x=>x&&typeof x.id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x.id)&&!ids.has(x.id)&&ids.add(x.id)
 return courses.every(c=>valid(c)&&typeof c.name==='string'&&Array.isArray(c.terms)&&c.terms.length&&c.terms.every(t=>
  valid(t)&&typeof t.name==='string'&&Number.isInteger(t.weeks)&&t.weeks>=1&&t.weeks<=32&&(!t.start||dayISO(t.start))&&
  Array.isArray(t.lessons)&&t.lessons.length&&Array.isArray(t.links)&&Array.isArray(t.weights)&&assessValid(t.weights)&&
  Object.keys(outlineFields()).every(k=>typeof t.outline?.[k]==='string')&&
  t.lessons.every(l=>valid(l)&&Number.isInteger(l.week)&&l.week>=1&&l.week<=t.weeks&&Number.isInteger(l.hours)&&l.hours>=1&&l.hours<=12&&
   (!l.date||dayISO(l.date))&&Object.hasOwn(lessonStates(),l.status)&&Object.keys(planFields()).every(k=>typeof l[k]==='string'))&&
  t.links.every(a=>a&&Object.hasOwn(roles16(),a.role)&&typeof a.entry==='string'&&(!a.lesson||t.lessons.some(l=>l.id===a.lesson)))
 ))
}
