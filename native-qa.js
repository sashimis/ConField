await startup
const check=(b,t)=>{if(!b)throw Error(t)}
const snap=async(name,width=1340)=>{
 await call('snapshot',{name,width})
 const overflow=$$('#workspace,#main,#side,article,.format13,dialog,header,footer').filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2)
 check(!overflow.length,'overflow '+name+overflow.map(x=>x.tagName))
}
if(phase==='reopen'){
 check(project.name==='独立性复核'&&paper.title==='田野试写','active missing')
 check(project.items.length===9&&refList().length===6&&refList().every(r=>r.valid),'refs after quit')
 check(project.items.some(i=>i.memo==='仅供分析'&&i.marks.length),'lost memo')
 check(project.pendingNote?.text==='未收录的现场笔记','note not saved')
 library()
 $('#eventFilter').value='观察日 02';$('#eventFilter').dispatchEvent(new Event('change'))
 check($$('.material').length===3,'link materials by event')
 closeDlg()
 check(plain(paper.ops).includes('等待自动保存')&&!dirty,'autosave lost')
 await actions.ref(0);check(sourceSession.at===3&&sourceSession.loaded,'revisit PDF');closeDlg()
 check(paper.versions.length>=2,'history lost')
 await actions.restore(0);check(project.docs.length===3,'restore as copy')
 await flush()
 return 'ok'
}
if(state.projects.length)throw Error('Use a new test directory')
await snap('start')
actions.demo();await flush()
await snap('write')
place(7,23);task('counter');actions.allParts();$$('#parts input')[1].click()
await snap('tools')
const before=plain(paper.ops);actions.put('here');check(plain(paper.ops)!==before,'insert')
format13('undo');check(plain(paper.ops)===before,'undo')
place(0,editor.getLength()-1);format13('clear')
check(refList().length===2&&$$('.inline-ref').length===2,'lost refs')
format13('undo');place(14);await flush()
await snap('small',960)
actions.projects();createProject('独立性复核')
await actions.import()
check(project.items.length===8,'import '+project.items.length)
await snap('library')
closeDlg()
const find=k=>project.items.find(x=>x.kind===k)
await openSource(find('word').id)
check(sourceSession.lines[1].includes('虚构访谈'),'docx')
actions.draftFrom()
check(plain(paper.ops).includes('虚构访谈'),'draft import')
actions.doc(project.docs[1].id)
$('#title').value='田野试写';$('#title').dispatchEvent(new Event('input'))
actions.note();$('#noteName').value='补充记录';$('#bodyNote').value='行一\n行二'
await actions.commitNote();closeDlg()
for(const [kind,text] of [['pdf','文献原页。'],['note','田野笔记。'],['table','统计位置。'],['audio','录音时间。'],['video','视频时间。'],['image','照片。']]){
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
  $('#memo').value='仅供分析';$('#memo').dispatchEvent(new Event('input'))
  $('#groupName').value='观察日 02';$('#groupName').dispatchEvent(new Event('input'))
  $('#remark').value='空值与零分开记录';actions.markNow()
  await flush();await snap('source')
 }
 if(kind==='audio'||kind==='video'){
  $('#groupName').value='观察日 02';$('#groupName').dispatchEvent(new Event('input'))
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
try{await makeBody('docx')}catch(e){blocked=e.message.includes('副本缺失')}
original.id=file.id=id
check(blocked,'export without asset')
await openSource(project.items.find(i=>i.name.endsWith('.csv')).id)
check(sourceSession.sheets[0].rows[2][1]===''&&sourceSession.sheets[0].rows[1][1]==='0','csv')
closeDlg()
await actions.version()
await flush()
await actions.output('docx');await actions.output('md')
actions.note();$('#bodyNote').value='未收录的现场笔记';$('#bodyNote').dispatchEvent(new Event('input'));closeDlg()
place(editor.getLength()-1);writeAt('等待自动保存',caret.index)
for(let n=0;n<12&&dirty;n++)await new Promise(r=>setTimeout(r,250))
check(!dirty&&!saveFailed,'auto')
return 'ok'
