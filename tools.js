const aliases={
 compare:'写综述 写文献综述 文献比较 比较文献 文献对照 整理参考文献',counter:'找反证 找反例 否定案例 相反 竞争解释 反向证据',trace:'读书笔记 文献卡 参考资料 阅读卡片',
 archive:'证据 交叉验证 史料比对 互证 田野材料',check:'检查脚注 查引用 检查引文 引用核实 出处校验 文献溯源',review:'审稿意见回复 回复审稿意见 修改说明 返修',proposal:'写项目书 课题 申请书',interview:'访谈问题 提问框架 对话脚本 访谈设计 访谈提纲 采访问题',concept:'指标定义 变量测量 操作定义 概念量化',talk:'做PPT 学术汇报 答辩',survey:'量表 问卷设计 调查表',teaching:'教学 备课'
}
const tasks=()=>[...skills.filter(t=>t.id!=='local'),...project.templates]
function tools(){
 show('研究工具','<section><input type="search" aria-label="搜索工具" id="search" placeholder="找反例、写综述、检查脚注"><div class="row filters">'+btn('filter:all','全部')+btn('filter:fav','收藏')+btn('filter:mine','个人模板')+'</div><div id="results"></div></section><footer>'+btn('template','新建模板','Plus')+'</footer>','large')
 $('#search').oninput=()=>actions.filter('all')
 $('#search').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('#results button')?.click()}}
 actions.filter('all');$('#search').focus()
}
function used(){return [...new Set(refList().map(r=>r.item).filter(Boolean))]}
function task(id){
 const t=tasks().find(x=>x.id===id)
 const selection=editor.getText(caret.index,caret.length).trim()
 const needs=!!['matrix','trace'].includes(t.engine)||t.steps.join('').includes('{材料}')
 const selected=new Set(used().map(i=>i.id))
 const issue=refList().some(r=>!r.valid)
 if(id==='check'){
  show('检查引文','<section><p>'+refList().length+' 处引文，涉及 '+used().length+' 项材料。'+(issue?'请删除失联标记并重新引用。':'仅检查项目内关联，不判断原件是否支持论点。')+'</p>'+refList().map((r,i)=>btn('ref:'+i,r.label,'Quote','wide')).join('')+'</section>')
  return
 }
 const min=t.engine==='matrix'?2:t.engine==='trace'?1:0
 if(min>project.items.length){
  show(t.title,'<section><p>请先添加至少 '+min+' 项材料。</p>'+btn('import','导入材料','Import','primary')+btn('note','写笔记','NotebookPen')+'</section>');return
 }
 show(t.title,'<section><small>本地模板 · 供填写与核对</small>'+
 (selection?'<label class="row"><input type="checkbox" id="scope" checked>使用选中文字</label>':'')+
 (needs&&project.items.length?'<details '+(selected.size<min?'open':'')+'><summary>选择材料</summary>'+project.items.map(i=>'<label class="row"><input class="pick" type="checkbox" value="'+i.id+'" '+(selected.has(i.id)?'checked':'')+'>'+esc(i.code+' · '+i.name)+'</label>').join('')+'</details>':'')+
 '<div id="parts"></div></section><footer>'+btn('allParts','全不选')+'<span id="chosen" role="status"></span><span class="grow"></span>'+btn('put:end','放到文末','ArrowDownToLine')+btn('put:here',caret.length?'插入选区后':'插入光标处','TextCursorInput','primary')+'</footer>','large')
 const update=()=>{
  const picked=$$('.pick:checked').map(b=>project.items.find(i=>i.id===b.value))
  const q=($('#scope')?.checked?selection:paper.question)||'（待填写）'
  const lines=picked.length<min?[]:t.engine==='matrix'?['并读问题：'+q,...picked.map(i=>i.code+' · '+types[i.kind][0]+'\n观察对象、证据和原文位置：\n这份材料有哪些解释限度？'),'哪些分歧还需要其他材料来辨别？']:
   t.engine==='trace'?picked.map(i=>i.code+' · '+types[i.kind][0]+'\n原文位置：\n关键段落与上下文：\n拟采用的解释：'):
   t.steps.map(v=>v.replace(/\{问题\}|\{材料\}/g,m=>m==='{问题}'?q:picked.map(i=>i.code).join('、')||'（待填写）'))
  $('#parts').innerHTML=lines.map((t,j)=>'<label class="part"><input type="checkbox" checked value="'+j+'"><span>'+esc(t)+'</span></label>').join('')||'<p>请在上方选择至少 '+min+' 项材料。</p>'
  const count=()=>{
   const n=$$('#parts input:checked').length
   $('#chosen').textContent='已选 '+n+' / '+lines.length
   $('[data-a=allParts] span').textContent=n===lines.length?'全不选':'全选'
   $$('[data-a^="put:"]').forEach(b=>b.disabled=!n)
  }
  actions.allParts=()=>{const flag=$$('#parts input:checked').length!==lines.length;$$('#parts input').forEach(b=>b.checked=flag);count()}
  actions.put=k=>{
   const text=$$('#parts input:checked').map(b=>lines[+b.value]).join('\n\n')
   if(text.length+editor.getLength()+2>limit)throw Error('请减少选中段落后重试。')
   closeDlg();insert(text,k==='end')
  }
  $('#parts').onchange=count;count()
 }
 $$('.pick,#scope').forEach(b=>b.onchange=update);update()
}
function base64(text){
 let output='',bytes=new TextEncoder().encode(text)
 for(let i=0;i<bytes.length;i+=16384)output+=String.fromCharCode(...bytes.subarray(i,i+16384))
 return btoa(output)
}
async function makeBody(ext){
 const list=refList()
 if(list.some(r=>!r.valid))throw Error('存在失联引文，请先检查引文并修复。')
 const files=used().filter(i=>i.size).map(({code,id,digest})=>({code,id,digest}))
 if(files.length){
  const invalid=await call('verify',{project:project.id,files})
  if(invalid.length)throw Error('以下副本缺失或已更改：'+invalid.join('、')+'。请恢复原副本，或重新导入并替换引文。')
 }
 const title=paper.title||'未命名文稿'
 const foot=r=>r.label
 if(ext==='md'){
  const notes=[]
  const body=toMarkdown(paper,k=>notes.push(foot(reference(k))))
  return base64('# '+title+'\n\n'+body+'\n\n'+notes.map((n,i)=>'[^'+(i+1)+']: '+n).join('\n'))
 }
 const {Document,Paragraph,TextRun,Packer,HeadingLevel}=docx
 const para=children=>new Paragraph({children,spacing:{after:90}})
 const run=(text,size=22)=>new TextRun({text,size,font:{eastAsia:'宋体',ascii:'Times New Roman'}})
 const footnotes={}
 const children=[new Paragraph({heading:HeadingLevel.TITLE,children:[run(title,34)]}),...wordParts(paper,reference,para,run,foot,footnotes)]
 return Packer.toBase64String(new Document({creator:'闻见 ConField',title,footnotes,sections:[{children}]}))
}
Object.assign(actions,{
 tools,task,audit:()=>task('check'),
 filter(g){
  const q=$('#search').value.replace(/^(请|帮我|我想|做|一下)+|[，。？！\s]/g,'').toLowerCase()
  const rows=tasks().filter(t=>(g==='all'||(g==='mine'?t.personal:project.favorites.includes(t.id)))&&[t.title,t.desc,aliases[t.id]].join(' ').toLowerCase().includes(q))
  $$('.filters button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.a==='filter:'+g))
  $('#results').innerHTML=rows.map(t=>'<div class="row tool">'+btn('task:'+t.id,t.title,t.icon)+icon('star:'+t.id,project.favorites.includes(t.id)?'BookmarkCheck':'Bookmark',project.favorites.includes(t.id)?'取消收藏':'收藏工具')+'</div>').join('')||'<p>暂无匹配工具，请换个关键词或查看全部。</p>'
 },
 star(id){
  const list=project.favorites
  if(list.includes(id))list.splice(list.indexOf(id),1);else list.push(id)
  changed();actions.filter($('.filters [aria-pressed=true]').dataset.a.split(':')[1])
  $('[data-a="star:'+id+'"]')?.focus()
 },
 template(){
  show('新建个人模板','<section>'+field('templateName','模板名称')+'<label>模板内容<textarea id="steps" rows="8" maxlength="6000">待分析的问题：{问题}\n\n材料编号：{材料}\n\n哪些信息还需要核对？</textarea></label></section><footer>'+btn('saveTemplate','保存模板','Check','primary')+'</footer>')
 },
 saveTemplate(){
  const title=$('#templateName').value.trim(),text=$('#steps').value.trim()
  if(!title||!text)throw Error('请填写名称和内容。')
  project.templates.push({id:uid(),title,steps:text.split(/\n\n+/),engine:'form',icon:'NotebookPen',personal:true})
  changed();tools();actions.filter('mine')
 },
 export(){
  show('导出文稿','<section><p>导出正文及 '+refList().length+' 处引文。脚注使用材料编号和定位，不附文件名、研究问题或材料备忘。</p><p>请核对正文中的身份信息和引文依据。</p>'+btn('output:docx','Word 文档 · 原生脚注','FileText','wide')+btn('output:md','Markdown · 脚注标记','Download','wide')+'</section>')
 },
 async output(ext){
  if(!plain(paper.ops).trim())throw Error('请先填写正文。')
  const holder=$('#modal section')
  const buttons=$$('#modal button')
  if(holder){
   buttons.forEach(b=>b.disabled=true)
   holder.insertAdjacentHTML('beforeend','<p role="status" id="verify">正在核对所引材料的副本，大文件需要更多时间…</p>')
  }
  try{
   const body=await makeBody(ext)
   if(holder&&!holder.isConnected)return
   if(await call('export',{ext,title:paper.title||'文稿',body})){closeDlg();say('文稿已导出')}
  }finally{buttons.forEach(b=>b.disabled=false);$('#verify')?.remove()}
 }
})
const startup=init()

