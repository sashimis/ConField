'use strict'
const fs=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto')
const {execFileSync}=require('node:child_process')

const read=p=>fs.readFileSync(p,'utf8')
const sha256=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex')
const distOnly=process.argv.includes('--dist-only')

// 1. Verify pinned vendor bundles
const pinned={
 'vendor/xlsx.full.min.js':'cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41',
 'vendor/pdfjs/pdf.min.js':'5b5799e6f8c680663207ac5b42ee14eed2a406fa7af48f50c154f0c0b1566946',
 'vendor/pdfjs/pdf.worker.min.js':'feabdf309770ed24bba31a5467836cdc8cf639c705af27d52b585b041bb8527b'
}
for(const [file,expected] of Object.entries(pinned)){
 if(sha256(file)!==expected)throw Error('Pinned vendor digest mismatch: '+file)
}

// 2. Enforce 100% zh-Hans.json coverage for JS static tr(...) strings
const zhDict=JSON.parse(read('zh-Hans.json'))
const jsFiles=['tauri-bridge.js','app.js','language.js','writing.js','sources.js','references.js','catalog.js','workspace-safety.js','recovery.js','drop.js','safety.js','reading.js','personal.js','teaching-model.js','teaching.js','teaching-library.js','teaching-export.js','interop.js','tools.js']
const missingI18n=[]
for(const file of jsFiles){
 const src=read(file)
 const re=/\btr\(\s*(['"])((?:\\.|(?!\1).)*)\1\s*\)/g
 let m
 while((m=re.exec(src))!==null){
  const key=m[2].replace(/\\n/g,'\n').replace(/\\'/g,"'").replace(/\\"/g,'"')
  if(!Object.hasOwn(zhDict,key))missingI18n.push(file+': '+key)
 }
}
if(missingI18n.length)throw Error('Missing zh-Hans translations:\n'+missingI18n.join('\n'))

// 3. Build single-file offline frontend dist (build/rust-dist/index.html)
const distDir=path.resolve('build/rust-dist')
fs.mkdirSync(distDir,{recursive:true})
const icons=require('lucide'),symbols={}
const code=jsFiles.map(read).join('\n')
const required=code+read('skills.json')+' Heading1 Heading2'
for(const [key,i] of Object.entries(icons)){
 if(!Array.isArray(i)||!required.includes(key))continue
 symbols[key]=i.map(([tag,a])=>'<'+tag+' '+Object.entries(a).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')
}
const css=read('node_modules/quill/dist/quill.core.css').replace(/\/\*# sourceMappingURL=.*?\*\//g,'')+'\n'+
 ['desk.css','library.css','drop.css','safety.css','reading.css','personal.css','teaching.css','workspace-safety.css','recovery.css','interop.css'].map(read).join('\n')+'\n'
const libs=['quill/dist/quill.js','docx/dist/index.umd.cjs','jszip/dist/jszip.min.js','papaparse/papaparse.min.js'].map(p=>'node_modules/'+p)
 .concat(['vendor/xlsx.full.min.js','vendor/pdfjs/pdf.worker.min.js','vendor/pdfjs/pdf.min.js'])
const csl=Object.fromEntries(fs.readdirSync('vendor/csl').map(n=>[n,read('vendor/csl/'+n)]))
const citations=require('esbuild').buildSync({stdin:{contents:'window.CSL=require("citeproc");window.Cite=require("@citation-js/core").Cite;require("@citation-js/plugin-bibtex");require("@citation-js/plugin-ris")',resolveDir:process.cwd()},platform:'browser',bundle:true,write:false,minify:true,define:{'process.env.NODE_ENV':'"production"'}})
const scripts=[...libs.map(read),citations.outputFiles[0].text,'const styles='+JSON.stringify(csl)+';','const icons='+JSON.stringify(symbols)+',skills='+read('skills.json')+',chineseSkills='+read('skills.zh-Hans.json')+',chineseUI='+read('zh-Hans.json')+';\n'+code]
const csp="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
const page=read('shell.html')
 .replace(/content="default-src[^"]+"/,()=>'content="'+csp+'"')
 .replace('/* CSS */',()=>css)
 .replace('<!-- JS -->',()=>scripts.map(js=>'<script>'+js.replace(/<\/script/ig,'<\\/script').replace(/^\/\/# sourceMappingURL=.*$/gm,'')+'\n</script>').join('\n'))
if(/\/Users\//i.test(page))throw Error('Unexpected local user path in bundle')
if(!page.includes("connect-src 'none'"))throw Error('Missing offline CSP connect-src none')
fs.writeFileSync(path.join(distDir,'index.html'),page)
console.log('Built offline Rust frontend dist:',path.join(distDir,'index.html'),'bytes:',Buffer.byteLength(page))

if(distOnly)process.exit(0)

// 4. Compile Rust + Tauri v2 release binary
const cargoEnv={...process.env,PATH:(process.env.HOME?path.join(process.env.HOME,'.cargo/bin')+path.delimiter:'')+(process.env.PATH||'')}
execFileSync('cargo',['build','--release'],{cwd:path.resolve('src-tauri'),stdio:'inherit',env:cargoEnv,timeout:600000})

// 5. Assemble macOS .app bundle when on darwin
if(process.platform==='darwin'){
 const outDir=path.resolve('build/v170-rust')
 const app=path.join(outDir,'ConField-Rust.app')
 const contents=path.join(app,'Contents'),macos=path.join(contents,'MacOS'),res=path.join(contents,'Resources')
 fs.rmSync(app,{recursive:true,force:true})
 for(const d of [contents,macos,res])fs.mkdirSync(d,{recursive:true})
 const binSrc=path.resolve('src-tauri/target/release/confield-tauri')
 const binDst=path.join(macos,'ConField')
 fs.copyFileSync(binSrc,binDst)
 fs.chmodSync(binDst,0o755)
 fs.copyFileSync('ConField.icns',path.join(res,'ConField.icns'))
 fs.copyFileSync('zh-Hans.json',path.join(res,'zh-Hans.json'))
 fs.copyFileSync('node_modules/citeproc/citeproc_commonjs.js',path.join(res,'citeproc_commonjs.js'))
 const notices=['LICENSE','NOTICE','THIRD_PARTY.md','vendor/xlsx-LICENSE','vendor/pdfjs/LICENSE','node_modules/quill/dist/quill.js.LICENSE.txt'].map(read)
 fs.writeFileSync(path.join(res,'LICENSES.txt'),notices.join('\n\n'))
 const plist={
  CFBundleIdentifier:'org.confield.desktop.rust',
  CFBundleName:'ConField Rust',
  CFBundleDisplayName:'ConField',
  CFBundleExecutable:'ConField',
  CFBundleVersion:'30',
  CFBundleShortVersionString:'1.7.0',
  CFBundlePackageType:'APPL',
  CFBundleDevelopmentRegion:'en',
  CFBundleIconFile:'ConField.icns',
  LSMinimumSystemVersion:'13.0'
 }
 fs.writeFileSync(path.join(contents,'Info.plist'),'<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>'+Object.entries(plist).map(([k,v])=>'<key>'+k+'</key><string>'+v+'</string>').join('')+'</dict></plist>')
 execFileSync('/usr/bin/codesign',['--force','--deep','--sign','-',app],{stdio:'inherit'})
 execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',app],{stdio:'inherit'})
 const selfOut=execFileSync(binDst,['--self-test'],{encoding:'utf8',timeout:30000}).trim()
 console.log('Rust --self-test:',selfOut)
}
