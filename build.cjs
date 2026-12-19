const {fs,path,out,html,read,qa}=require('./lib.cjs')
const {createHash}=require('node:crypto')
const run=(cmd,...args)=>require('node:child_process').execFileSync(cmd,args,{stdio:'inherit',timeout:120000})
const testing=process.argv.includes('--qa')
const name='ConField'
const app=path.join(out,testing?'ConField-QA.app':name+'.app')
const dir=app+'/Contents',res=dir+'/Resources',exe=dir+'/MacOS/ConField'
for(const f of [dir,res,dir+'/MacOS'])fs.mkdirSync(f,{recursive:true})
if(createHash('sha256').update(fs.readFileSync('vendor/xlsx.full.min.js')).digest('hex')!=='cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41')throw Error('SheetJS bundle changed')
const icons=require('lucide'),symbols={}
const code=['app.js','language.js','writing.js','sources.js','tools.js'].map(read).join('\n')
const required=code+read('skills.json')+' Heading1 Heading2'
for(const [key,i] of Object.entries(icons)){
 if(!Array.isArray(i)||!required.includes(key))continue
 symbols[key]=i.map(([tag,a])=>'<'+tag+' '+Object.entries(a).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')
}
const css=read('node_modules/quill/dist/quill.core.css').replace(/\/\*# sourceMappingURL=.*?\*\//g,'')+'\n'+read('desk.css')
const libs=['quill/dist/quill.js','docx/dist/index.umd.cjs','jszip/dist/jszip.min.js','papaparse/papaparse.min.js'].map(p=>'node_modules/'+p).concat('vendor/xlsx.full.min.js')
const scripts=[...libs.map(read),'const icons='+JSON.stringify(symbols)+',skills='+read('skills.json')+',chineseSkills='+read('skills.zh-Hans.json')+',chineseUI='+read('zh-Hans.json')+';\n'+code]
const page=read('shell.html').replace('/* CSS */',()=>css).replace('<!-- JS -->',()=>scripts.map(js=>'<script>'+js.replace(/<\/script/ig,'<\\/script').replace(/^\/\/# sourceMappingURL=.*$/gm,'')+'\n</script>').join('\n'))
if(/\/Users\/|ollama|zotero/i.test(page))throw Error('Unexpected local dependency')
fs.writeFileSync(html,page)
fs.copyFileSync(html,res+'/desk.html')
fs.copyFileSync('zh-Hans.json',res+'/zh-Hans.json')
fs.copyFileSync('ConField.icns',res+'/ConField.icns')
if(testing)fs.copyFileSync('native-qa.js',res+'/native-qa.js')
const notices=['LICENSE','NOTICE','vendor/xlsx-LICENSE','node_modules/quill/dist/quill.js.LICENSE.txt'].map(read)
for(const [folder,meta] of Object.entries(require('./package-lock.json').packages)){
 if(!folder||meta.dev||!fs.existsSync(folder))continue
 notices.push(folder.split('node_modules/').pop()+' '+meta.version)
 const files=fs.readdirSync(folder).filter(f=>/^(license|notice|copying)(\.|$)/i.test(f))
 if(files.length)for(const f of files)notices.push(read(path.join(folder,f)))
 else{
  const body=read(path.join(folder,'README.md')).match(/^#+ license\s+([\s\S]+)/im)
  if(!body)throw Error('Missing license: '+folder)
  notices.push(body[1])
 }
}
fs.writeFileSync(res+'/LICENSES.txt',notices.join('\n\n'))
const plist={CFBundleIdentifier:'org.confield.desktop'+(testing?'.qa':''),CFBundleName:name,CFBundleDisplayName:name,CFBundleExecutable:'ConField',CFBundleVersion:'16',CFBundleShortVersionString:'1.4',CFBundlePackageType:'APPL',CFBundleDevelopmentRegion:'en',CFBundleIconFile:'ConField.icns',LSMinimumSystemVersion:'13.0'}
fs.writeFileSync(dir+'/Info.plist','<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>'+Object.entries(plist).map(([k,v])=>'<key>'+k+'</key><string>'+v+'</string>').join('')+'</dict></plist>')
run('/usr/bin/swiftc',...(testing?['-D','VERIFY']:[]),'-target','arm64-apple-macos13.0','-parse-as-library','-O','-module-cache-path',path.join(out,'modules'),'ConField.swift','-o',exe)
run('/usr/bin/codesign','--force','--sign','-',app)
run('/usr/bin/codesign','--verify','--strict',app)
if(testing){
 const u=qa+'/TestUser'
 if(fs.existsSync(u))fs.renameSync(u,u+'-'+Date.now())
 run(exe,'--confield-test','first')
 // Simulate projects created before the English storage layout.
 fs.renameSync(path.join(u,'Sources'),path.join(u,'\u6750\u6599'))
 run(exe,'--confield-test','reopen')
}
