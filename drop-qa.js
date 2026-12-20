async function testDrop(phase,check,snap){
 const get=()=>state.projects.find(i=>i.name==='Drop QA')
 if(phase==='reopen'){
  check(get()?.items.length===7&&get().items.every(i=>i.group==='A01'),'drop project persisted')
  check(state.entries.some(e=>e.title==='Synthetic Drop Example'&&e.files.length===1),'drop attachment persisted')
  check(state.entries.some(e=>e.title==='课程阅读'&&e.files[0]?.index?.text===1),'PDF import persisted')
  return
 }
 const wait=async f=>{
  for(let i=0;i<60;i++){if(await f())return;await new Promise(r=>setTimeout(r,70))}
  throw Error('Drop event timeout '+modal.innerText.slice(0,140))
 }
 const drop=async names=>{
  check(await call('probeFiles',{names}),'native view not receiving files')
  await wait(()=>!importing&&$('#batchCount'))
 }
 const cancel=async()=>{
  closeDlg();await wait(async()=>!await call('probeCount'));check(!pendingFiles,'cancel state')
 }
 await switchLanguage('zh-Hans')
 await drop(['Samples','unsupported.xyz','empty.txt','broken.json'])
 check($('[data-a=commitBatch]').disabled&&$$('.dropRow.bad').length===4,'reject directory, empty, invalid and unsupported')
 await cancel()
 await drop(['Reference.pdf','Video.mp4','Audio.wav','Counts.xlsx','Interview.docx','Notes.md','Times.csv','Photo.png','practice.json','test.ris','unsupported.xyz'])
 check($$('.dropRow.bad').length===1&&selectedRecords(pendingFiles).length===2,'mixed preview')
 await cancel();check(!state.entries.length&&!state.projects.length,'mutated on cancel')
 await drop(['Reference.pdf','Audio.wav','Video.mp4','Counts.xlsx','practice.json','Interview.docx','Notes.md','Times.csv','Photo.png','test.ris'])
 const route=$('.dropRoute')
 route.value='attach';route.dispatchEvent(new Event('change',{bubbles:true}))
 $('.dropTarget select').value=pendingFiles.records.find(r=>r.entry.title==='Synthetic Drop Example').entry.id
 $('#batchNew').value='Drop QA'
 $('#batchGroup').value='A01'
 await snap('review',1150);await snap('dropSmall',740)
 await actions.commitBatch()
 check(get()?.items.length===7&&get().items.every(i=>i.group==='A01'),'mixed sources: '+modal.innerText.slice(0,180))
 const entry=state.entries.find(e=>e.title==='Synthetic Drop Example')
 check(entry?.files[0]?.index?.text===3,'attached PDF and indexed')
 await snap('result',1200);closeDlg()
 const prior=JSON.stringify(paper.ops)
 await call('probeHover',{visible:true});await wait(()=>$('#dragCue'));await snap('drop',1200)
 await call('probeHover',{visible:false});await wait(()=>!$('#dragCue'))
 await drop(['Audio.wav','practice.json'])
 check(!$('.dropBib input').checked,'duplicate bibliography')
 await actions.commitBatch();check(get().items.length===7&&modal.textContent.includes('跳过'),'skip duplicate files')
 closeDlg()
 await drop(['Reference.pdf'])
 check($('.dropRoute').value==='project','editor route');await cancel()
 await catalog('all')
 await drop(['Reference.pdf'])
 check($('.dropRoute').value==='reference','library route')
 await cancel()
 await wait(()=>$('#hits'))
 await drop(['课程 阅读.pdf'])
 $('.dropTitle input').value='课程阅读'
 await actions.commitBatch()
 check(state.entries.some(e=>e.title==='课程阅读'&&e.files[0]?.index?.text===1),'new standalone PDF')
 closeDlg()
 await drop(['Reference.pdf','test.bib'])
 check(selectedRecords(pendingFiles).length===1,'BibTeX')
 await call('probeReject')
 await actions.commitBatch()
 check($('#error').textContent.includes('Test-only save failure')&&project.items.length===7&&!state.entries.some(e=>e.title==='A Fictional Archive'),'rollback')
 check(!await call('probeCount'),'batch released on error')
 $('#error').hidden=true
 library(true)
 await drop(['Interview.docx'])
 await cancel()
 await wait(()=>modal.classList.contains('citing')&&modal.open)
 closeDlg()
 await actions.entry('note');$('#entryTitle').value='Unsaved'
 check(await call('probeFiles',{names:['Video.mp4']}),'fixture delivery')
 await wait(async()=>!await call('probeCount'))
 check($('#entryTitle').value==='Unsaved'&&JSON.stringify(paper.ops)===prior,'protected modal and draft')
 closeDlg()
 actions.projects();await switchLanguage('en')
 await drop(['Reference.pdf','Notes.md','test.bib'])
 await snap('reviewEN',1060)
 await cancel()
}
