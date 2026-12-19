const {fs,at}=require('./lib.cjs')
const {execFileSync:run}=require('child_process')
const docx=require('docx'),{PDFDocument}=require('pdf-lib')
const XLSX=require('./vendor/xlsx.full.min.js')
const dir=at('样例')
fs.mkdirSync(dir,{recursive:true})
const out=n=>dir+'/'+n
const ff=process.env.FFMPEG || 'ffmpeg'
function fixture(filter,file,...args){
 if(!fs.existsSync(out(file)))run(ff,['-loglevel','error','-f','lavfi','-i',filter,...args,out(file)])
}
;(async()=>{
 const pdf=await PDFDocument.create()
 for(let i=1;i<=3;i++)pdf.addPage([400,500]).drawText('Fieldwork / TEST    '+i,{x:40,y:400})
 fs.writeFileSync(out('资料.pdf'),await pdf.save())
 const d=new docx.Document({sections:[{children:['观察记录','第二段，虚构访谈。','第三段。'].map(text=>new docx.Paragraph({text}))}]})
 fs.writeFileSync(out('访谈记录.docx'),await docx.Packer.toBuffer(d))
 const book=XLSX.utils.book_new()
 for(let i=1;i<=2;i++)XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['场次','在座人数','离开人数'],['模拟 A',7,2],['模拟 B',5,null],['模拟 C',0,1]]),'观察日 '+i)
 fs.writeFileSync(out('统计表.xlsx'),XLSX.write(book,{type:'buffer',bookType:'xlsx'}))
 fs.writeFileSync(out('笔记.md'),'现场记录\n第二行观察\n第三行。')
 fs.writeFileSync(out('计数.csv'),'时段,计数,备注\n早上,0,"含,逗号"\n中午,,"跨行\n备注"')
 fixture('sine=frequency=440:duration=5','访谈.wav')
 fixture('testsrc2=size=320x240:rate=12:duration=5','观察.mp4','-c:v','libx264','-pix_fmt','yuv420p')
 fixture('color=c=teal:size=240x160','取景.png','-frames:v','1')
})()
