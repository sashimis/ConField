const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url')
const work=__dirname,out=path.join(work,'build','v164'),qa=path.join(out,'qa')
const html=path.join(out,'desk.html')
const read=f=>fs.readFileSync(f,'utf8'),json=(f,v)=>fs.writeFileSync(f,JSON.stringify(v,null,2))
const at=name=>path.join(qa,name)
const open=()=>require('playwright').chromium.launch({
 headless:true,executablePath:process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
 args:['--disable-background-networking','--disable-component-update','--no-first-run']
})
module.exports={fs,path,pathToFileURL,out,qa,html,read,json,at,open}
