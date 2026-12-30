'use strict'
let interopTab='zotero',zoteroState={info:null,preview:null,selected:new Set(),collection:''},obsidianState={dir:'',lastSync:null}

const CARD_TYPES={
 research:[
  ['concept_card','Concept card','概念与谱系卡'],
  ['argument_card','Argument & counterexample','论点与反证卡'],
  ['method_card','Method & baseline','方法与口径卡'],
  ['evidence_card','Original-page evidence','原页证据卡']
 ],
 teaching:[
  ['course_outline_card','Course outline','课程大纲卡'],
  ['syllabus_unit_card','Weekly unit','周次教学单元卡'],
  ['practice_rubric_card','Practice & rubric','实践与评分标准卡'],
  ['archive_checklist_card','Archival checklist','课程归档核查卡']
 ]
}

function interopModal(tab=interopTab){
 interopTab=tab
 const tabs=[
  ['zotero','Database','Zotero',bi('Zotero','Zotero 协同')],
  ['obsidian','FolderSync','Obsidian',bi('Obsidian','Obsidian 互通')],
  ['cards','Layers','Cards',bi('Compiled cards','受控编译卡')]
 ]
 show(bi('Data Interop & Compiled Cards','数据互通与受控编译卡'),
  '<div class="interopTabs" role="tablist">'+tabs.map(([id,ic,_,label])=>'<button type="button" role="tab" aria-selected="'+(interopTab===id)+'" data-a="interopTab:'+id+'" class="'+(interopTab===id?'selected':'')+'">'+ico(ic,16)+'<span>'+esc(label)+'</span></button>').join('')+'</div>'+
  '<div id="interopBody" class="interopBody"></div>','large')
 renderInteropBody()
}

function renderInteropBody(){
 const box=$('#interopBody')
 if(!box)return
 if(interopTab==='zotero')renderZoteroTab(box)
 else if(interopTab==='obsidian')renderObsidianTab(box)
 else renderCardsTab(box)
}

function renderZoteroTab(box){
 const info=zoteroState.info,prev=zoteroState.preview
 const foundBadge=info?(info.found?'<span class="v17Badge ok">'+bi('Read-only ready','只读就绪')+'</span>':'<span class="v17Badge warn">'+bi('Not detected','未检测到库')+'</span>'):''
 const apiBadge=info?(info.desktopApiOnline?'<span class="v17Badge ok">Desktop :23119</span>':'<span class="v17Badge">'+bi('Desktop offline (SQLite RO)','桌面端离线（走只读 SQLite）')+'</span>'):''
 let html='<section class="interopPane"><div class="row"><h3>'+bi('Local Zotero Bridge (Strict Read-Only)','本地 Zotero 只读桥接')+'</h3>'+foundBadge+apiBadge+'</div>'+
  '<p class="interopHint">'+bi('ConField opens zotero.sqlite strictly with ?mode=ro and PRAGMA query_only=ON. External PDFs are linked on demand without copying gigabytes of files.','闻见严格以 ?mode=ro 与 PRAGMA query_only=ON 只读访问本地 Zotero；PDF 默认外链读取，按需再固定副本。')+'</p>'+
  '<div class="row">'+btn('zoteroDiscover',bi('Detect Zotero','自动探测 Zotero'),'RefreshCw','primary')+btn('zoteroChooseDir',bi('Choose data folder','选择 Zotero 数据目录'),'FolderOpen')+btn('zoteroPull',bi('Load preview','读取题录预览'),'Download')+btn('zoteroOutbox',bi('Export Outbox','导出回写暂存箱'),'Upload')+'</div>'
 if(info?.dataDir)html+='<div class="interopMeta"><small>'+bi('Library path: ','库路径：')+esc(info.dataDir)+' ('+esc(info.source||'')+')</small></div>'
 if(prev){
  const cols=prev.collections||[]
  const recs=prev.records||[]
  const colSel='<label class="inlineSel">'+bi('Collection','分类')+'<select id="zotColFilter"><option value="">'+bi('All collections','全部分类')+' ('+prev.totalItems+')</option>'+cols.map(c=>'<option value="'+esc(c.name)+'" '+(zoteroState.collection===c.name?'selected':'')+'>'+esc(c.name)+'</option>').join('')+'</select></label>'
  html+='<div class="row interopBar">'+colSel+'<span class="grow"></span><small class="num">'+bi('Showing ','当前显示 ')+recs.length+' / '+prev.totalItems+'</small>'+btn('zoteroCommit',bi('Import selected ('+zoteroState.selected.size+')','导入已选（'+zoteroState.selected.size+'）'),'Check','primary')+'</div>'
  html+='<div class="interopList">'+(recs.length?recs.map(r=>{
   const checked=zoteroState.selected.has(r.remoteKey)
   const dup=findExistingZoteroEntry(r)
   const pdfCount=(r.files||[]).length
   return '<label class="interopRow"><input type="checkbox" data-zkey="'+esc(r.remoteKey)+'" '+(checked?'checked':'')+'><span><b>'+esc(r.title)+'</b><small>'+esc([r.citekey?'@'+r.citekey:'',r.csl?.DOI?'DOI:'+r.csl.DOI:'',pdfCount?pdfCount+' PDF':bi('Metadata only','仅题录'),dup?bi('Already in library (will update)','库中已有（将增量更新）'):bi('New','新增')].filter(Boolean).join(' · '))+'</small></span>'+btn('openZotero:'+r.remoteKey,bi('Open','定位'),'ExternalLink')+'</label>'
  }).join(''):'<p>'+bi('No records matched this collection.','当前分类下无题录。')+'</p>')+'</div>'
 }
 html+='</section>'
 box.innerHTML=html
 if($('#zotColFilter'))$('#zotColFilter').onchange=e=>{zoteroState.collection=e.target.value;actions.zoteroPull()}
 for(const cb of box.querySelectorAll('input[data-zkey]')){
  cb.onchange=e=>{
   const k=e.target.dataset.zkey
   if(e.target.checked)zoteroState.selected.add(k);else zoteroState.selected.delete(k)
   const b=$('[data-a=zoteroCommit] span')
   if(b)b.textContent=bi('Import selected ('+zoteroState.selected.size+')','导入已选（'+zoteroState.selected.size+'）')
  }
 }
}

function findExistingZoteroEntry(rec){
 const bindings=state.externalBindings||[]
 const b=bindings.find(x=>x.provider==='zotero'&&x.remote_key===rec.remoteKey)
 if(b)return getEntry(b.entry_id)
 const doi=(rec.csl?.DOI||'').toLowerCase()
 if(doi){
  const byDoi=state.entries.find(e=>(e.csl?.DOI||'').toLowerCase()===doi)
  if(byDoi)return byDoi
 }
 return null
}

function renderObsidianTab(box){
 const res=obsidianState.lastSync
 let html='<section class="interopPane"><h3>'+bi('Obsidian Dedicated Subfolder Sync','Obsidian 专用子目录双向同步')+'</h3>'+
  '<p class="interopHint">'+bi('Select a dedicated subfolder inside your vault (e.g. ConField-Sync). Vault roots (.obsidian) and hub-managed folders (00 导航..60 讨论与文献) are strictly blocked to prevent collisions.','请选择库内专用子目录（如 ConField-Sync）。程序自动拦截库根目录（含 .obsidian）及同步引擎托管目录（00 导航至 60 讨论与文献），杜绝文件冲撞。')+'</p>'+
  '<div class="row">'+btn('obsidianChooseDir',bi('Choose sync subfolder','选择专用同步子目录'),'FolderOpen')+btn('obsidianDryRun',bi('Preview diff (dry-run)','预览差异（只读演练）'),'ScanSearch')+btn('obsidianApply',bi('Sync now','执行双向同步'),'FolderSync','primary')+'</div>'
 if(obsidianState.dir)html+='<div class="interopMeta"><small>'+bi('Sync folder: ','同步子目录：')+esc(obsidianState.dir)+'</small></div>'
 if(res){
  html+='<div class="interopStats"><span>'+bi('Pushed','推送')+': <b class="num">'+res.pushed+'</b></span><span>'+bi('Pulled','拉回')+': <b class="num">'+res.pulled+'</b></span><span>'+bi('Unchanged','无变化')+': <b class="num">'+res.unchanged+'</b></span><span>'+bi('Conflicts','冲突')+': <b class="num">'+(res.conflicts?.length||0)+'</b></span></div>'
  if(res.brokenLinks?.length){
   html+='<div class="interopWarn"><b>'+bi('Broken [[CARD_ID]] links detected','检测到断裂的 [[CARD_ID]] 引用')+' ('+res.brokenLinks.length+')</b><ul>'+res.brokenLinks.map(x=>'<li>'+esc(x.card_id)+' → [['+esc(x.missing)+']]</li>').join('')+'</ul></div>'
  }
  if(res.conflicts?.length){
   html+='<h4>'+bi('3-Way Sync Conflicts (no silent overwrite)','三方同步冲突（绝不静默覆盖）')+'</h4>'+res.conflicts.map((c,i)=>
    '<div class="conflictBox"><div class="row"><b>'+esc(c.title)+'</b><small>'+esc(c.filename)+'</small></div>'+
    '<div class="conflictCols"><div><small>'+bi('ConField local','闻见本地')+'</small><pre>'+esc(c.localBody.slice(0,400))+'</pre></div><div><small>'+bi('Obsidian disk','Obsidian 磁盘')+'</small><pre>'+esc(c.diskBody.slice(0,400))+'</pre></div></div>'+
    '<div class="row">'+btn('resolveConflict:'+i+':local',bi('Keep ConField','保留闻见版本'),'Check')+btn('resolveConflict:'+i+':disk',bi('Accept Obsidian','采用 Obsidian 版本'),'Download')+'</div></div>'
   ).join('')
  }
 }
 html+='</section>'
 box.innerHTML=html
}

function renderCardsTab(box){
 const cards=state.compiledCards||[]
 let html='<section class="interopPane"><div class="row"><h3>'+bi('Controlled Compiled Cards','受控编译知识卡')+'</h3><span class="grow"></span>'+btn('checkDrift',bi('Check source drift','核查源材料漂移'),'ScanSearch')+btn('newCard',bi('New compiled card','新建编译知识卡'),'Plus','primary')+'</div>'+
  '<p class="interopHint">'+bi('Compiled cards require human verification (draft → verified) and explicitly separate local working notes from formal administrative/academic status.','受控编译卡实行人工审定门禁（draft → verified），严格区分个人工作草稿与正式外部/行政状态。')+'</p>'+
  '<div id="driftBanner"></div><div class="interopList">'+(cards.length?cards.map(c=>
   '<div class="interopRow cardRow"><span><b>'+esc(c.title)+'</b><small>'+esc([c.card_id,c.domain==='teaching'?bi('Teaching','教学'):bi('Research','科研'),c.card_type,c.status,c.verification_tier,c.formal_state_boundary].join(' · '))+'</small></span>'+
   btn('editCard:'+c.card_id,bi('Edit','编辑'),'Pencil')+icon('deleteCard:'+c.card_id,'Trash2',bi('Delete','删除'))+'</div>'
  ).join(''):'<p>'+bi('No compiled cards yet. Create one to crystallize verified concepts, arguments, or course checklists.','尚无编译知识卡。点击右上角新建概念、论点或课程归档核查卡。')+'</p>')+'</div></section>'
 box.innerHTML=html
}

function openCardEditor(existing){
 const c=existing||{card_id:'CARD-'+Date.now().toString(36).toUpperCase(),domain:'research',card_type:'concept_card',title:'',status:'draft',verification_tier:'T2',formal_state_boundary:'personal_working_note',body_md:'',source_refs:[]}
 const types=[...CARD_TYPES.research,...CARD_TYPES.teaching]
 show(existing?bi('Edit compiled card','编辑受控编译卡'):bi('New compiled card','新建受控编译卡'),
  '<section class="cardForm">'+
  field('cardId',bi('Card ID','卡片编号'),c.card_id,64)+
  field('cardTitle',bi('Title','卡片标题'),c.title,180)+
  '<div class="row">'+
  selectField('cardDomain',bi('Domain','归属域'),{research:bi('Research','科研'),teaching:bi('Teaching','教学')},c.domain)+
  selectField('cardType',bi('Card type','卡片类型'),Object.fromEntries(types.map(([k,en,zh])=>[k,bi(en,zh)])),c.card_type)+
  selectField('cardStatus',bi('Review status','审定状态'),{draft:bi('Draft (unverified)','草稿（待人工核验）'),verified:bi('Verified','已人工审定')},c.status)+
  selectField('cardTier',bi('Evidence tier','证据层级'),{T1:'T1',T2:'T2',T3:'T3',T4:'T4',T5:'T5'},c.verification_tier)+
  '</div>'+
  selectField('cardBoundary',bi('Formal state boundary','双态边界声明'),{
   personal_working_note:bi('Personal working note (not official)','个人工作稿（非正式签发）'),
   draft_for_review:bi('Draft awaiting review','待审阅草稿'),
   verified_against_original:bi('Verified against original page','已回原文核页')
  },c.formal_state_boundary)+
  '<label>'+bi('Body (Markdown, supports [[CARD_ID]])','正文（Markdown，支持 [[CARD_ID]] 互链）')+'<textarea id="cardBody" rows="7" maxlength="120000">'+esc(c.body_md)+'</textarea></label>'+
  '</section><footer>'+btn('openInterop:cards',bi('Back','返回'),'ArrowLeft')+btn('saveCard',bi('Save card','保存知识卡'),'Check','primary')+'</footer>','large')
}

function collectObsidianItems(){
 const notes=state.entries.filter(e=>!e.archived).map(e=>{
  const zb=(state.externalBindings||[]).find(b=>b.provider==='zotero'&&b.entry_id===e.id)
  return {id:e.id,kind:e.kind,title:e.title,body:e.body||'',tags:e.tags||'',citekey:zb?.citekey||'',zotero_key:zb?.remote_key||'',doi:e.csl?.DOI||'',updated:e.updated||Date.now()}
 })
 const cards=(state.compiledCards||[]).map(c=>({...c}))
 return [...cards,...notes]
}

Object.assign(actions,{
 openInterop(tab='zotero'){interopModal(tab)},
 interopTab(tab){interopModal(tab)},
 async zoteroDiscover(){
  zoteroState.info=await call('zoteroDiscover')
  renderInteropBody()
  say(zoteroState.info.found?bi('Zotero library detected','已探测到本地 Zotero 库'):bi('Zotero library not found','未自动找到 Zotero 库，请手动选择目录'))
 },
 async zoteroChooseDir(){
  const res=await call('zoteroChooseDir')
  if(!res)return
  zoteroState.info=res
  renderInteropBody()
 },
 async zoteroPull(){
  if(!zoteroState.info)zoteroState.info=await call('zoteroDiscover')
  if(!zoteroState.info?.found)throw Error(bi('Select a valid Zotero data folder first.','请先选择有效的 Zotero 数据目录。'))
  zoteroState.preview=await call('zoteroPullPreview',{dataDir:zoteroState.info.dataDir,baseAttachmentPath:zoteroState.info.baseAttachmentPath||'',collection:zoteroState.collection,limit:500})
  zoteroState.selected=new Set((zoteroState.preview.records||[]).slice(0,20).map(r=>r.remoteKey))
  renderInteropBody()
 },
 async zoteroCommit(){
  const recs=(zoteroState.preview?.records||[]).filter(r=>zoteroState.selected.has(r.remoteKey))
  if(!recs.length)throw Error(bi('Select at least one Zotero record.','请至少勾选一条 Zotero 题录。'))
  const upEntries=[],upBindings=[]
  state.externalBindings??=[]
  for(const r of recs){
   const existing=findExistingZoteroEntry(r)
   const id=existing?.id||uid()
   const files=existing?[...existing.files]:[]
   for(const a of r.files||[]){
    if(files.some(f=>f.zotero_key===a.zoteroAttachmentKey))continue
    files.push({id:a.id||uid()+'.pdf',name:a.name,kind:'pdf',size:a.size||0,digest:'ext-'+a.zoteroAttachmentKey,storage_mode:'external_zotero',external_path:a.externalPath,zotero_key:a.zoteroAttachmentKey,status:bi('External Zotero PDF (read-only link)','Zotero 外链 PDF（只读链接）')})
   }
   const entry=prepare({
    ...(existing||{}),
    id,kind:'reference',title:r.title,folder:existing?.folder||r.folder||'',
    tags:existing?.tags||r.tags||'',related:existing?.related||'',
    body:existing?.body||'',csl:{...(r.csl||{}),id},files,updated:Date.now()
   })
   upEntries.push(entry)
   const idx=state.entries.findIndex(x=>x.id===id)
   if(idx<0)state.entries.unshift(entry);else state.entries[idx]=entry
   const bind={id:uid(),entry_id:id,provider:'zotero',library_id:r.libraryId||'user:1',remote_key:r.remoteKey,citekey:r.citekey||'',remote_version:r.remoteVersion||0,local_hash:'',remote_hash:'',base_hash:'',sync_state:'synced',synced_at:Date.now()}
   upBindings.push(bind)
   const bIdx=state.externalBindings.findIndex(x=>x.provider==='zotero'&&x.remote_key===r.remoteKey)
   if(bIdx<0)state.externalBindings.unshift(bind);else state.externalBindings[bIdx]=bind
  }
  await call('upsertEntries',{entries:upEntries})
  await call('upsertExternalBindings',{bindings:upBindings})
  say(bi('Imported '+upEntries.length+' Zotero records','已增量导入 '+upEntries.length+' 条 Zotero 题录'))
  renderInteropBody()
 },
 async zoteroOutbox(){
  const refs=state.entries.filter(e=>!e.archived&&e.csl).slice(0,200).map(e=>({title:e.title,csl:e.csl,tags:e.tags}))
  if(!refs.length)throw Error(bi('No references available to export.','当前知识库暂无可导出的文献题录。'))
  const res=await call('zoteroExportOutbox',{records:refs,format:'csljson'})
  say(bi('Exported '+res.count+' records to Zotero-Outbox','已导出 '+res.count+' 条题录至 Zotero-Outbox'))
 },
 async openZotero(zkey){
  await call('openExternalLink',{url:'zotero://select/library/items/'+encodeURIComponent(zkey)})
 },
 async openObsidian(file){
  await call('openExternalLink',{url:'obsidian://open?file='+encodeURIComponent(file)})
 },
 async pinExternalPDF(entryId,attId){
  const e=getEntry(entryId),f=e?.files.find(x=>x.id===attId)
  if(!e||!f?.external_path)throw Error(bi('External PDF path unavailable.','外链 PDF 路径不可用。'))
  const pinned=await call('pinAttachment',{project:e.id,externalPath:f.external_path})
  Object.assign(f,pinned,{storage_mode:'managed',status:bi('Pinned local copy','已固定为本地工作区副本')})
  delete f.external_path
  e.updated=Date.now()
  await call('upsertEntries',{entries:[e]})
  say(bi('PDF pinned into local workspace','PDF 已固定至本地工作区副本'))
  if($('#detail15'))detailEntry(e)
 },
 async obsidianChooseDir(){
  const res=await call('obsidianChooseDir')
  if(!res)return
  obsidianState.dir=res.dir
  renderInteropBody()
 },
 async obsidianDryRun(){await runObsidianSync(true)},
 async obsidianApply(){await runObsidianSync(false)},
 async resolveConflict(idx,side){
  const c=obsidianState.lastSync?.conflicts?.[+idx]
  if(!c)return
  if(side==='disk'){
   if(c.isCard){
    const card=(state.compiledCards||[]).find(x=>x.card_id===c.id)
    if(card){card.body_md=c.diskBody;card.updated_at=Date.now();await call('upsertCompiledCard',{card})}
   }else{
    const e=getEntry(c.id)
    if(e){e.body=c.diskBody;e.updated=Date.now();await call('upsertEntries',{entries:[e]})}
   }
  }
  obsidianState.lastSync.conflicts.splice(+idx,1)
  await runObsidianSync(false)
 },
 newCard(){openCardEditor(null)},
 editCard(id){openCardEditor((state.compiledCards||[]).find(x=>x.card_id===id))},
 async saveCard(){
  const cardId=$('#cardId').value.trim(),title=$('#cardTitle').value.trim()
  if(!cardId||!title)throw Error(bi('Enter card ID and title.','请填写卡片编号与标题。'))
  const card={card_id:cardId,domain:$('#cardDomain').value,card_type:$('#cardType').value,title,status:$('#cardStatus').value,verification_tier:$('#cardTier').value,formal_state_boundary:$('#cardBoundary').value,body_md:$('#cardBody').value,source_refs:[],updated_at:Date.now()}
  await call('upsertCompiledCard',{card})
  state.compiledCards??=[]
  const i=state.compiledCards.findIndex(x=>x.card_id===cardId)
  if(i<0)state.compiledCards.unshift(card);else state.compiledCards[i]=card
  interopModal('cards')
  say(bi('Compiled card saved','受控编译卡已保存'))
 },
 async deleteCard(id){
  await call('deleteCompiledCard',{card_id:id})
  state.compiledCards=(state.compiledCards||[]).filter(x=>x.card_id!==id)
  renderInteropBody()
  say(bi('Compiled card deleted','受控编译卡已删除'))
 },
 async checkDrift(){
  const drifted=await call('checkCardDrift')
  const banner=$('#driftBanner')
  if(!banner)return
  banner.innerHTML=drifted.length?'<div class="interopWarn"><b>'+bi('Source drift detected','检测到源材料已变更')+' ('+drifted.length+')</b><ul>'+drifted.map(d=>'<li>'+esc(d.title)+' ('+esc(d.card_id)+')</li>').join('')+'</ul></div>':'<div class="interopOk">'+bi('All compiled cards match their source snapshots.','全部编译知识卡与源材料指纹一致。')+'</div>'
 }
})

async function runObsidianSync(dryRun){
 const items=collectObsidianItems()
 const res=await call('obsidianSync',{dir:obsidianState.dir||'',items,dryRun})
 obsidianState.dir=res.dir
 obsidianState.lastSync=res
 if(!dryRun&&res.updatesToLocal?.length){
  const entryUpdates=[]
  for(const u of res.updatesToLocal){
   if(u.isCard){
    const c=(state.compiledCards||[]).find(x=>x.card_id===u.id)
    if(c){c.body_md=u.body;c.title=u.title;c.updated_at=Date.now();await call('upsertCompiledCard',{card:c})}
   }else{
    const e=getEntry(u.id)
    if(e){e.body=u.body;e.title=u.title;e.updated=Date.now();entryUpdates.push(e)}
   }
  }
  if(entryUpdates.length)await call('upsertEntries',{entries:entryUpdates})
 }
 if(!dryRun&&res.updatedBindings?.length){
  state.externalBindings??=[]
  for(const b of res.updatedBindings){
   const idx=state.externalBindings.findIndex(x=>x.provider==='obsidian'&&x.entry_id===b.entry_id)
   if(idx<0)state.externalBindings.unshift(b);else state.externalBindings[idx]=b
  }
 }
 renderInteropBody()
 say(dryRun?bi('Dry-run preview ready','同步差异预览已生成'):bi('Obsidian sync complete','Obsidian 子目录同步完成'))
}
