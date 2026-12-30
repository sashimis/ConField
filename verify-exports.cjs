const {fs,qa,open,at,json}=require('./lib.cjs')
const assert=require('node:assert/strict')
const zip=require('jszip')

async function verify(version){
 const browser=await open(),report=[]
 try{
  const page=await browser.newPage({offline:true})
  const cases={'Mixed-gb':2,'Mixed-note':4,'Mixed-apa':2,'Mixed-chicago':2,'Fieldwork draft':6}
  if(version!=='1.5.1')Object.assign(cases,{'Page-note':5,'Copied-references':0})
  if(['1.5.3','1.5.4','1.6.0','1.6.1','1.6.4','1.7.0'].includes(version))Object.assign(cases,{History153:2,Page153:1,Quote153:1})
  if(['1.5.4','1.6.0','1.6.1','1.6.4','1.7.0'].includes(version))cases.Independent154=3
  for(const [name,expected] of Object.entries(cases)){
   const filename=fs.readdirSync(qa).filter(f=>f.endsWith('-'+name+'_V'+version+'.docx')).sort().at(-1)
   assert(filename,'Missing QA export: '+name)
   const doc=await zip.loadAsync(fs.readFileSync(at(filename)))
   const read=part=>doc.file('word/'+part+'.xml').async('string')
   const result=await page.evaluate(([documentXML,notesXML])=>{
    const parse=s=>new DOMParser().parseFromString(s,'application/xml')
    const main=parse(documentXML),notes=parse(notesXML)
    if(main.querySelector('parsererror')||notes.querySelector('parsererror'))throw Error('Invalid XML')
    const ids=(d,tag)=>Array.from(d.getElementsByTagNameNS('*',tag),n=>Number(n.getAttribute('w:id')))
    return {ids:ids(main,'footnoteReference'),targets:ids(notes,'footnote').filter(id=>id>0),
     text:main.documentElement.textContent,notes:notes.documentElement.textContent}
   },[await read('document'),await read('footnotes')])
   assert.deepEqual(result.ids,Array.from({length:expected},(_,i)=>i+1),name)
   assert.deepEqual(result.targets,result.ids,name)
   const combined=result.text+result.notes
   assert.doesNotMatch(combined,/私人备忘示例|Reference\.pdf|未写完的第二条笔记/)
   if(name.startsWith('Mixed')){
    assert.equal(result.text.split('A Fictional Archive').length,2)
    assert(combined.includes('19')&&combined.includes('20'))
   }else if(name==='Independent154'){
    assert.match(result.text,/阅读材料可以按观察时点分组。.*独立阅读后/)
    assert.doesNotMatch(result.text,/未完成的备课想法/)
    assert.match(result.notes,/17.*17.*18/)
   }else if(name==='History153'){
    for(const s of [result.text,result.notes])assert.match(s,/课堂观察方法（试验）.*2023.*更正后题名.*2026/)
   }else if(name==='Page153'){
    assert.match(result.notes,/17[-–]18/)
   }else if(name==='Quote153'){
    assert.match(result.notes,/18/)
    assert.match(result.text,/TEST15/)
   }else if(name==='Fieldwork draft'){
    for(const item of ['PDF page 3','Line 2','Sheet 2 · B3','Audio','Video','Image'])assert(result.notes.includes(item))
   }else if(name==='Page-note'){
    assert.match(result.text,/这处观察与访谈记录需要互证。/)
    assert.match(result.notes,/A Fictional Archive.*19/)
   }else{
    assert.match(result.text,/\[1\] \(26\)\[2\] \(25\)/)
    assert.match(result.text,/试验文献甲.*试验文献乙/)
   }
   report.push({filename,footnoteIDs:result.ids,matched:true})
  }
  json(at('word-'+version+'.json'),report)
  console.log(version,report.length,'DOCX checks passed')
 }finally{await browser.close()}
}
verify(process.argv[2]||'1.7.0').catch(e=>{console.error(e);process.exitCode=1})
