await startup
const first=phase==='first',second=phase==='reopen',report={mode,phase,checks:[]}
const check=(ok,why)=>{if(!ok)throw Error(why);report.checks.push(why)}
const delay=ms=>new Promise(r=>setTimeout(r,ms))
const snap=async(name)=>{if($('#toast'))$('#toast').textContent='';await call('snapshot',{name,width:1230,height:798})}
const fill=(id,v,event='input')=>{const f=$('#'+id);if(!f)throw Error('missing '+id);f.value=v;f.dispatchEvent(new Event(event,{bubbles:true}))}
const emit=()=>call('export',{ext:'json',title:'daily-'+phase,body:base64(JSON.stringify(report,null,2))})
const reject=async f=>{try{await f();return false}catch{return true}}
const addPDF=async name=>{
 const e=prepare(newEntry('reference',name,{type:'book'}))
 await saveEntries([e]);await attachPDF(e);closeDlg();return e
}
const readPDF=async e=>{
 startReading(e.id,e.files[0].id,2)
 for(let i=0;i<70&&!reading.ready;i++)await delay(55)
 check(reading.ready,'PDF opens')
 fill('readerPrinted','28')
}
const create=(name,term='秋季',weeks=4)=>{
 openTeaching();actions.createCourse()
 fill('courseName',name);fill('termName',term);fill('termStart','2026-09-08');fill('termWeeks',weeks);fill('termPeriod','第 1–2 节')
 actions.commitCourse('new');check(!modal.open,'created course')
 return currentClass()
}
const recover=async reason=>{
 await actions.trash()
 const buttons=$$('[data-a^="reviewItem:"]')
 const item=buttons.find(b=>b.innerText.startsWith(recoveryKinds()[reason]))
 check(item,'found deletion '+reason)
 await act(item.dataset.a)
 check(!!$('[data-a=recoverOne]'),'can review '+reason)
 await actions.recoverOne()
}
try{
 if(!locked)await switchLanguage('zh-Hans')
 if(['missingHeader','badHeader'].includes(mode)){
  if(first||second){
   makePersonal(first?'first':'second');writeAt('saved',0)
   await addPDF(first?'A':'B');check(await leave(),'saved sample')
  }else{
   check(locked&&!!$('[data-a=previewPrevious]'),'stopped in rescue view')
   check(await reject(()=>call('save',{raw:JSON.stringify({projects:[],entries:[],courses:[],schema:'confield16'})})),'no writes on broken root')
   await snap('archiveReview')
   await actions.previewPrevious()
   check(!!$('[data-a=activateCopy]'),'prior offered only as a separate workspace')
   await actions.activateCopy()
   check(locked,'old folder remains locked')
  }
 }else if(['portable','changedBackup'].includes(mode)){
  if(first){
   makePersonal('可带走的文稿');writeAt('完整的论文',0)
   const e=await addPDF('阅读样本')
   await readPDF(e);fill('readerMemo','观点笔记');await actions.saveMemo();fill('readerMemo','未提交页笔记')
   actions.readCite();hideDock();await actions.version()
   create('田野方法');fill('plan-steps','教学步骤')
   actions.vault();await snap('vault')
   await actions.backupCopy();check(modal.innerText.includes('备份已核验'),'backup verified')
   closeDlg();makePersonal('备份后新写');writeAt('只在原库',0);check(await leave(),'newer work saved')
  }else if(second){
   actions.vault()
   if(mode==='changedBackup'){
    check(await reject(actions.previewBackup),'changed file rejected')
    check(writingShelf().docs.length===2,'changed backup does not replace target')
   }else{
    await actions.previewBackup();check(!!$('[data-a=activateCopy]'),'preview separate copy')
    await snap('restorePreview');await actions.activateCopy();check(locked,'switch guarded')
   }
  }else{
   check(writingShelf().docs.length===1&&writingShelf().docs[0].title==='可带走的文稿','opened separate backup')
   check(currentClass().l.steps==='教学步骤'&&pageBuffers().some(b=>b.text==='未提交页笔记'),'course and unfinished note')
   check(state.entries.some(x=>x.body==='观点笔记')&&(await call('findEntries',{q:'TEST15'})).length===3,'notes and index retained')
   actions.personalDoc(writingShelf().docs[0].id)
   check(refList()[0].ref.printed==='28'&&await makeBody('docx'),'restored draft exports')
   const spaces=await call('workspaces');check(spaces.names.length===2,'both spaces visible')
  }
 }else if(mode==='trash'||mode==='redo'){
  if(first){
   makePersonal('引文原稿');writeAt('原稿文字',0);await actions.version()
   const a=await addPDF('第一本书');await addPDF('第二本书')
   await readPDF(a);actions.readCite();hideDock();await flush()
   const key=a.files[0].id
   check(attachmentUse(a.id,key).blocked,'cited PDF protected')
   if(mode==='redo')format13('undo')
   else{actions.history();actions.askDeleteDoc();await actions.confirmDeleteDoc()}
   actions.askRemoveAttach15(a.id,key);await actions.confirmRemoveAttach15(a.id,key);closeDlg()
   if(mode==='redo'){
    format13('redo');check(!refList().length&&await makeBody('docx'),'redo does not revive broken attachment')
   }else{
    makePersonal('之后再写');writeAt('保留这份新稿',0);await flush()
    await actions.trash();await snap('trash')
    await recover('draft');check(writingShelf().docs.length===2,'both drafts live')
    await snap('restored')
   }
   check(await leave(),'saved final')
  }else if(mode==='trash'){
   check(writingShelf().docs.length===2&&writingShelf().docs.some(d=>plain(d.ops).includes('保留这份新稿')),'later work survives')
   check(state.entries.filter(e=>e.files.length).length===2,'both PDFs restored or retained')
   check(refList()[0].ref.physical===2&&await makeBody('docx'),'restored citation and export')
   check((await call('findEntries',{q:'TEST15'})).length===6,'recovered index')
   await actions.trash();check(!$('[data-a^="reviewItem:"]'),'dependent attachment marked restored')
  }else check(!refList().length&&await makeBody('docx'),'reopen after redo')
 }else if(mode==='forms'){
  if(first){
   create('课程');fill('plan-steps','已保存的教案')
   for(const [a,id] of [['createCourse','courseName'],['courseInfo','courseSummary'],['editTerm','termRoom'],['editSession','meetingTopic'],['weights16','parts16']]){
    actions[a]()
    fill(id==='parts16'?$('#parts16 input').id:id,'草稿'+a)
    if(id==='parts16')fill($('#parts16 input[type=number]').id,'100')
    check(await leave(),'quit guard '+a)
    check($('#formSaved').innerText.includes('已暂存'),'pending status '+a)
    if(a==='editSession')await snap('dialogSave')
    closeDlg()
   }
   check(Object.keys(state.teachingDrafts).length===5,'five saved forms')
  }else{
   const rows=Object.values(state.teachingDrafts)
   check(rows.length===5,'restored after restart')
   for(const row of rows){
    actions.resumeForm(row.id)
    check($$('#modal input,#modal textarea').some(x=>x.value.startsWith('草稿')),'restored '+row.mode)
    await menuAction('version')
    check(!modal.open&&!state.teachingDrafts[row.id],'command save '+row.mode)
   }
   check(await leave(),'five applied')
   actions.createCourse();fill('courseName','临时测试课');await flush();actions.discardForm();await actions.confirmDiscardForm()
   check(!modal.open&&!Object.keys(state.teachingDrafts).length,'discard only after confirmation')
   const c=state.courses.find(c=>c.name==='课程')
   check(c.summary==='草稿courseInfo'&&c.terms[0].weights[0].label==='草稿weights16'&&c.terms[0].lessons[0].topic==='草稿editSession','independent form values')
  }
 }else if(mode==='saveFail'){
  if(first){create('写入异常');fill('plan-steps','原始');await leave()}
  else{
   fill('plan-steps','cannot save');await delay(920)
   check(saveFailed&&!await leave(),'save failure blocks quit')
   await snap('emergency')
   await actions.emergencyCopy()
   await actions.exportCourse();await actions.writeCourse('plan')
   check(!modal.open&&saveFailed&&dirty,'independent export leaves save warning')
   fill('plan-steps','retry');check(await actions.retry(),'retry works')
  }
 }else if(mode==='template'){
  if(first){
   const {t}=create('模板课')
   fill('plan-topic','仅标题模板');actions.publish16('plan');await actions.saveResource16()
   const e=state.entries.find(x=>x.teachingPattern)
   actions.session16(t.lessons[1].id);fill('plan-topic','原主题');fill('plan-steps','已备内容');fill('plan-task','正式任务')
   actions.fromKB(e.id);fill('pickerLesson',t.lessons[1].id,'change');actions.addLinks16()
   actions.apply16(t.links.findIndex(a=>a.lesson===t.lessons[1].id))
   check(!$('[data-replace="topic"]').checked,'replacement is opt in')
   $('[data-replace="topic"]').click();await actions.confirmApply16()
   check(t.lessons[1].steps==='已备内容'&&t.lessons[1].task==='正式任务','blank fields preserved')
   await recover('template')
   check(state.entries.some(x=>x.body.includes('原主题')),'old content as a separate copy')
   await leave()
  }else check(state.courses[0].terms[0].lessons[1].topic==='仅标题模板','applied new topic retained')
 }else if(mode==='courseTrash'){
  if(first){
   create('课程还原')
   actions.addSession();fill('meetingTopic','独立补课');fill('meetingDay','2026-09-10');actions.saveMeeting('add')
   actions.removeSession();await actions.confirmRemoval();await recover('session')
   check(currentClass().t.lessons.length===5,'session recovered')
   actions.copyTerm();fill('termName','春季');actions.commitCourse('reuse')
   actions.askDeleteTerm();await actions.confirmDeleteTerm();await recover('term')
   check(currentClass().c.terms.length===2,'term recovered')
   actions.askDeleteCourse();await actions.confirmDeleteCourse()
   create('后续课程');await recover('course');await leave()
  }else check(state.courses.length===2&&state.courses.some(x=>x.terms.length===2),'course and later edits')
 }else if(mode==='mergeReview'){
  if(first){
   const source=JSON.parse((await call('importLegacy',{name:'Workspace'})).raw).entries[0]
   await saveEntries([prepare(newEntry('reference',source.title,source.csl))])
   actions.profile15();fill('profile-name','');fill('profile-institution','保留原单位');await actions.saveProfile15()
   await actions.openLegacyImport();await actions.runLegacyImport('Workspace')
   check(!$('[data-field164]').checked&&!$('[data-duplicate164]').checked,'no silent profile or duplicate')
   check(!!$('#acceptSkip164')&&await reject(actions.commitLegacy),'skip requires explicit review')
   await snap('transferReview')
   $('[data-duplicate164]').click()
   check(!$('#acceptSkip164'),'explicit separate copy includes its project')
   await actions.commitLegacy()
   check(state.profile['teacher.name'].value===''&&state.profile['teacher.institution'].value==='保留原单位','blank profile remains blank')
   check(state.entries.length===2,'kept separate only after choice')
   closeDlg();actions.edit15(source.id);fill('entryTitle','当前书名已修订');await actions.save15();closeDlg()
  }else{
   await actions.openLegacyImport();await actions.runLegacyImport('Workspace')
   check(modal.innerText.includes('当前书名已修订')&&$('#acceptSkip164'),'clear conflicts after local edits')
   $('[data-field164]').click();$('#acceptSkip164').click()
   await snap('mergeReview')
   await actions.commitLegacy()
   check(state.entries.some(x=>x.title==='Independent note')&&state.entries.some(x=>x.title==='当前书名已修订'),'only independent note migrated')
   check(state.profile['teacher.name'].value==='Test Educator','profile opt in')
  }
 }else if(mode==='semester'){
  if(first){
   const {c,t}=create('旧课名','秋季')
   actions.courseInfo();fill('courseCredits','2');fill('courseSummary','原简介');actions.commitCourse('info')
   actions.addSession();fill('meetingDay',t.start);fill('meetingPeriod','第1-2节');actions.saveMeeting('add')
   check(!!$('#fieldIssue')&&t.lessons.length===4,'same slot normalized')
   for(let i=1;i<=4;i++){
    if(i>1)actions.addSession()
    fill('sessionWeek',i,'change');fill('sessionKind','regular','change')
    fill('meetingHours','1');fill('meetingDay',dayISO(t.start,(i-1)*7+2));fill('meetingPeriod','第 5 节');fill('meetingTopic','研讨 '+i)
    actions.saveMeeting('add');check(!modal.open,'one-hour class '+i)
   }
   const book=prepare(newEntry('reference','教学用书',{type:'book'})),e=prepare({...newEntry('teaching','自编阅读'),body:'课堂阅读'})
   await saveEntries([book,e])
   for(const a of [book,e]){actions.fromKB(a.id);actions.addLinks16()}
   actions.closeTerm()
   const xml=async()=>{const z=await JSZip.loadAsync(await classDocument(c,t,t.lessons[0],'outline'),{base64:true});return z.file('word/document.xml').async('string')}
   const before=await xml()
   actions.copyTerm();fill('termName','春季');fill('termStart','2027-03-02');fill('termPeriod','第 1–2 节')
   check($('#changes164').innerText.includes('12 → 12'),'default total preserved')
   $('#keepHours').click();check($('#changes164').innerText.includes('12 → 16'),'explicit uniform option')
   $('#keepHours').click();await snap('copyDiff')
   actions.commitCourse('reuse')
   const dest=currentClass().t
   check(totals(dest).hours===12&&dest.lessons.every((l,i)=>l.hours===(i%2?1:2))&&totals(dest).pending===4,'8 classes 12 hours 4 pending')
   check(dest.links.length===2&&dest.links.some(a=>a.entry===e.id),'non-CSL readings also carried')
   actions.courseInfo();fill('courseName','新课名');fill('courseCredits','3');fill('courseSummary','新简介');actions.commitCourse('info')
   check(before===await xml()&&c.credits==='3','closed outline document stays byte-identical')
   const b=create('共同授课','春季')
   actions.editTerm();fill('termStart','2027-03-02');actions.commitCourse('term')
   check(scheduleOverlaps(b.t).length===4&&!!$('.warn164'),'cross-course warning')
   $('.warn164').open=true;await snap('overlap')
   actions.exportCourse();check(modal.innerText.includes('请核对时间重合'),'export warns but permits joint classes')
   closeDlg();openTeaching(c,dest);await actions.writeCourse('calendar');await leave()
  }else{
   const {c,t}=currentClass()
   check(totals(t).hours===12&&t.links.length===2,'restored mixed sessions')
   const old=c.terms.find(x=>x.closed)
   check(courseAt(c,old).name==='旧课名'&&courseAt(c,old).credits==='2'&&courseAt(c,old).summary==='原简介','frozen details restored')
  }
 }else if(mode==='rollForward'){
  if(first){
   makePersonal('接收库已有稿件');writeAt('原文',0)
   await actions.openLegacyImport();await actions.runLegacyImport('Workspace')
   await actions.commitLegacy()
   check(state.projects.length>1&&state.courses.length===1,'schema 3 legacy copy')
   closeDlg();await leave()
  }else check(writingShelf().docs.some(d=>d.title==='接收库已有稿件')&&state.courses[0].terms.length===2,'new and legacy projects coexist')
 }else if(mode==='mixed'){
  if(first){
   actions.vault();await actions.backupCopy()
   check(modal.innerText.includes('备份已核验'),'mixed library portable backup')
  }else if(second){
   actions.vault();await actions.previewBackup();await actions.activateCopy()
   check(locked,'confirmed new workspace')
  }else{
   const p=state.projects.find(p=>p.name==='Independent test')
   enter(p,p.docs.find(d=>d.title==='Fieldwork draft'))
   check(p.items.length===9&&refList().length===6&&await makeBody('docx'),'restored fieldwork citations export')
   check(state.courses.length===1&&state.courses[0].terms.length===2,'mixed archive restores all courses')
  }
 }else if(mode==='blockedRestore'){
  if(first){
   const e=await addPDF('测试损坏的备份'),f=e.files[0]
   actions.askRemoveAttach15(e.id,f.id);await actions.confirmRemoveAttach15(e.id,f.id);closeDlg()
   makePersonal('保留稿件');writeAt('新文字',0);await leave()
  }else{
   const before=await call('load')
   check(await reject(()=>recover('remove')),'damaged recovery source rejected')
   check(before===await call('load')&&plain(paper.ops)==='新文字','unchanged current workspace')
  }
 }else if(mode==='ordinary'){
  if(first){makePersonal('普通写作');for(let i=1;i<=14;i++){writeAt('修改'+i,0);await actions.version()};check(paper.versions.length===12,'retention');await leave()}
  else if(second){
   writeAt('自动保存',0);await delay(950)
   check(!dirty&&JSON.parse(await call('load')).projects[0].docs[0].ops[0].insert.includes('自动保存'),'idle save')
   writeAt('退出前',0);check(await leave(),'immediate normal quit')
  }else check(plain(paper.ops).startsWith('退出前自动保存'),'normal restart')
 }
 await emit();return 'ok'
}catch(e){report.error=e.message;report.trace=e.stack?.slice(0,220);await emit();throw e}
