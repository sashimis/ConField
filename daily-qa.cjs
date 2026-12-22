// Native tests never launch the distribution executable or read application support.
const {fs,path,out,qa,at,json}=require('./lib.cjs')
const assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite'),{execFileSync:run}=require('node:child_process'),{createHash}=require('node:crypto')
const build=path.basename(out).slice(1),binary=path.join(out,'ConField'+build+'-QA.app'),dbName='ConField.sqlite'
assert(fs.existsSync(binary+'/Contents/Resources/native-qa.js'))
const digest=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const list=dir=>fs.existsSync(dir)?fs.readdirSync(dir,{recursive:true}).filter(f=>fs.statSync(path.join(dir,f)).isFile()).sort():[]
const files=dir=>Object.fromEntries(list(dir).map(f=>[f,digest(path.join(dir,f))]))
function query(dir,fn,write=false){
 const db=new DatabaseSync(path.join(dir,dbName),{readOnly:!write})
 try{return fn(db)}finally{db.close()}
}
function counts(dir){
 return query(dir,d=>({integrity:d.prepare('pragma integrity_check').get().integrity_check,fk:d.prepare('pragma foreign_key_check').all().length,
 schema:d.prepare('pragma user_version').get().user_version,docs:d.prepare('SELECT body FROM drafts').all().map(x=>JSON.parse(x.body).title),pdf:list(dir+'/Sources').filter(k=>k.endsWith('.pdf')).length}))
}
const cases={missingHeader:3,badHeader:3,portable:3,changedBackup:2,trash:2,forms:2,saveFail:2,template:2,redo:2,courseTrash:2,ordinary:3,mergeReview:2,semester:2,rollForward:2,mixed:3,blockedRestore:2}
const results=[]
function scenario(mode){
 const dir=fs.mkdtempSync(path.join(out,'daily-')),home=dir+'/qa',app=dir+'/Test.app',user=home+'/TestUser'
 const dest=at('daily-'+mode),record={mode,steps:[]}
 fs.mkdirSync(home);fs.mkdirSync(dest,{recursive:true})
 fs.cpSync(binary,app,{recursive:true});fs.cpSync(at('Samples'),home+'/Samples',{recursive:true})
 fs.writeFileSync(app+'/Contents/Resources/native-qa.js','const mode='+JSON.stringify(mode)+';\n'+fs.readFileSync('daily-qa.js','utf8'))
 run('codesign',['--force','--sign','-',app],{stdio:'pipe'})
 const source=home+'/LegacySim/Workspace'
 if(mode==='mergeReview')fs.cpSync(at('LegacySim/Beta-15'),source,{recursive:true})
 if(mode==='mixed')fs.cpSync(at('TestUser'),user,{recursive:true})
 if(mode==='rollForward'){
  fs.cpSync(at('TestUser'),source,{recursive:true})
  query(source,d=>d.exec('PRAGMA user_version=3'),true)
 }
 for(const phase of ['first','reopen','resumeCourse'].slice(0,cases[mode])){
  let before
  if(['badHeader','missingHeader'].includes(mode)&&phase==='resumeCourse'){
   query(user,d=>d.exec(mode==='badHeader'?"UPDATE preferences SET body='invalid'":"DELETE FROM preferences WHERE id=1"),true)
   before=files(user)
  }
  if(phase==='reopen'&&mode==='saveFail')query(user,d=>d.exec("CREATE TRIGGER reject_write BEFORE INSERT ON lessons WHEN instr(NEW.body,'cannot save') BEGIN SELECT RAISE(ABORT,'injected'); END"),true)
  if(mode==='changedBackup'&&phase==='reopen'){
   const f=list(home+'/External').find(n=>n.endsWith('.pdf'))
   fs.appendFileSync(home+'/External/'+f,'changed')
  }
  if(mode==='mergeReview'&&phase==='reopen'){
   query(source,d=>{
    const id=require('node:crypto').randomUUID()
    d.prepare("INSERT INTO entries VALUES(?, 'note','Independent note',?,1)").run(id,JSON.stringify({id,kind:'note',title:'Independent note',body:'Independent',folder:'',tags:'',files:[],related:'',updated:1700000000000}))
   },true)
  }
  if(mode==='blockedRestore'&&phase==='reopen'){
   const pdf=list(user+'/Backups').find(f=>f.endsWith('.pdf'))
   fs.appendFileSync(user+'/Backups/'+pdf,'fault')
  }
  const fingerprint=files(source)
  let error=''
  try{const v=run(app+'/Contents/MacOS/ConField',['--confield-test',phase],{encoding:'utf8',timeout:55000});assert(v.includes('success(ok)'))}catch(e){error=e.stdout?.toString().slice(0,270)||String(e)}
  const report=fs.readdirSync(home).find(f=>f.includes('-daily-'+phase+'_V')&&f.endsWith('.json'))
  if(!report)throw Error(mode+' '+phase+' '+dir+' '+error)
  const data=JSON.parse(fs.readFileSync(home+'/'+report))
  if(error||data.error)throw Error(mode+' '+phase+' '+dir+' '+data.error+' '+data.trace+' '+error)
  assert.deepEqual(files(source),fingerprint)
  const step={...data,current:counts(user),legacyFiles:Object.keys(fingerprint).length}
  if(mode==='mixed'&&phase==='resumeCourse'){
   const restored=home+'/'+fs.readFileSync(home+'/active-safe.txt','utf8')
   assert.deepEqual(files(restored+'/Sources'),files(user+'/Sources'))
   step.materials=list(restored+'/Sources').length
   assert(step.materials>7)
  }
  assert.equal(step.current.integrity,'ok');assert.equal(step.current.fk,0)
  if(before){assert.deepEqual(files(user),before);step.protected=Object.keys(before).length}
  if(mode==='portable'&&phase==='resumeCourse'){
   const restored=home+'/'+fs.readFileSync(home+'/active-safe.txt','utf8')
   step.restored=counts(restored);assert.equal(step.restored.pdf,1);assert.equal(step.current.docs.length,2)
  }
  if(phase==='reopen'&&mode==='changedBackup')assert(!fs.existsSync(home+'/active-safe.txt'))
  if(mode==='saveFail'&&phase==='reopen'){
   assert(list(home).some(n=>n.endsWith('.txt')&&!n.includes('/')&&fs.readFileSync(home+'/'+n,'utf8').includes('cannot save')))
   assert(list(home).some(n=>n.endsWith('.docx')&&!n.includes('/')))
  }
  if(mode==='template'&&phase==='reopen')assert(list(user+'/Backups').some(n=>n.includes('-template-')))
  record.steps.push(step)
 }
 for(const f of fs.readdirSync(home).filter(n=>/\.(png|json|xlsx|docx|txt)$/.test(n)))fs.copyFileSync(home+'/'+f,dest+'/'+f)
 results.push(record)
 console.log(mode,record.steps.map(s=>s.checks.length))
 if(path.dirname(dir)===out&&path.basename(dir).startsWith('daily-'))fs.rmSync(dir,{recursive:true})
}
for(const m of process.argv.length>2?process.argv.slice(2):Object.keys(cases)){
 try{assert(Object.hasOwn(cases,m));scenario(m)}catch(e){process.exitCode=1;console.error(String(e).slice(0,600))}
}
if(process.argv.length===2)json(at('daily.json'),results)
console.log('Daily checks',results.length,results.flatMap(r=>r.steps).flatMap(s=>s.checks).length)
