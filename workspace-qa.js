await startup
const report={mode,phase,checks:[]}
const check=(ok,msg)=>{if(!ok)throw Error(msg);report.checks.push(msg)}
const wait=async f=>{for(let i=0;i<70;i++){if(f())return;await new Promise(r=>setTimeout(r,65))}throw Error('timeout')}
const snap=async(name,width=1220)=>{await flush();$('#toast').textContent='';await call('snapshot',{name,width})}
const fill=(id,v,ev='input')=>{const n=$('#'+id);n.value=String(v);n.dispatchEvent(new Event(ev,{bubbles:true}))}
const failExpected=async fn=>{try{await fn();return false}catch{return true}}
const data=()=>call('load').then(s=>s?JSON.parse(s):{})
const emit=async()=>call('export',{ext:'json',title:'probe-'+phase,body:base64(JSON.stringify(report,null,2))})
const merge=async name=>{await actions.openLegacyImport();await actions.runLegacyImport(name);await actions.commitLegacy();closeDlg()}
const inspectPersonal=async()=>{
 const shelf=writingShelf(),d=shelf.docs.find(d=>d.title==='Legacy-cited-draft')
 actions.personalDoc(d.id)
 const r=refList()[0]
 check(r.valid&&r.ref.at===2&&r.item.name==='Notes.md','material locatable at line 2')
 check(shelf.pins.length===1&&getEntry(shelf.pins[0]),'pins resolve')
 check(Object.values(state.pendingEntries).some(v=>v.values.entryTitle==='Unfinished old entry'),'unfinished entry')
 check(pageBuffers().some(v=>v.text==='unfinished old note'),'scope and page draft')
 check(Object.keys(state.readingPositions.personal).length===1,'reading position')
 check(d.versions.length===1&&d.versions[0].refs.old.id===r.item.id,'history and reference identity')
 if(mode==='populated'){
  check(shelf.items.length===2&&r.item.code==='M002'&&shelf.items[0].code==='M001','both material codes unique')
  check(shelf.docs.some(x=>x.title==='Destination'),'existing draft preserved')
 }
 await actions.ref(0);check(sourceSession.loaded&&sourceSession.at===2&&sourceSession.lines[1]==='Second observation','open actual source');closeDlg()
 await call('export',{ext:'docx',title:'Migrated-'+mode+'-'+phase,body:await makeBody('docx')})
 check(true,'exported after merge')
 report.merged={items:shelf.items.length,docs:shelf.docs.length,ref:r.label,pins:shelf.pins.length}
}
try{
 await switchLanguage('zh-Hans')
 if(mode==='dbAbort'){
  if(phase==='first'){
   const x=await call('importLegacy',{name:'Beta-15'}),raw=JSON.parse(await call('load'))
   const source=JSON.parse(x.raw).projects.find(p=>p.personal)
   const file=source.items[0]
   source.id=uid()
   source.pins=[]
   source.personal=false
   source.docs[0].id=uid()
   raw.projects.push(source)
   const manifest=[{id:file.id,digest:file.digest,source:JSON.parse(x.raw).projects.find(p=>p.personal).id,owner:source.id}]
   const attempt=token=>call('commitLegacy',{token,name:'Beta-15',raw:JSON.stringify(raw),files:manifest})
   const before=await call('load')
   check(await failExpected(()=>attempt('stale')),'reject stale preview token')
   check(await failExpected(()=>attempt(x.token)),'SQLite trigger aborts a transaction after files are placed')
   check(await call('load')===before,'pre-transaction database restored')
  }
  check(!state.projects.some(p=>p.docs.some(d=>d.title==='Legacy-cited-draft')),'failed transaction stays rolled back')
 }else if(['empty','populated','missing','changed','rollback','noBackup','preview15'].includes(mode)){
  const bad=['missing','changed','rollback','noBackup'].includes(mode),name=mode==='preview15'?'Preview-15':'Beta-15'
  if(phase==='first'){
   check($('#home [data-a=openLegacyImport]'),'home import entry')
   if(mode==='populated'||bad){
    makePersonal('Destination')
    itemOf(project,'Current.txt','note',{text:'Current content'})
    changed(false);actions.projects()
   }
   await flush()
   const before=metadataKey(state),onDisk=await call('load')
   await actions.openLegacyImport();await actions.runLegacyImport(name)
   check(!!$('#modal.review162')&&metadataKey(state)===before,'preview does not modify current workspace')
   if(mode==='populated')await snap('mergeReview')
   closeDlg()
   check(!actions.commitLegacy&&metadataKey(state)===before&&await call('load')===onDisk,'cancel leaves source and destination intact')
   await actions.openLegacyImport();await actions.runLegacyImport(name)
   if(bad){
    if(mode==='rollback')await call('probeReject')
    check(await failExpected(actions.commitLegacy),'invalid commit rejected')
    check(metadataKey(state)===before&&await call('load')===onDisk,'unchanged live state and SQLite')
    closeDlg()
   }else{
    await actions.commitLegacy()
    if(mode==='populated')await snap('mergeDone')
    closeDlg()
    const count=state.projects.length
    await merge(name)
    check(state.projects.length===count&&writingShelf().docs.filter(d=>d.title==='Legacy-cited-draft').length===1,'repeat import no duplicates')
    const trial=await call('importLegacy',{name})
    const broken=JSON.parse(trial.raw)
    broken.projects.find(p=>p.personal).docs[0].refs.old.id=uid()
    check(await failExpected(()=>transferPlan({...trial,raw:JSON.stringify(broken)})),'unresolved reference rejected')
    const collision=JSON.parse(trial.raw)
    collision.entries[0].title='Conflicting title'
    check(await failExpected(()=>transferPlan({...trial,raw:JSON.stringify(collision)})),'record ID conflict rejected')
   }
  }
  if(bad)check(state.entries.length===0&&writingShelf()?.docs.length===1,'failed merge does not return after restart')
  else await inspectPersonal()
 }else if(mode==='schema1'){
  if(phase==='first'){
   await inspectPersonal()
   check((await data()).schema==='confield16','upgraded')
   actions.history();actions.askDeleteDoc()
   await call('probeReject')
   check(await failExpected(actions.confirmDeleteDoc),'injected delete failure')
   check(project.docs.length===1&&(await data()).projects.find(p=>p.personal).docs.length===1,'failed deletion preserves draft')
   await actions.confirmDeleteDoc()
   check(!project&&!paper&&!writingShelf().docs.length,'empty collection returns home')
   await call('probeFiles',{names:['Times.csv']})
   await wait(()=>!importing&&$('#batchCount'))
   fill('batchDestination','personal','change')
   await actions.commitBatch()
   check(paper&&project.personal&&project.docs.length===1&&$('#error').hidden,'first import after deleting last draft')
   closeDlg()
   writeAt('After import',0);await flush()
  }
  check(project?.items.length===2&&plain(paper.ops)==='After import','both sources and new writing available')
 }else if(mode==='pdf'&&phase==='resumeCourse'){
  const ref=state.entries.find(e=>e.title==='PDF backup')
  check(ref?.files.length===1&&!!await call('preview',{project:ref.id,id:ref.files[0].id,page:2}),'restored PDF page opens from the pre-removal snapshot')
  check(state.entries.some(n=>n.body==='Saved idea'&&n.origin?.printed==='17'),'restored note and locator')
  check(pageBuffers().some(n=>n.text==='Unfinished idea'&&!n.detached),'restored unfinished text')
 }else if(mode==='pdf'){
  if(phase==='first'){
   makePersonal('PDF use')
   const e=prepare(newEntry('reference','PDF backup',{type:'book'}))
   await saveEntries([e]);await attachPDF(e);closeDlg()
   const file=e.files[0].id
   startReading(e.id,file,2);await wait(()=>reading.ready)
   fill('readerPrinted','17');fill('readerMemo','Saved idea');await actions.saveMemo()
   fill('readerMemo','Unfinished idea')
   actions.readCite();hideDock();await actions.version()
   actions.askRemoveAttach15(e.id,file)
   check(attachmentUse(e.id,file).blocked&&!$('[data-a^="confirmRemoveAttach15"]'),'live and version references block removal')
   await snap('protectedPDF')
   closeDlg();format13('undo')
   check(!refList().length&&attachmentUse(e.id,file).past.length>0,'history only still protects')
   actions.history();actions.askDeleteDoc();await actions.confirmDeleteDoc()
   actions.askRemoveAttach15(e.id,file)
   await snap('keepPDF')
   check(attachmentUse(e.id,file).keys.length===1&&attachmentUse(e.id,file).notes.length===1,'impact counters')
   await call('probeReject')
   check(await failExpected(()=>actions.confirmRemoveAttach15(e.id,file)),'PDF removal failure stops')
   check(e.files.length===1&&!pageBuffers()[0].detached&&!!await call('preview',{project:e.id,id:file,page:2}),'failed removal leaves file and draft')
   await actions.confirmRemoveAttach15(e.id,file);closeDlg()
   check(!e.files.length&&!e.files.some(x=>x.id===file),'PDF removed')
   check((await call('findEntries',{q:'TEST15'})).length===0,'page index removed')
  }
  const saved=state.entries.find(n=>n.body==='Saved idea')
  check(saved?.detachedPage?.printed==='17'&&!saved.origin,'saved text and printed locator preserved')
  startReading(saved.id)
  check($('#readContent').innerText.includes('Saved idea'),'saved idea still readable')
  hideDock()
  const pending=pageBuffers().find(x=>x.text==='Unfinished idea')
  check(pending?.detached,'unfinished text retained')
  await act('resumePage:'+encodeURIComponent(pending.key))
  check(modal.innerText.includes('Unfinished idea'),'draft recovery')
  if(phase==='reopen'){
   await snap('orphanNote')
   await actions.fileRecovered()
   check(state.entries.some(e=>e.body==='Unfinished idea')&&!pageBuffers().length,'explicit conversion to text note')
  }
  closeDlg()
 }else if(mode==='school'){
  if(phase==='first'){
   openTeaching();actions.demoCourse()
   const {c,t,l}=currentClass()
   fill('plan-topic','课堂练习 学号 2026010988')
   fill('plan-steps','Safe teaching steps')
   actions.publish16('plan')
   check(!$('[data-keep-pub]').checked&&!$('#publishTitle').value.includes('2026010988')&&!$('.previewText16').innerText.includes('2026010988'),'excluded ID absent in default title and body')
   const safe=$('#publishTitle').value
   fill('publishTitle','自填 学号 2026010988');await actions.saveResource16()
   check(!!$('#fieldIssue')&&modal.open,'manual unsafe title rejected')
   fill('publishTitle',safe);$('#fieldIssue')?.remove()
   await snap('safeTitle');await actions.saveResource16()
   check(!(await call('findEntries',{q:'2026010988'})).length,'identifier absent from index')
   const revised=structuredClone(state.entries.find(x=>x.demoCourse===c.id))
   revised.title='Edited example';await saveEntries([prepare(revised)])
   actions.askDeleteCourse()
   check(!$('#cleanDemoEntries').checked&&!$('.demoList162').innerText.includes('Edited example'),'opt-in list excludes edited example')
   await snap('cleanSample');$('#cleanDemoEntries').click()
   await actions.confirmDeleteCourse()
   check(!!getEntry(revised.id)&&state.entries.filter(e=>e.demoCourse).length===1,'only selected pristine example removed')
   actions.createCourse()
   fill('courseName','授课记录复核');fill('termName','2026 秋');fill('termStart','2026-09-08');fill('termPeriod','第 1–2 节');fill('termWeeks',16)
   actions.commitCourse('new')
   const old=currentClass().t
   for(let week=1;week<=16;week++){
    actions.addSession();fill('sessionWeek',week,'change');fill('sessionKind','regular','change')
    fill('meetingDay',dayISO(old.start,(week-1)*7+2));fill('meetingPeriod','第 3–4 节');fill('meetingTopic','专题研讨 '+week);actions.saveMeeting('add')
    if(modal.open)throw Error('Cannot add regular '+week)
   }
   actions.addSession();fill('meetingDay','2026-09-11');actions.saveMeeting('add')
   check(old.lessons.length===33&&!conflicts16(old),'16 x 2 weekly plus one extra')
   actions.copyTerm();fill('termName','2027 春');fill('termWeeks',14);fill('termStart','2027-03-02');fill('termPeriod','第 1–2 节')
   actions.commitCourse('reuse')
   const next=currentClass().t
   check(next.lessons.length===28&&totals(next).pending===14&&!conflicts16(next),'14 primary and 14 pending, no invented schedule')
   await snap('lessonPairs',1340)
   const end=next.lessons.at(-1)
   actions.session16(end.id);actions.editSession()
   check(+$('#sessionWeek').value===14,'pending session opens in week 14')
   fill('meetingDay','2027-06-03');fill('meetingPeriod','第 3–4 节');actions.saveMeeting('edit')
   check(end.week===14&&meetingDate(next,end)==='2027-06-03'&&totals(next).pending===13,'pending session retains its week after saving')
   actions.editSession();fill('meetingDay','');fill('meetingPeriod','');actions.saveMeeting('edit')
   check(totals(next).pending===14,'blanking a secondary date restores pending status')
   // Recreate already persisted 1.6.1 collisions, then repair one without changing the rest.
   for(const x of next.lessons)delete x.needsDate
   check(conflicts16(next),'conflicting imported registrations')
   const seconds=next.lessons.filter((_,i)=>i%2===1)
   for(const [index,row] of seconds.entries()){
    actions.session16(row.id);actions.editSession()
    check(+$('#sessionWeek').value===index+1,'correct week in editable session '+(index+1))
    fill('meetingDay',dayISO(next.start,index*7+2));fill('meetingPeriod','第 3–4 节')
    actions.saveMeeting('edit')
    if(modal.open)throw Error('Cannot resolve '+index)
   }
   check(!conflicts16(next)&&!totals(next).pending&&new Set(next.lessons.map(x=>meetingDate(next,x))).size===28,'all 14 repairs succeed')
   actions.editSession()
   fill('meetingDay',dayISO(next.start,13*7));fill('meetingPeriod','第 1–2 节')
   actions.saveMeeting('edit')
   check(modal.open&&!!$('#fieldIssue'),'new collision rejected');closeDlg()
   await snap('pairFix')
   await writeCourse('calendar')
  }
  check(state.entries.some(e=>e.title==='Edited example')&&state.courses.length===1,'edited example survives restart')
  const term=state.courses[0].terms[0]
  check(term.lessons.length===28&&!conflicts16(term)&&totals(term).hours===56,'all registrations persisted')
  check(term.lessons.every((row,i)=>row.week===1+Math.floor(i/2)&&meetingDate(term,row)===dayISO(term.start,(row.week-1)*7+(i%2)*2)),'two sessions in each of 14 weeks, dates and week numbers aligned')
 }else if(mode==='bulk'){
  if(phase==='first'){
   makePersonal('Bulk test')
   await flush()
   const start=performance.now()
   await merge('Beta-15')
   report.durationMs=Math.round(performance.now()-start)
  }
  check(state.entries.length===200&&state.entries.reduce((n,e)=>n+e.files.length,0)===5,'200 records, five indexed files')
  const hits=await call('findEntries',{q:'PageKey30'})
  check(hits.length===5&&hits.every(h=>+h[2]===30),'find page 30 in all five books')
  const book=state.entries.find(e=>e.id===hits[0][0])
  startReading(book.id,hits[0][1],30)
  await wait(()=>reading?.ready)
  check(reading.total===30,'last page renders')
  if(phase==='first'){
   fill('readerPrinted','28');fill('readerMemo','虚构样本，第三十页。')
   actions.writeMemo();hideDock()
   paper.style='note';changed()
  }else hideDock()
  check(refList().length===1&&refList()[0].ref.printed==='28','printed page and physical page remain distinct')
  await call('export',{ext:'docx',title:'Batch-'+phase,body:await makeBody('docx')})
 }else if(mode==='preview16'||mode==='v14'){
  if(phase==='first')await merge(mode==='v14'?'Independent-14':'Preview-16')
  if(mode==='v14')check(state.projects.some(x=>x.name==='Legacy 1.4 Fieldwork'),'V1.4 JSON import')
  else check(state.courses[0]?.terms.length===2&&state.entries.some(x=>x.files.length)&&state.projects.length>=2,'V1.6 course, references and project import')
 }
 await flush();await emit();return 'ok'
}catch(e){report.error=e.message;await emit();throw e}
