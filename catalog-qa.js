async function testCatalog(phase,check,snap){
 if(phase==='reopen'){
  const e=state.entries.find(e=>e.title==='A Fictional Archive')
  check(state.profile['teacher.department'].value==='Synthetic faculty','profile restored')
  check(e&&linkedProjects(e).filter(p=>!p.personal).length===2&&linkedProjects(e).filter(p=>p.personal).length===1,'two projects and one independent workspace after restart')
  check((await call('findEntries',{q:'TEST15'})).some(hit=>hit[0]===e.id&&hit[2]==='3'),'PDF index persisted')
  check((await call('entryVersions',{id:e.id})).length>=3,'revision history')
  return
 }
 await switchLanguage('zh-Hans')
 await catalog('all');await snap('zhlib')
 actions.profile15()
 $('#profile-department').value='Synthetic faculty';await actions.saveProfile15()
 check((await call('findEntries',{q:'Synthetic faculty'})).length===0,'profile isolated')
 await actions.bibImport()
 check(incoming.length===1,'BibTeX import')
 await actions.commit15()
 const e=getEntry(shelf.id)
 check(e.title==='A Fictional Archive'&&year(e.csl)==='2025','BibTeX fields')
 await actions.bibImport()
 check(!$('.take15').checked,'duplicate skipped')
 closeDlg()
 for(const ext of ['json','ris','bib']){
  const text=exchange([e],ext)
  const back=importRecords(ext,text).parsed[0]
  check(back.title===e.title&&year(back.csl)==='2025'&&back.csl.author[0].family==='Example','round trip '+ext)
  await call('export',{ext,title:'Library',body:base64(text)})
 }
 await catalog('all');actions.edit15(e.id)
 $('#tags15').value='阅读空间, 档案'
 $('#folder15').value='文献综述'
 $('#note15').value='私人备忘示例，不进入书目。'
 await snap('edit')
 await actions.save15()
 await actions.attach15(e.id)
 const record=getEntry(e.id)
 const article=newEntry('reference','Fictional article',{type:'article-journal',author:[{literal:'Example'}],'container-title':'Mock Journal',page:'21-30',issued:{'date-parts':[[2025]]}})
 const journal=renderCitations([{entry:article,ref:{printed:'25'}}],'note')
 check(journal.markers.get(0).includes('25')&&/21[-–]30/.test(journal.lines[0]),'journal range and locator')
 check(record.files[0].index.text===3,'PDF text')
 check((await call('findEntries',{q:'阅读空间'})).some(r=>r[0]===record.id),'Chinese substring search')
 check((await call('findEntries',{q:'TEST15'})).some(r=>r[2]==='2'),'PDF page search')
 shelf.q='TEST15';await catalog();check($$('.pdfHits button').length===3,'visible hits')
 await snap('search')
 shelf.q='';await catalog()
 await snap('catalog');await snap('narrowlib',760)
 await actions.cite15(e.id)
 $('#printed').value='19'
 $('#page15').value='2'
 await actions.show15();await snap('pdf')
 place(editor.getLength()-1);actions.place15()
 check(refList().at(-1).ref.printed==='19'&&refList().at(-1).ref.physical===2,'physical vs printed')
 writeAt('另一处材料。',caret.index)
 await actions.cite15(e.id);$('#printed').value='20';$('#page15').value='3';await actions.show15();actions.place15()
 const second=project.id
 for(const style of ['gb','apa','chicago','note']){
  paper.style=style
  const {lines,markers}=collectReferences()
  check(lines.length===1&&markers.size===2,'dedupe '+style)
  const md=new TextDecoder().decode(by64(await makeBody('md')))
  check(md.includes('A Fictional Archive')&&md.includes('19')&&md.includes('20')&&!md.includes('私人备忘示例')&&!md.includes('Reference.pdf'),'print locators '+style)
  for(const ext of ['md','docx'])await call('export',{ext,title:'Mixed-'+style,body:await makeBody(ext)})
 }
 paper.style='gb';changed()
 bibliography();await snap('bib');closeDlg()
 actions.projects()
 createProject('教学研究 · 独立试写')
 await catalog('all');await actions.cite15(e.id);$('#printed').value='35';actions.place15()
 check(linkedProjects(record).length===2,'shared')
 await catalog('all');actions.annotate15(e.id);$('#entryTitle').value='同一次观察中的两种人数';$('#note15').value='区分在座人数和留有个人物品的座位数。';await actions.save15()
 check(getEntry(shelf.id).related===e.id,'link')
 await snap('kb')
 closeDlg();await actions.open(second)
 await switchLanguage('en')
 await flush()
}

