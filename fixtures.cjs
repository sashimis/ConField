const {fs,at}=require('./lib.cjs')
const {execFileSync:run}=require('child_process')
const docx=require('docx'),{PDFDocument}=require('pdf-lib')
const XLSX=require('./vendor/xlsx.full.min.js')
const dir=at('Samples')
fs.mkdirSync(dir,{recursive:true})
const out=n=>dir+'/'+n
const ff=process.env.FFMPEG || 'ffmpeg'
function fixture(filter,file,...args){
 if(!fs.existsSync(out(file)))run(ff,['-loglevel','error','-f','lavfi','-i',filter,...args,out(file)])
}
;(async()=>{
 const pdf=await PDFDocument.create()
 for(let i=1;i<=3;i++)pdf.addPage([400,500]).drawText('Fieldwork / TEST    '+i,{x:40,y:400})
 fs.writeFileSync(out('Reference.pdf'),await pdf.save())
 const d=new docx.Document({sections:[{children:['Observation notes','Second paragraph: fictional interview.','Third paragraph.'].map(text=>new docx.Paragraph({text}))}]})
 fs.writeFileSync(out('Interview.docx'),await docx.Packer.toBuffer(d))
 const book=XLSX.utils.book_new()
 for(let i=1;i<=2;i++)XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Session','Readers','Departures'],['Sample A',7,2],['Sample B',5,null],['Sample C',0,1]]),'Observation '+i)
 fs.writeFileSync(out('Counts.xlsx'),XLSX.write(book,{type:'buffer',bookType:'xlsx'}))
 fs.writeFileSync(out('Notes.md'),'Field record\nSecond observation\nThird line.')
 fs.writeFileSync(out('Times.csv'),'Period,Times,Note\nMorning,0,"Embedded,comma"\nNoon,,"Two lines\nNote"')
 fixture('sine=frequency=440:duration=5','Audio.wav')
 fixture('testsrc2=size=320x240:rate=12:duration=5','Video.mp4','-c:v','libx264','-pix_fmt','yuv420p')
 fixture('color=c=teal:size=240x160','Photo.png','-frames:v','1')
})()
