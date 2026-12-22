await startup
const check=(b,t)=>{if(!b)throw Error(t)}
const snap=async(name,width=1340)=>{
 await call('snapshot',{name,width})
 const overflow=$$('#workspace,#main,#side,article,.format13,dialog,header,footer').filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2)
 check(!overflow.length,'overflow '+name+overflow.map(x=>x.tagName))
}
if(phase==='resumeCourse'){
 check(teachingOn&&currentClass().t.name==='2027 春'&&currentClass().l.week===3,'restore active class and selected session')
 check($('#plan-topic').value==='观察单位与记录方法'&&$$('.session16').length===14,'restore UI from the saved model')
 await flush()
 return 'ok'
}
if(phase==='reopen'){
 check(isChinese()&&$('#language').value==='zh-Hans','language did not persist')
 check(await call('menuTest')==='文件','native menu after restart')
 await switchLanguage('en')
 check(await call('menuTest')==='File','native menu in English')
 check(project.name==='Independent test'&&paper.title==='Fieldwork draft','active missing')
 check(project.items.length===9&&refList().length===6&&refList().every(r=>r.valid),'refs after quit')
 const linked=state.entries.find(e=>e.title==='Linked project PDF test')
 check(linked?.files[0]?.digest===project.items.find(i=>i.kind==='pdf').digest,'project link after quit')
 check(project.items.some(i=>i.memo==='Analysis only'&&i.marks.length),'lost memo')
 check(project.pendingNote?.text==='Unfinished field note','note not saved')
 library()
 $('#eventFilter').value='Observation 02';$('#eventFilter').dispatchEvent(new Event('change'))
 check($$('.material').length===3,'link materials by event')
 closeDlg()
 check(plain(paper.ops).includes('Waiting for autosave')&&!dirty,'autosave lost')
 await actions.ref(0);check(sourceSession.at===3&&sourceSession.loaded,'revisit PDF');closeDlg()
 check(paper.versions.length>=2,'history lost')
 await actions.restore(0);check(project.docs.length===3,'restore as copy')
 await testCatalog(phase,check,snap)
 await testDrop(phase,check,snap)
 await testSafety(phase,check,snap)
 await testReading(phase,check,snap)
 await testIntegrity(phase,check,snap)
 await testPersonal(phase,check,snap)
 await testTeaching(phase,check,snap)
 await flush()
 return 'ok'
}
if(state.projects.length)throw Error('Use a new test directory')
await snap('start')
await testDrop(phase,check,snap)
await switchLanguage('zh-Hans')
check(isChinese()&&await call('menuTest')==='文件','Chinese preference')
actions.demo();await flush()
check(paper.title==='午间的空座位','Chinese sample title')
await snap('chinese')
const initial=paper.id
actions.doc(project.docs[1].id)
check(refList().length===4&&collectReferences().lines.length===1,'mixed example citations')
await flush();await snap('mixed')
await actions.output('docx')
bibliography();await snap('examplebib');closeDlg()
actions.doc(initial)
const cnOps=JSON.stringify(paper.ops)
place(12,4);await switchLanguage('en')
check(caret.index===12&&caret.length===4&&JSON.stringify(paper.ops)===cnOps,'switch without translation')
await snap('bilingual')
actions.projects()
actions.demo();await flush()
await snap('write')
for(const t of skills){
 task(t.id)
 check(modal.open&&!/[\p{Script=Han}]/u.test(modal.innerText),'English tool '+t.id)
 check(!/\{(?:sources|question)\}/.test(modal.innerText),'unresolved field '+t.id)
 closeDlg()
}
place(22,72);task('counter');actions.allParts();$$('#parts input')[1].click()
await snap('tools')
const before=plain(paper.ops);actions.put('here');check(plain(paper.ops)!==before,'insert')
await switchLanguage('zh-Hans')
format13('undo');check(plain(paper.ops)===before,'undo across languages')
for(const t of skills){
 task(t.id)
 check($('#heading').textContent===chineseSkills[t.id].title||t.id==='check','Chinese tool '+t.id)
 check(!/\{(?:sources|question)\}/.test(modal.innerText),'unresolved Chinese field '+t.id)
 closeDlg()
}
await switchLanguage('en')
place(0,editor.getLength()-1);format13('clear')
check(refList().length===2&&$$('.inline-ref').length===2,'lost refs')
format13('undo');place(14);await flush()
await snap('small',960)
await testCatalog(phase,check,snap)
await testSafety(phase,check,snap)
await testReading(phase,check,snap)
await testIntegrity(phase,check,snap)
await testPersonal(phase,check,snap)
await testTeaching(phase,check,snap)
actions.projects();createProject('Independent test')
await actions.import()
check(project.items.length===8,'import '+project.items.length)
await snap('library')
closeDlg()
const find=k=>project.items.find(x=>x.kind===k)
await openSource(find('word').id)
check(sourceSession.lines[1].includes('fictional interview'),'docx')
actions.draftFrom()
check(plain(paper.ops).includes('fictional interview'),'draft import')
actions.doc(project.docs[1].id)
$('#title').value='Fieldwork draft';$('#title').dispatchEvent(new Event('input'))
actions.note();$('#noteName').value='Extra note';$('#bodyNote').value='Line one\nLine two'
await actions.commitNote();closeDlg()
for(const [kind,text] of [['pdf','PDF page.'],['note','Field note.'],['table','Cell reference.'],['audio','Audio excerpt.'],['video','Video excerpt.'],['image','Photograph.']]){
 writeAt(text,caret.index)
 const item=kind==='table'?project.items.find(x=>x.name.endsWith('.xlsx')):find(kind)
 await openSource(item.id)
 check(sourceSession.loaded,'preview '+kind+' '+$('#warning').textContent)
 if(kind==='pdf'){
  $('#loc').value=3;await actions.move(0);check(sourceSession.total===3&&sourceSession.at===3,'PDF')
 }
 if(kind==='note')actions.line(2)
 if(kind==='table'){
  $('#sheet').value='1';$('#sheet').dispatchEvent(new Event('change'))
  actions.cell(3,1)
  check($('#view button[aria-pressed=true]').textContent==='5','cell')
  $('#memo').value='Analysis only';$('#memo').dispatchEvent(new Event('input'))
  $('#groupName').value='Observation 02';$('#groupName').dispatchEvent(new Event('input'))
  $('#remark').value='Missing values are not zero.';actions.markNow()
  await flush();await snap('source')
 }
 if(kind==='audio'||kind==='video'){
  $('#groupName').value='Observation 02';$('#groupName').dispatchEvent(new Event('input'))
  $('#time').value='00:00:02';$('#end').value='00:00:04';await actions.play()
  let ok=false
  for(let n=0;n<30;n++){
   await new Promise(r=>setTimeout(r,130))
   const v=await call('mediaTest')
   if(v.ready&&Math.abs(v.time-2)<.15){ok=true;break}
  }
  check(ok,'media seek '+kind)
 }
 actions.cite();writeAt('\n',caret.index)
}
check(refList().length===6,'citation count')
place(0,editor.getLength()-1);format13('clear')
check(refList().length===6,'format removed citation')
const file=used()[0],id=file.id
const original=refList()[0].ref
original.id=file.id='00000000-0000-0000-0000-000000000000.pdf'
let blocked=false
try{await makeBody('docx')}catch(e){blocked=e.message.includes('Missing or changed')}
original.id=file.id=id
check(blocked,'export without asset')
await openSource(project.items.find(i=>i.name.endsWith('.csv')).id)
check(sourceSession.sheets[0].rows[2][1]===''&&sourceSession.sheets[0].rows[1][1]==='0','csv')
closeDlg()
await actions.version()
await flush()
check(refList().map(r=>r.ref.loc).join('|')==='PDF page 3|Line 2|Sheet 2 · B3|00:00:02 to 00:00:04|00:00:02 to 00:00:04|Image','English locations')
await actions.output('docx');await actions.output('md')
const linked=prepare(newEntry('reference','Linked project PDF test',{type:'document'}))
await saveEntries([linked])
const pdf=find('pdf')
await openSource(pdf.id)
check(sourceSession.loaded&&$('[data-a=promotePDF]'),'project PDF action')
await actions.promotePDF()
for(let i=0;i<50&&(importing||!$('#batchCount'));i++)await new Promise(r=>setTimeout(r,60))
const route=$('.dropRoute')
check(route?.value==='reference'&&!route.querySelector('option[value=project]'),'project PDF route')
route.value='attach';route.dispatchEvent(new Event('change',{bubbles:true}))
$('.dropTarget select').value=linked.id
await snap('linkPDF')
await actions.commitBatch()
const copy=getEntry(linked.id).files[0]
check(copy?.digest===pdf.digest&&copy.id!==pdf.id&&copy.name===pdf.name,'independent attached PDF')
check(project.items.length===9&&refList().length===6&&refList()[0].ref.id===pdf.id,'project references preserved')
closeDlg()
await actions.ref(0)
check(sourceSession.at===3&&sourceSession.loaded,'original PDF page after linking')
check($('[data-a="related15:'+linked.id+'"]'),'show matching library record in source')
closeDlg()
const same=JSON.stringify(paper.ops)
await switchLanguage('zh-Hans')
check(JSON.stringify(paper.ops)===same&&refList()[0].label.includes('第 3 页'),'Chinese locator')
check(new TextDecoder().decode(by64(await makeBody('md'))).includes('第 2 行'),'Chinese Markdown')
actions.note();$('#bodyNote').value='Unfinished field note';$('#bodyNote').dispatchEvent(new Event('input'));closeDlg()
place(editor.getLength()-1);writeAt('Waiting for autosave',caret.index)
for(let n=0;n<12&&dirty;n++)await new Promise(r=>setTimeout(r,250))
check(!dirty&&!saveFailed,'auto')
return 'ok'
