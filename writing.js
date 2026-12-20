const Delta=Quill.import('delta'), InlineObject=Quill.import('blots/embed')
let editor,caret={index:0,length:0},syncing=false,paperScroll=0,restoreTo=0
class CiteObject extends InlineObject{
 static blotName='source13'
 static tagName='span'
 static className='inline-ref'
 static create(slot){
  const el=super.create(),s=reference(slot)
  el.dataset.slot=slot
  el.setAttribute('role','button');el.setAttribute('tabindex','0')
  el.setAttribute('aria-label',tr('Open source: ')+s.label)
  el.title=s.label
  el.textContent=s.short
  if(!s.valid)el.classList.add('missing')
  return el
 }
 static value(el){return el.dataset.slot}
}
Quill.register(CiteObject)
function asDelta(t){return new Delta().insert(t)}
function plain(ops){return ops.map(o=>typeof o.insert==='string'?o.insert:'\uFFFC').join('').replace(/\n$/,'')}
function linesOf(doc){
 let ln=[],lines=[]
 const flush=(style={})=>{lines.push({spans:ln,style});ln=[]}
 for(const op of doc.ops||asDelta(doc.text+'\n').ops){
  const attr=op.attributes||{}
  if(typeof op.insert!=='string'){ln.push({slot:op.insert.source13});continue}
  const chunks=op.insert.split('\n')
  chunks.forEach((str,i)=>{
   if(i)flush(attr)
   if(str)ln.push({text:str,bold:!!attr.bold,italic:!!attr.italic})
  })
 }
 if(ln.length)flush()
 return lines
}
function toMarkdown(doc,keyFor){
 return linesOf(doc).map(({spans,style:a})=>{
  const prefix=a.header?'#'.repeat(a.header+1)+' ':a.list==='bullet'?'- ':a.list?'1. ':a.blockquote?'> ':''
  return prefix+spans.map(s=>{
   if(s.slot)return keyFor(s.slot)
   const wrap=(s.bold?'**':'')+(s.italic?'*':'')
   return wrap+s.text+wrap
  }).join('')
 }).join('\n')
}
function wordParts(doc,para,run,resolve,notes){
 const {Paragraph,TextRun,FootnoteReferenceRun,HeadingLevel}=docx
 let i=0,n=0
 return linesOf(doc).map(({spans,style:a})=>{
  if(a.list!=='ordered')n=0
  const children=spans.map(s=>{
   if(s.slot){
    const {inline,text}=resolve()
    if(inline)return run(text,22)
    notes[++i]={children:[para([run(' '+text,19)],50)]}
    return new FootnoteReferenceRun(i)
   }
   return new TextRun({text:s.text,bold:s.bold||!!a.header,italics:s.italic,size:a.header?(a.header===1?29:26):23,font:{eastAsia:'SimSun',ascii:'Times New Roman',hAnsi:'Times New Roman'},color:a.header?'1B473D':a.blockquote?'395B55':'18221F'})
  })
  if(a.list==='ordered')children.unshift(run((++n)+'. '))
  return new Paragraph({children,heading:a.header===1?HeadingLevel.HEADING_2:a.header===2?HeadingLevel.HEADING_3:undefined,
   bullet:a.list==='bullet'?{level:0}:undefined,indent:a.blockquote?{left:540,right:320}:undefined,
   spacing:{line:380,after:105,before:a.header?170:0},keepNext:!!a.header,widowControl:true})
 })
}
function editorBar(){
 const tool=(k,i,l)=>icon('fmt:'+k,i,l)
 return '<div class="format13" role="group" aria-label="'+tr('Formatting')+'">'+tool('undo','Undo2',tr('Undo'))+tool('redo','Redo2',tr('Redo'))+
 '<i></i><select id="style13" aria-label="'+tr('Paragraph style')+'"><option value="plain">'+tr('Normal')+'</option><option value="h1">'+tr('Heading 1')+'</option><option value="h2">'+tr('Heading 2')+'</option><option value="quote">'+tr('Block quote')+'</option></select><i></i>'+
 tool('bold','Bold',tr('Bold'))+tool('italic','Italic',tr('Italic'))+tool('bullet','List',tr('Bulleted list'))+tool('ordered','ListOrdered',tr('Numbered list'))+tool('clear','RemoveFormatting',tr('Clear formatting'))+
 '<i></i>'+btn('citation',tr('Insert citation'),'Quote','linkbtn')+'<span class="grow"></span>'+icon('focus','Maximize2',tr('Focus mode'))+'</div>'
}
function toolbarState(){
 const f=editor.getFormat(caret.index,caret.length)
 $('#style13').value=f.header===1?'h1':f.header===2?'h2':f.blockquote?'quote':'plain'
 for(const k of ['bold','italic','ordered','bullet'])$('[data-a="fmt:'+k+'"]').setAttribute('aria-pressed',String(!!f[k]||f.list===k))
 for(const k of ['undo','redo'])$('[data-a="fmt:'+k+'"]').disabled=!editor.history.stack[k].length
}
function place(i,l=0,scroll=true){
 i=Math.max(0,Math.min(i,editor.getLength()-1))
 l=Math.max(0,Math.min(l,editor.getLength()-1-i))
 caret={index:i,length:l}
 editor.focus({preventScroll:true});editor.setSelection(i,l,'silent')
 if(scroll)editor.scrollSelectionIntoView()
 toolbarState()
}
function returnToText(){place(caret.index,caret.length,false)}
function format13(k){
 place(caret.index,caret.length,false)
 if(['undo','redo'].includes(k))editor.history[k]()
 else if(k==='clear'){
  const {index,length}=caret
  if(length)editor.formatText(index,length,{bold:false,italic:false},'user')
  editor.formatLine(index,Math.max(1,length),{header:false,blockquote:false,list:false},'user')
  editor.history.cutoff()
  place(index,length,false)
 }
 else{
  const f=editor.getFormat(caret.index,caret.length)
  if(['bold','italic'].includes(k))editor.format(k,!f[k],'user')
  else if(['ordered','bullet'].includes(k))editor.format('list',f.list===k?false:k,'user')
  else editor.formatLine(caret.index,Math.max(1,caret.length),{header:k==='h1'?1:k==='h2'?2:false,blockquote:k==='quote',list:false},'user')
 }
 toolbarState()
}
function writeAt(text,pos,remove=0){
 const patch=typeof text==='string'?asDelta(text):text
 const edits=new Delta().retain(pos).delete(remove).concat(patch)
 const next=editor.getContents().compose(edits)
 if(plain(next.ops).length>limit)throw Error(tr('This draft exceeds 150,000 characters. Split it before inserting more text.'))
 editor.history.cutoff()
 editor.updateContents(edits,'user');editor.history.cutoff()
 place(pos+patch.length())
}
function insert(text,atEnd=false){
 const end=editor.getLength()-1
 let pos=atEnd?end:Math.min(end,caret.index+caret.length)
 // A reference following the selection belongs to the original sentence.
 while(pos<end&&editor.getContents(pos,1).ops[0]?.insert?.source13)pos++
 const [line,offset]=editor.getLine(pos)
 const style=line.formats()
 let patch=new Delta()
 if(offset)patch.insert('\n',style)
 patch=patch.concat(asDelta(text))
 if(offset<line.length()-1)patch.insert('\n')
 else if(Object.keys(style).length){
  // Insert after the styled newline rather than moving its style onto the new text.
  if(pos<end)return writeAt(asDelta(text+'\n'),pos+1)
  const reset=Object.fromEntries(Object.keys(style).map(k=>[k,null]))
  patch.retain(1,reset)
 }
 writeAt(patch,pos)
}
function freshOutline(){
 const items=[]
 let pos=0
 for(const line of editor.getLines()){
  const a=line.formats()
  if(a.header)items.push({pos,level:a.header,title:line.domNode.textContent})
  pos+=line.length()
 }
 return items
}
function paintMeta(){
 const outline=freshOutline()
 $$('.outline13').forEach(box=>{box.innerHTML=outline.map(k=>'<button data-a="jump:'+k.pos+'" class="level'+k.level+'" title="'+esc(k.title)+'">'+ico('Heading'+k.level,14)+'<span>'+esc(k.title||tr('Untitled heading'))+'</span></button>').join('')||'<div class="caption">'+tr('No headings yet')+'</div>'})
}
let lastClip=null
function buildEditor(){
 editor=new Quill('#prose',{theme:null,formats:['source13','header','bold','italic','blockquote','list'],placeholder:tr('Start with a question, an observation or a claim…'),modules:{toolbar:false,history:{delay:700,maxStack:120,userOnly:true}}})
 const root=editor.root
 root.addEventListener('copy',copySelection,true)
 root.addEventListener('cut',e=>{if(copySelection(e)){editor.deleteText(caret.index,caret.length,'user');place(caret.index)}},true)
 function copySelection(e){
  const s=editor.getSelection()
  if(!s?.length)return false
  const ops=editor.getContents(s.index,s.length).ops
  if(!ops.some(o=>o.insert.source13))return false
  e.preventDefault();e.stopImmediatePropagation()
  const text=ops.map(o=>typeof o.insert==='string'?o.insert:'〔'+reference(o.insert.source13).label+'〕').join('')
  lastClip={token:uid(),project:project.id,text,ops,refs:structuredClone(paper.refs)}
  e.clipboardData.setData('text/plain',text)
  e.clipboardData.setData('application/x-confield',lastClip.token)
  return true
 }
 root.setAttribute('aria-label',tr('Draft body'));root.setAttribute('aria-multiline','true');root.setAttribute('role','textbox');root.spellcheck=false
 root.addEventListener('paste',e=>{
  e.preventDefault();e.stopImmediatePropagation()
  const own=e.clipboardData.getData('application/x-confield')
  const t=e.clipboardData.getData('text/plain').replace(/\r\n?/g,'\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'')
  const clip=lastClip
  if(clip&&t===clip.text&&(!own||own===clip.token)&&clip.project===project.id){
   const patch=new Delta(),refs={}
   for(const op of clip.ops){
    if(typeof op.insert==='string')patch.insert(op.insert,op.attributes)
    else{
     const ref=clip.refs[op.insert.source13]
     if(!ref){fail(tr('Use Insert citation to reconnect the source.'));return}
     const id=uid()
     refs[id]=structuredClone(ref)
     patch.insert({source13:id},op.attributes)
    }
   }
   Object.assign(paper.refs,refs)
   try{writeAt(patch,caret.index,caret.length)}catch(error){
    for(const id of Object.keys(refs))delete paper.refs[id]
    fail(error.message)
   }
   return
  }
  const paste=()=>{if(t)writeAt(t,caret.index,caret.length)}
  if(own||/〔[^〕\n]*·[^〕\n]*〕/.test(t)){
   show(bi('Unlinked citations','引文未关联'),'<section><p>'+bi('These citations cannot be linked automatically. Pasting text alone will not generate a bibliography.','引用无法自动关联。仅粘贴文字不会生成书目，请重新关联出处。')+'</p></section><footer>'+btn('close',bi('Cancel','取消'),'X')+btn('pasteText',bi('Paste text only','仅粘贴文字'),'Clipboard')+'</footer>')
   actions.pasteText=()=>{closeDlg();paste()}
   return
  }
  try{paste()}catch(error){fail(error.message)}
 },true)
 root.addEventListener('drop',e=>{e.preventDefault();e.stopImmediatePropagation()},true)
 const openChip=e=>{
  const el=e.target.closest('.inline-ref')
  if(!el)return
  e.preventDefault()
  const s=reference(el.dataset.slot)
  if(s.entry)locateEntry(s.entry,s.ref,editor.getIndex(Quill.find(el))).catch(e=>fail(e.message))
  else if(s.valid)openSource(s.item.id,s.ref,editor.getIndex(Quill.find(el)))
  else fail(tr('Source not found. Restore an earlier version or remove this citation and insert it again.'))
 }
 root.addEventListener('mousedown',e=>{if(e.target.closest('.inline-ref'))e.preventDefault()})
 root.addEventListener('click',openChip)
 root.addEventListener('keydown',e=>{if(!e.isComposing&&['Enter',' '].includes(e.key)&&e.target.closest('.inline-ref')){e.stopImmediatePropagation();openChip(e)}},true)
 editor.on('editor-change',(type,range)=>{
  if(type==='selection-change'&&range&&!syncing&&!modal.open&&paper){
   caret={index:range.index,length:range.length};toolbarState();selectionTools()
  }
 })
 editor.on('text-change',(delta,prior)=>{
  if(syncing)return
  const ops=editor.getContents().ops,t=plain(ops)
  if(t.length>limit){
   syncing=true;editor.setContents(prior,'silent');editor.history.clear();syncing=false
   fail(tr('Insertion canceled. Split drafts longer than 150,000 characters.'));return
  }
  paper.ops=ops;changed();paintMeta()
  queueMicrotask(()=>{const rng=editor.getSelection();if(rng)caret={index:rng.index,length:rng.length};toolbarState()})
 })
}
function setBody(){
 syncing=true
 editor.setContents({ops:paper.ops},'silent')
 editor.history.clear();editor.blur();syncing=false
 paper.ops=editor.getContents().ops
 caret={index:Math.min(paper.cursor||0,editor.getLength()-1),length:0}
 paintMeta();toolbarState()
}
