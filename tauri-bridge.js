'use strict';
// Dual-runtime bridge: activates under Tauri v2 (macOS & Windows) or Playwright Rust-mode QA.
(function(){
 const invokeRaw=()=>window.__CONFIELD_RUST_MOCK__||(window.__TAURI_INTERNALS__?(cmd,args)=>window.__TAURI_INTERNALS__.invoke(cmd,args):null)
 if(!invokeRaw())return

 const pdfCache=new Map()
 let mediaUrl=null

 function b64ToBytes(b64){
  const bin=atob(b64),out=new Uint8Array(bin.length)
  for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i)
  return out
 }

 async function openPdfDoc(cacheKey,b64){
  if(pdfCache.has(cacheKey))return pdfCache.get(cacheKey)
  if(!window.pdfjsLib)throw Error('PDF.js engine unavailable')
  const task=window.pdfjsLib.getDocument({data:b64ToBytes(b64),useSystemFonts:true,isEvalSupported:false})
  const doc=await task.promise
  if(pdfCache.size>=3){
   const oldest=pdfCache.keys().next().value
   try{pdfCache.get(oldest)?.destroy?.()}catch{}
   pdfCache.delete(oldest)
  }
  pdfCache.set(cacheKey,doc)
  return doc
 }

 async function renderPdfPage(cacheKey,b64,pageNum){
  const doc=await openPdfDoc(cacheKey,b64)
  const p=Math.max(1,Math.min(Number(pageNum)||1,doc.numPages))
  const page=await doc.getPage(p)
  const baseVp=page.getViewport({scale:1})
  const scale=Math.min(2.2,Math.max(1,1550/Math.max(baseVp.width,1)))
  const vp=page.getViewport({scale})
  const canvas=document.createElement('canvas')
  canvas.width=Math.round(vp.width)
  canvas.height=Math.round(vp.height)
  const ctx=canvas.getContext('2d',{alpha:false})
  ctx.fillStyle='#ffffff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  await page.render({canvasContext:ctx,viewport:vp}).promise
  const dataUrl=canvas.toDataURL('image/jpeg',0.9)
  const tc=await page.getTextContent()
  const text=tc.items.map(i=>i.str||'').join(' ').replace(/\s+/g,' ').trim().slice(0,150000)
  return {data:dataUrl.slice(dataUrl.indexOf(',')+1),total:doc.numPages,text}
 }

 function stopRustMedia(){
  const panel=document.getElementById('rustMediaPanel')
  if(panel){
   const el=panel.querySelector('video,audio')
   try{el?.pause()}catch{}
   panel.remove()
  }
  if(mediaUrl){try{URL.revokeObjectURL(mediaUrl)}catch{};mediaUrl=null}
 }

 function showRustMedia(kind,mime,b64,startTime){
  stopRustMedia()
  const blob=new Blob([b64ToBytes(b64)],{type:mime||'application/octet-stream'})
  mediaUrl=URL.createObjectURL(blob)
  const panel=document.createElement('div')
  panel.id='rustMediaPanel'
  panel.className='rustMediaPanel'
  panel.setAttribute('role','region')
  panel.setAttribute('aria-label',typeof tr==='function'?tr(kind==='video'?'Video':'Audio'):'Media')
  const title=typeof tr==='function'?tr(kind==='video'?'Video':'Audio'):'Media'
  const stampLabel=typeof tr==='function'?tr('Use Current Time'):'Use Current Time'
  const closeLabel=typeof tr==='function'?tr('Close'):'Close'
  const tag=kind==='video'?'video':'audio'
  panel.innerHTML='<div class="row rustMediaHead"><strong>ConField · '+title+'</strong><span class="grow"></span><button type="button" id="rustMediaClose" aria-label="'+closeLabel+'">×</button></div>'+
   '<'+tag+' id="rustMediaEl" controls preload="metadata"></'+tag+'>'+
   '<div class="row"><button type="button" id="rustMediaStamp" class="primary">'+stampLabel+'</button></div>'
  const host=(document.getElementById('modal')?.open)?document.getElementById('modal'):document.body
  host.appendChild(panel)
  const el=document.getElementById('rustMediaEl')
  el.src=mediaUrl
  el.addEventListener('loadedmetadata',()=>{if(Number.isFinite(startTime)&&startTime>0)try{el.currentTime=startTime}catch{}},{once:true})
  document.getElementById('rustMediaClose').onclick=()=>stopRustMedia()
  document.getElementById('rustMediaStamp').onclick=()=>{
   try{el.pause()}catch{}
   const sec=Number.isFinite(el.currentTime)?el.currentTime:(Number(startTime)||0)
   if(typeof window.mediaStamp==='function')window.mediaStamp(sec)
   stopRustMedia()
  }
 }

 window.confieldCall=async function(op,data={}){
  const inv=invokeRaw()
  if(op==='stop'){stopRustMedia();return true}
  if(op==='play'){
   const res=await inv('desk',{payload:{op:'readMedia',...data}})
   showRustMedia(res.kind,res.mime,res.data,Number(data.time)||0)
   return true
  }
  if(op==='indexPdf'){
   const res=await inv('desk',{payload:{op:'readPdfBytes',...data}})
   const key='idx:'+(data.project||'')+':'+(data.id||'')+':'+(data.externalPath||'')
   const doc=await openPdfDoc(key,res.pdfBase64)
   const limit=Math.min(doc.numPages,1500)
   const pages=[]
   let totalBytes=0
   for(let i=1;i<=limit;i++){
    const pg=await doc.getPage(i)
    const tc=await pg.getTextContent()
    const t=tc.items.map(x=>x.str||'').join(' ').replace(/\u0000/g,'').trim()
    totalBytes+=t.length
    if(totalBytes>32000000)break
    pages.push(t)
   }
   return await inv('desk',{payload:{op:'storeIndexPages',project:data.project,id:data.id,pages,total:doc.numPages}})
  }
  const res=await inv('desk',{payload:{op,...data}})
  if(op==='preview'&&res&&res.kind==='pdf'&&res.pdfBase64){
   const key='prev:'+(data.project||'')+':'+(data.id||'')+':'+(data.externalPath||'')
   return await renderPdfPage(key,res.pdfBase64,data.page||1)
  }
  return res
 }
})();
