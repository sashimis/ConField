// Run only the VERIFY executable in throwaway directories adjacent to synthetic fixtures.
const {fs,path,out,qa,at,json}=require('./lib.cjs')
const {execFileSync}=require('node:child_process')
const {DatabaseSync}=require('node:sqlite')
const {createHash,randomUUID}=require('node:crypto')
const assert=require('node:assert/strict')
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const dbName='ConField.sqlite'
const source=path.join(out,'ConField164-QA.app')
const suite=fs.mkdtempSync(path.join(out,'safety-'))
const results=[]
function readDB(f,fn){
 const db=new DatabaseSync(f,{readOnly:true})
 try{return fn(db)}finally{db.close()}
}
const counts=f=>readDB(f,db=>({version:db.prepare('pragma user_version').get().user_version,
 integrity:db.prepare('pragma integrity_check').get().integrity_check,fk:db.prepare('pragma foreign_key_check').all().length,
 projects:db.prepare('SELECT count(*) n from projects').get().n,drafts:db.prepare('SELECT count(*) n from drafts').get().n,
 entries:db.prepare('SELECT count(*) n from entries').get().n,attachments:db.prepare('SELECT count(*) n from attachments').get().n}))
function files(dir){
 if(!fs.existsSync(dir))return []
 return fs.readdirSync(dir,{recursive:true}).filter(n=>fs.statSync(path.join(dir,n)).isFile()).sort()
}
const fingerprints=dir=>files(dir).map(n=>[n,hash(path.join(dir,n))])
const personal=readDB(at('TestUser/'+dbName),db=>{
 const p=JSON.parse(db.prepare("SELECT body FROM projects WHERE json_extract(body,'$.personal')=1").get().body)
 const doc=JSON.parse(db.prepare('SELECT body FROM drafts WHERE project=? LIMIT 1').get(p.id).body)
 assert.equal(p.items.length,1)
 const item=p.items[0]
 doc.title='Legacy-cited-draft'
 doc.ops=[{insert:'Synthetic source'},{insert:{source13:'old'}},{insert:'\n'}]
 doc.refs={old:{id:item.id,at:2,loc:'Line 2'}}
 doc.versions=[{ops:doc.ops,refs:doc.refs,title:doc.title,time:1000,label:'Manual'}]
 return {p,doc,item}
})
function seed(dir,mode){
 const {p,doc,item}=personal
 const destination=path.join(dir,'Sources',p.id)
 fs.mkdirSync(destination,{recursive:true})
 const file=path.join(dir,dbName)
 fs.copyFileSync(at('LegacySim/Beta-15/'+dbName),file)
 if(mode!=='missing')fs.copyFileSync(at('TestUser/Sources/'+p.id+'/'+item.id),path.join(destination,item.id))
 if(mode==='changed')fs.appendFileSync(path.join(destination,item.id),'Changed after save')
 const db=new DatabaseSync(file)
 const id=db.prepare('SELECT id FROM entries').get().id
 const pref=JSON.parse(db.prepare('SELECT body FROM preferences').get().body)
 pref.pageDrafts={['personal:'+id+'::']:{text:'unfinished old note',printed:'19'}}
 pref.pendingEntries={[id]:{id,kind:'reference',values:{entryTitle:'Unfinished old entry'}}}
 pref.readingPositions={personal:{[id]:{id,physical:null,file:'',time:1797000000000}}}
 db.prepare('UPDATE preferences SET body=?').run(JSON.stringify(pref))
 db.prepare('INSERT INTO projects VALUES(?,?,1)').run(p.id,JSON.stringify(p))
 db.prepare('INSERT INTO drafts VALUES(?,?,?,0)').run(doc.id,p.id,JSON.stringify(doc))
 db.prepare('INSERT INTO links VALUES(?,?)').run(p.id,id)
 if(mode==='schema1')db.exec('DROP TABLE profile_fields; PRAGMA user_version=1')
 db.close()
}
async function bulk(dir){
 const {PDFDocument}=require('pdf-lib')
 fs.mkdirSync(dir,{recursive:true})
 const file=path.join(dir,dbName)
 fs.copyFileSync(at('LegacySim/Beta-15/'+dbName),file)
 const db=new DatabaseSync(file)
 const insert=db.prepare("INSERT INTO entries(id,kind,title,body,revision) VALUES(?,'reference',?,?,1)")
 const original=db.prepare('SELECT id FROM entries').get().id
 for(let i=1;i<=200;i++){
  const id=i===1?original:randomUUID()
  const title='虚构教学主题 '+i
  const e={id,title,kind:'reference',body:'',tags:'',folder:'',files:[],related:'',search:'',updated:1797000000000,
   csl:{id,title,type:'book',author:[{literal:'Example lab'}],publisher:'Simulation',issued:{'date-parts':[[2024]]}}}
  if(i<=5){
   const pdf=await PDFDocument.create()
   for(let p=1;p<=30;p++)pdf.addPage([400,520]).drawText('TrialVolume'+i+' PageKey'+String(p).padStart(2,'0'),{x:20,y:425,size:18})
   const data=await pdf.save(),fid=randomUUID().toUpperCase()+'.pdf'
   fs.mkdirSync(path.join(dir,'Sources',id),{recursive:true})
   fs.writeFileSync(path.join(dir,'Sources',id,fid),data)
   const f={id:fid,name:'Example '+i+'.pdf',digest:createHash('sha256').update(data).digest('base64'),size:data.length,kind:'pdf'}
   e.files.push(f)
  }
  if(i===1)db.prepare('UPDATE entries SET title=?,body=? WHERE id=?').run(title,JSON.stringify(e),id)
  else insert.run(id,title,JSON.stringify(e))
  if(i<=5){
   const f=e.files[0]
   db.prepare('INSERT INTO attachments VALUES(?,?,?,?)').run(f.id,id,f.digest,JSON.stringify(f))
  }
 }
 db.close()
}
async function scenario(mode){
 const dir=path.join(suite,mode),home=path.join(dir,'qa'),app=path.join(dir,'Trial.app')
 const legacy=path.join(home,'LegacySim'),target=path.join(home,'TestUser'),dbPath=path.join(target,dbName)
 fs.mkdirSync(home,{recursive:true})
 fs.cpSync(source,app,{recursive:true})
 fs.cpSync(at('Samples'),path.join(home,'Samples'),{recursive:true})
 if(mode==='bulk')await bulk(path.join(legacy,'Beta-15'))
 else if(mode==='schema1')seed(target,mode)
 else if(mode==='preview16')fs.cpSync(at('TestUser'),path.join(legacy,'Preview-16'),{recursive:true})
 else if(mode==='preview15')seed(path.join(legacy,'Preview-15'),'schema1')
 else if(mode==='v14')fs.cpSync(at('LegacySim/Independent-14'),path.join(legacy,'Independent-14'),{recursive:true})
 else if(!['school','pdf'].includes(mode))seed(path.join(legacy,'Beta-15'),mode)
 if(mode==='noBackup'){
  fs.mkdirSync(target,{recursive:true})
  fs.copyFileSync(at('TestUser/'+dbName),path.join(target,dbName))
  const fixture=new DatabaseSync(path.join(target,dbName))
  fixture.exec("PRAGMA foreign_keys=OFF; DELETE FROM teaching_links; DELETE FROM lessons; DELETE FROM offerings; DELETE FROM courses; DELETE FROM attachments; DELETE FROM revisions; DELETE FROM entries; DELETE FROM drafts; DELETE FROM links; DELETE FROM projects; DELETE FROM search_index; DELETE FROM profile_fields;")
  fixture.prepare('UPDATE preferences SET body=?').run(JSON.stringify({schema:'confield16',theme:'light',active:''}))
  fixture.close()
  fs.writeFileSync(path.join(target,'Backups'),'Not a directory')
 }
 if(mode==='dbAbort'){
  fs.mkdirSync(target,{recursive:true})
  fs.copyFileSync(at('TestUser/'+dbName),dbPath)
  const db=new DatabaseSync(dbPath)
  db.exec("CREATE TRIGGER reject_merge BEFORE INSERT ON drafts WHEN json_extract(NEW.body,'$.title')='Legacy-cited-draft' BEGIN SELECT RAISE(ABORT,'simulated write failure'); END")
  db.close()
 }
 const before=fingerprints(legacy)
 const entry=path.join(app,'Contents/Resources/native-qa.js')
 fs.writeFileSync(entry,'const mode='+JSON.stringify(mode)+';\n'+fs.readFileSync('workspace-qa.js','utf8'))
 execFileSync('codesign',['--force','--sign','-',app],{stdio:'pipe'})
 const suiteResults=[]
 for(const phase of mode==='pdf'?['first','reopen','resumeCourse']:['first','reopen']){
  if(phase==='resumeCourse'){
   const saved=files(path.join(target,'Backups')).find(n=>n.endsWith('.pdf'))
   assert(saved)
   const archived=path.join(home,'after-delete')
   fs.renameSync(target,archived)
   fs.cpSync(path.join(archived,'Backups',saved.split(path.sep)[0]),target,{recursive:true})
  }
  const res=execFileSync(path.join(app,'Contents/MacOS/ConField'),['--confield-test',phase],{encoding:'utf8',timeout:55000})
  assert(res.includes('success(ok)'),res)
  const f=fs.readdirSync(home).find(x=>x.endsWith('-probe-'+phase+'_V1.6.4.json'))
  const run=JSON.parse(fs.readFileSync(path.join(home,f)))
  suiteResults.push(run)
  assert.equal(run.error,undefined)
 }
 assert.deepEqual(fingerprints(legacy),before)
 const root=mode==='pdf'?path.join(home,'after-delete'):target
 const after=counts(path.join(root,dbName))
 assert.equal(after.integrity,'ok');assert.equal(after.fk,0);assert.equal(after.version,5)
 const copied=files(path.join(root,'Sources')),backups=mode==='noBackup'?[]:files(path.join(root,'Backups'))
 if(mode==='noBackup')assert.equal(fs.readFileSync(path.join(target,'Backups'),'utf8'),'Not a directory')
 if(['empty','populated','preview15'].includes(mode)){
  assert.equal(copied.length,1)
  const current=readDB(dbPath,d=>JSON.parse(d.prepare("SELECT body FROM projects WHERE json_extract(body,'$.personal')=1").get().body))
  const dest=path.join(target,'Sources',current.id,personal.item.id)
  assert.equal(hash(dest),hash(at('TestUser/Sources/'+personal.p.id+'/'+personal.item.id)))
  assert(backups.some(n=>n.includes('-merge-')&&n.endsWith('.sqlite')))
 }
 if(['missing','changed','rollback','noBackup'].includes(mode)){assert.equal(copied.length,0);assert.equal(after.entries,0);assert.equal(after.drafts,1)}
 if(mode==='dbAbort'){
  assert.equal(copied.length,0)
  assert.equal(backups.filter(n=>n.endsWith('.sqlite')).length,1)
  assert.equal(after.entries,counts(at('TestUser/'+dbName)).entries)
  assert.equal(after.drafts,counts(at('TestUser/'+dbName)).drafts)
 }
 if(mode==='schema1'){
  const old=backups.find(n=>n.startsWith('ConField-schema1-'))
  assert(old);assert.equal(counts(path.join(target,'Backups',old)).version,1)
 }
 if(mode==='bulk'){
  assert.equal(after.entries,200);assert.equal(after.attachments,5);assert.equal(copied.length,5)
  assert.equal(readDB(dbPath,db=>db.prepare('SELECT count(*) n FROM search_index WHERE page>0').get().n),150)
 }
 if(mode==='pdf'){
  assert.equal(copied.length,0)
  const savedPDF=backups.find(n=>n.endsWith('.pdf'))
  assert(savedPDF);assert.equal(hash(path.join(root,'Backups',savedPDF)),hash(at('Samples/Reference.pdf')))
  assert.equal(counts(dbPath).attachments,1)
  assert.equal(after.attachments,0)
 }
 for(const file of backups.filter(f=>f.endsWith('.sqlite'))){
  const status=counts(path.join(root,'Backups',file));assert.equal(status.integrity,'ok');assert.equal(status.fk,0)
 }
 const dest=at('review-'+mode)
 fs.mkdirSync(dest,{recursive:true})
 for(const f of fs.readdirSync(home).filter(f=>/\.(png|docx|xlsx|json)$/.test(f)))fs.copyFileSync(path.join(home,f),path.join(dest,f))
 results.push({mode,after,copied:copied.length,backupDatabases:backups.filter(f=>f.endsWith('.sqlite')).length,legacyFilesChecked:before.length,suiteResults})
 json(at('workspace-safety.json'),results)
 console.log(mode,suiteResults.map(s=>s.checks.length),after.integrity)
}
async function main(){
for(const mode of ['empty','populated','missing','changed','rollback','noBackup','dbAbort','pdf','school','schema1','preview15','preview16','v14','bulk']){
 try{await scenario(mode)}catch(e){
  const dir=path.join(suite,mode,'qa')
  console.error('FAILED',mode,e.stdout?.toString().slice(0,400)||e.message,dir)
  process.exitCode=1
 }
}
if(!process.exitCode){
 console.log('Native safety suite:',results.length,'scenarios,',results.flatMap(m=>m.suiteResults.flatMap(s=>s.checks)).length,'checks')
 // All results have been copied out. No caller-supplied path is removed.
 if(path.dirname(suite)===out&&path.basename(suite).startsWith('safety-'))fs.rmSync(suite,{recursive:true})
}
}
main().catch(e=>{console.error(e);process.exitCode=1})
