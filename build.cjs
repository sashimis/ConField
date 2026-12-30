const {fs,path,out,html,read,qa}=require('./lib.cjs')
const {createHash}=require('node:crypto')
const run=(cmd,...args)=>require('node:child_process').execFileSync(cmd,args,{stdio:'inherit',timeout:cmd==='/usr/bin/swiftc'?420000:180000})
const testing=process.argv.includes('--qa')
const name='ConField'
const app=path.join(out,testing?'ConField170-QA.app':name+'.app')
const dir=app+'/Contents',res=dir+'/Resources',exe=dir+'/MacOS/ConField'
for(const f of [dir,res,dir+'/MacOS'])fs.mkdirSync(f,{recursive:true})
if(createHash('sha256').update(fs.readFileSync('vendor/xlsx.full.min.js')).digest('hex')!=='cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41')throw Error('SheetJS bundle changed')

// Enforce 100% Simplified Chinese coverage for static tr(...) and Swift Issue(...) strings.
const zhDict=JSON.parse(read('zh-Hans.json'))
const runtimeFiles=['ConField.swift','LibraryStore.swift','WorkspaceTransfer.swift','Recovery.swift','FileDrop.swift','ZoteroBridge.swift','MarkdownInterop.swift','app.js','language.js','writing.js','sources.js','references.js','catalog.js','workspace-safety.js','recovery.js','drop.js','safety.js','reading.js','personal.js','teaching-model.js','teaching.js','teaching-library.js','teaching-export.js','interop.js','tools.js']
const missingI18n=[],translationSites=[]
for(const file of runtimeFiles){
 const src=read(file)
 const re=/\b(?:tr|Issue)\(\s*(['"])((?:\\.|(?!\1).)*)\1\s*\)/g
 let m
 while((m=re.exec(src))!==null){
  const key=m[2].replace(/\\n/g,'\n').replace(/\\'/g,"'").replace(/\\"/g,'"')
  translationSites.push(key)
  if(!Object.hasOwn(zhDict,key))missingI18n.push(file+': '+key)
 }
}
if(missingI18n.length)throw Error('Missing zh-Hans translations:\n'+missingI18n.join('\n'))

fs.writeFileSync(path.join(out,'i18n-check.json'),JSON.stringify({files:runtimeFiles.length,calls:translationSites.length,keys:new Set(translationSites).size,missing:missingI18n.length}))
const icons=require('lucide'),symbols={}
const code=['app.js','language.js','writing.js','sources.js','references.js','catalog.js','workspace-safety.js','recovery.js','drop.js','safety.js','reading.js','personal.js','teaching-model.js','teaching.js','teaching-library.js','teaching-export.js','interop.js','tools.js'].map(read).join('\n')
const required=code+read('skills.json')+' Heading1 Heading2'
for(const [key,i] of Object.entries(icons)){
 if(!Array.isArray(i)||!required.includes(key))continue
 symbols[key]=i.map(([tag,a])=>'<'+tag+' '+Object.entries(a).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')
}
const css=read('node_modules/quill/dist/quill.core.css').replace(/\/\*# sourceMappingURL=.*?\*\//g,'')+'\n'+
 ['desk.css','library.css','drop.css','safety.css','reading.css','personal.css','teaching.css','workspace-safety.css','recovery.css','interop.css'].map(read).join('\n')+'\n'
const libs=['quill/dist/quill.js','docx/dist/index.umd.cjs','jszip/dist/jszip.min.js','papaparse/papaparse.min.js'].map(p=>'node_modules/'+p).concat('vendor/xlsx.full.min.js')
const csl=Object.fromEntries(fs.readdirSync('vendor/csl').map(n=>[n,read('vendor/csl/'+n)]))
const citations=require('esbuild').buildSync({stdin:{contents:'window.CSL=require("citeproc");window.Cite=require("@citation-js/core").Cite;require("@citation-js/plugin-bibtex");require("@citation-js/plugin-ris")',resolveDir:process.cwd()},platform:'browser',bundle:true,write:false,minify:true,define:{'process.env.NODE_ENV':'"production"'}})
const scripts=[...libs.map(read),citations.outputFiles[0].text,'const styles='+JSON.stringify(csl)+';','const icons='+JSON.stringify(symbols)+',skills='+read('skills.json')+',chineseSkills='+read('skills.zh-Hans.json')+',chineseUI='+read('zh-Hans.json')+';\n'+code]
const page=read('shell.html').replace('/* CSS */',()=>css).replace('<!-- JS -->',()=>scripts.map(js=>'<script>'+js.replace(/<\/script/ig,'<\\/script').replace(/^\/\/# sourceMappingURL=.*$/gm,'')+'\n</script>').join('\n'))
if(/\/Users\//i.test(page))throw Error('Unexpected local user path in bundle')
if(!page.includes("connect-src 'none'"))throw Error('Missing offline CSP connect-src none')
fs.writeFileSync(html,page)
fs.copyFileSync(html,res+'/desk.html')
fs.copyFileSync('zh-Hans.json',res+'/zh-Hans.json')
fs.copyFileSync('ConField.icns',res+'/ConField.icns')
if(testing)fs.writeFileSync(res+'/native-qa.js',read('teaching-qa.js')+'\n'+read('personal-qa.js')+'\n'+read('integrity-qa.js')+'\n'+read('reading-qa.js')+'\n'+read('safety-qa.js')+'\n'+read('drop-qa.js')+'\n'+read('catalog-qa.js')+'\n'+read('native-qa.js'))
// Distribute the exact processor source and its license alongside the browser bundle (CPAL-1.0).
fs.copyFileSync('node_modules/citeproc/citeproc_commonjs.js',res+'/citeproc_commonjs.js')
const notices=['LICENSE','NOTICE','THIRD_PARTY.md','vendor/xlsx-LICENSE','node_modules/quill/dist/quill.js.LICENSE.txt'].map(read)
for(const [folder,meta] of Object.entries(require('./package-lock.json').packages)){
 if(!folder||meta.dev||!fs.existsSync(folder))continue
 notices.push(folder.split('node_modules/').pop()+' '+meta.version)
 if(folder==='node_modules/citeproc'){
  notices.push(read(folder+'/LICENSE'),'https://github.com/zotero/citeproc-js',read('vendor/CPAL-1.0.txt'),read('vendor/AGPL-3.0-or-later.txt'))
  continue
 }
 if(['node_modules/@citation-js/date','node_modules/@citation-js/name'].includes(folder)){notices.push(read('node_modules/@citation-js/core/LICENSE.md'));continue}
 const files=fs.readdirSync(folder).filter(f=>/^(license|notice|copying)(\.|$)/i.test(f))
 if(files.length)for(const f of files)notices.push(read(path.join(folder,f)))
 else{
  const body=read(path.join(folder,'README.md')).match(/^#+ license\s+([\s\S]+)/im)
  if(!body)throw Error('Missing license: '+folder)
  notices.push(body[1])
 }
}
notices.push(read('vendor/CC-BY-SA-3.0.txt'),...Object.values(csl))
fs.writeFileSync(res+'/LICENSES.txt',notices.join('\n\n'))
const plist={CFBundleIdentifier:'org.confield.desktop'+(testing?'.qa':''),CFBundleName:name,CFBundleDisplayName:name,CFBundleExecutable:'ConField',CFBundleVersion:'29',CFBundleShortVersionString:'1.7.0',CFBundlePackageType:'APPL',CFBundleDevelopmentRegion:'en',CFBundleIconFile:'ConField.icns',LSMinimumSystemVersion:'13.0'}
fs.writeFileSync(dir+'/Info.plist','<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>'+Object.entries(plist).map(([k,v])=>'<key>'+k+'</key><string>'+v+'</string>').join('')+'</dict></plist>')
run('/usr/bin/swiftc',...(testing?['-D','VERIFY']:[]),'-target','arm64-apple-macos13.0','-parse-as-library','-O','-module-cache-path',path.join(out,'modules'),'ConField.swift','LibraryStore.swift','WorkspaceTransfer.swift','Recovery.swift','FileDrop.swift','DropProbe.swift','ZoteroBridge.swift','MarkdownInterop.swift','-lsqlite3','-o',exe)
run('/usr/bin/codesign','--force','--sign','-',app)
run('/usr/bin/codesign','--verify','--strict',app)
if(testing){
 const u=qa+'/TestUser'
 if(fs.existsSync(u))fs.renameSync(u,u+'-'+Date.now())
 run(exe,'--confield-test','first')
 run(exe,'--confield-test','reopen')
 run(exe,'--confield-test','resumeCourse')
}
