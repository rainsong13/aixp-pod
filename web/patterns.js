let patternProduct=null,patternRows=[],patternJobTimer=null,patternSearchTimer=null
const patternLinks=new Map()
const extractionQueue=[]
let queueRunning=false,queueCollapsed=false,batchPrecise=false
const queuedProduct=id=>extractionQueue.some(t=>t.product.id===id&&!t.error&&!t.patternId)
function refreshSelection(){
 if($('#mainCards'))cards($('.filter input')?.value||'')
}
function renderExtractions(){
 const el=$('#extractionQueue')
 if(!el)return
 el.hidden=!extractionQueue.length
 if(el.hidden)return
 const done=extractionQueue.filter(t=>t.patternId).length,failed=extractionQueue.filter(t=>t.error).length
 const active=extractionQueue.length-done-failed
 el.innerHTML=`<button class="queue-head" aria-expanded="${!queueCollapsed}" onclick="queueCollapsed=!queueCollapsed;renderExtractions()">提取队列 · ${active} 未完成 · ${done} 成功 · ${failed} 失败 <span>${queueCollapsed?'展开':'收起'}</span></button>
 <div ${queueCollapsed?'hidden':''}><div class="queue-list">${extractionQueue.map((t,i)=>`<div class="queue-row">
 <strong title="${esc(t.product.name)}">${esc(t.product.name)}</strong>
 ${t.error?`<button class="soft" onclick="retryExtraction(${i})">重试</button>`:t.patternId?`<button class="soft" onclick="patternDetail('${t.patternId}')">查看图案</button>`:''}
 <small class="${t.error?'warn':''}">${esc(t.error||(t.patternId?'已入库':t.progress))}</small></div>`).join('')}</div>
 ${done+failed?`<button class="import-link" onclick="dismissExtractions()">清除已结束任务</button>`:''}</div>`
}
function dismissExtractions(){
 for(let i=extractionQueue.length-1;i>=0;i--)if(extractionQueue[i].error||extractionQueue[i].patternId)extractionQueue.splice(i,1)
 renderExtractions()
}
function retryExtraction(index){
 const t=extractionQueue[index]
 if(!t||!t.error||queuedProduct(t.product.id)||patternLinks.has(t.product.id))return
 extractionQueue.splice(index,1)
 t.error='';t.progress='等待提取'
 extractionQueue.push(t)
 for(const x of picked)if(x.id===t.product.id)picked.delete(x)
 refreshSelection();renderExtractions();runExtractions()
}
function selectionPhoto(x){
 return x.id&&!batch?.imported?'/api/selection/photo/'+x.id:cardPhoto(x).src
}
async function extractPicked(){
 if(!picked.size)return
 if(location.protocol==='file:')return toast('批量提取需启动本地服务')
 for(const x of picked){
  if(!x.id||x.status==='rejected'||queuedProduct(x.id)||patternLinks.has(x.id))continue
  const old=extractionQueue.findIndex(t=>t.product.id===x.id&&t.error)
  if(old>=0)extractionQueue.splice(old,1)
  const product={id:x.id,name:displayTitle(x).slice(0,500),url:x.url||null,sales:x.units7??null,price:x.price??null,trend:x.trend||null}
  extractionQueue.push({product,src:selectionPhoto(x),precise:batchPrecise,progress:'等待提取'})
 }
 picked.clear();batchPrecise=false;queueCollapsed=false
 refreshSelection();renderExtractions()
 return runExtractions()
}
async function runExtractions(){
 if(queueRunning)return
 queueRunning=true
 try{
  for(;;){
   const task=extractionQueue.find(t=>!t.error&&!t.patternId)
   if(!task)break
   try{
    task.progress='正在读取原图';renderExtractions()
    if(!task.jobId){
     const photo=await photoForSelection(task.src)
     task.jobId=(await api('patterns/extract',{photo,precise:task.precise,product:task.product})).id
    }
    for(;;){
     const job=await api('patterns/jobs/'+task.jobId)
     if(job.state==='running'){
      if(task.progress!==job.progress){task.progress=job.progress;renderExtractions()}
      await new Promise(resolve=>setTimeout(resolve,1800))
      continue
     }
     delete task.jobId
     check(job.state==='done'&&job.result?.[0],job.error||'图案提取失败')
     task.patternId=job.result[0]
     patternLinks.set(task.product.id,{id:task.patternId})
     if($('#patternGrid'))loadPatterns()
     break
    }
   }catch(e){task.error=e.message||'提取失败';if(task.error.includes('任务不存在'))delete task.jobId}
   renderExtractions();refreshSelection()
  }
 }finally{queueRunning=false}
}

const patternImage=id=>'/api/patterns/'+id+'/image'
async function loadSelectionLinks(){
 if(typeof location==='undefined'||location.protocol==='file:')return
 try{
  const {rows}=await api('patterns/selection-links')
  patternLinks.clear()
  for(const row of rows)if(!patternLinks.has(row.product_id))patternLinks.set(row.product_id,row)
  for(const x of picked)if(patternLinks.has(x.id))picked.delete(x)
  if($('#mainCards'))cards($('.filter input')?.value||'')
 }catch(e){if($('#pickBar'))toast('图案关联读取失败 · '+e.message)}
}
async function photoForSelection(src){
 if(src.startsWith('data:image/'))return src
 check(src,'商品缺少可读取的原图')
 if(/^https:\/\/[^/]+\.(?:ttcdn-us|tiktokcdn-us|tiktokcdn|tiktokcdn-eu)\.com\//i.test(src))return (await api('selection/imported-photo',{url:src})).photo
 const response=await fetch(src,{credentials:src.startsWith('/api/')?'same-origin':'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(22000)})
 check(response.ok,'原商品图读取失败')
 const blob=await response.blob()
 check(blob.size<=12*1024*1024&&/^image\/(png|jpeg|webp|avif|gif|tiff)$/.test(blob.type),'原商品图格式不支持或超过 12 MB')
 return readFile(blob)
}
function patternBoard(){
 main.innerHTML=`<section class="variant-heading line"><div><h1>图案资产库</h1><p>从选品提取图案，二创图案，再生成关联商品图。</p></div><button onclick="page(0)">去选品池</button></section>
 <div class="work"><section class="panel glass"><h2>提取图案</h2><p>上传原商品图，或从选品池选择商品。默认直接提取；复杂文字或图案可开启精细识别。</p>
 <form id="patternExtract" class="fields" onsubmit="event.preventDefault();startPatternExtract(this)">
 <label class="wide">原商品图<input type="file" name="photo" accept="image/png,image/jpeg,image/webp,image/avif,image/gif,image/tiff"></label>
 <input type="hidden" name="id"><label class="wide">来源商品名称<input name="name" maxlength="500" placeholder="用于关联原商品"></label>
 <label class="wide">原商品链接<input name="url" type="url" placeholder="https://..."></label>
 <label>7 天销量<input name="sales" type="number" min="0" step="1"></label><label>价格（USD）<input name="price" type="number" min="0" step="0.01"></label>
 <label>增长趋势<select name="trend"><option value="">未知</option><option>上升</option><option>持平</option><option>下降</option></select></label>
 <label class="wide precise-option"><input type="checkbox" name="precise">精细识别 <small>先用视觉模型分析文字、类型和提取要求；默认跳过这一步</small></label>
 <div class="wide group"><button class="primary" type="submit">提取并入库</button><small id="patternSourceHint">图片仅用于提取，图案保存至服务端本地资产库。</small></div></form></section>
 <aside class="panel glass"><h2>资产库</h2><p>支持文本向量检索、图像相似度检测、市场条件筛选和来源追溯。</p><div class="fields"><label class="wide">搜索图案<input id="patternSearch" placeholder="主题、颜色或文字" oninput="clearTimeout(patternSearchTimer);patternSearchTimer=setTimeout(loadPatterns,250)"></label><label>类型<select id="patternType" onchange="loadPatterns()"><option value="">全部</option><option value="selected">选品图案</option><option value="remix">二创图案</option></select></label><label>趋势<select id="patternTrend" onchange="loadPatterns()"><option value="">全部</option><option>上升</option><option>持平</option><option>下降</option></select></label><label>最低 7 天销量<input id="patternMinSales" type="number" min="0" oninput="clearTimeout(patternSearchTimer);patternSearchTimer=setTimeout(loadPatterns,250)"></label><label>最高价格（USD）<input id="patternMaxPrice" type="number" min="0" step="0.01" oninput="clearTimeout(patternSearchTimer);patternSearchTimer=setTimeout(loadPatterns,250)"></label></div><p id="patternMessage" role="status"></p></aside></div>
 <section class="grid" id="patternGrid"></section>`
 if(patternProduct){
  const form=$('#patternExtract'),x=patternProduct
  form.elements.id.value=x.id||'';form.elements.name.value=displayTitle(x);form.elements.url.value=x.url||'';form.elements.sales.value=x.units7??'';form.elements.price.value=x.price??'';form.elements.trend.value=x.trend||''
  $('#patternSourceHint').textContent='已选择「'+(x.name||'商品')+'」，可直接提取或改用上传图片。'
 }
 loadPatterns()
}
function selectPatternProduct(index){
 const x=visibleProducts[index];if(!x)return
 patternProduct={...x,photo:selectionPhoto(x)}
 page(3)
}
async function loadPatterns(){
 try{
  const params=new URLSearchParams({q:$('#patternSearch')?.value||'',type:$('#patternType')?.value||'',trend:$('#patternTrend')?.value||'',minSales:$('#patternMinSales')?.value||'',maxPrice:$('#patternMaxPrice')?.value||'',limit:'100'})
  patternRows=(await api('patterns/search?'+params)).rows;renderPatternRows()
 }
 catch(e){if($('#patternMessage'))$('#patternMessage').textContent=e.message}
}
function renderPatternRows(){
 if(!$('#patternGrid'))return
 $('#patternGrid').innerHTML=patternRows.map(({pattern:x})=>`<article class="card glass pattern-card"><button class="pattern-thumb" onclick="patternDetail('${x.id}')"><img loading="lazy" src="${patternImage(x.id)}" alt="${esc(x.description)}"></button><div class="pattern-card-body"><span class="tag">${x.type==='selected'?'选品图案':'二创图案'}</span><small>${esc(x.kind||'未分类')} · ${esc(x.created_at.slice(0,10))} · ${x.width} × ${x.height}</small><p>${esc(x.description)}</p><button class="soft full" onclick="patternDetail('${x.id}')">查看图案与规划</button></div></article>`).join('')||'<div class="glass empty">资产库暂无匹配图案</div>'
 if($('#patternMessage'))$('#patternMessage').textContent=patternRows.length+' 个图案'
}
async function patternSourceData(form){
 const file=form.elements.photo.files[0]
 if(file){check(file.size<=12*1024*1024,'原商品图不能超过 12 MB');return readFile(file)}
 check(patternProduct?.photo,'请上传原商品图或从选品池选择商品')
 return photoForSelection(patternProduct.photo)
}
async function startPatternExtract(form){
 const button=form.querySelector('[type=submit]'),message=$('#patternMessage')
 button.disabled=true;message.textContent='正在准备原商品图…'
 try{
  const photo=await patternSourceData(form),f=form.elements
  const result=await api('patterns/extract',{photo,precise:f.precise.checked,product:{id:f.id.value||null,name:f.name.value.trim()||null,url:f.url.value.trim()||null,sales:f.sales.value||null,price:f.price.value||null,trend:f.trend.value||null}})
  watchPatternJob(result.id,'提取图案')
 }catch(e){message.textContent=e.message;button.disabled=false}
}
function watchPatternJob(id,label){
 clearTimeout(patternJobTimer)
 async function poll(){
  try{
   const job=await api('patterns/jobs/'+id)
   const message=$('#patternActionMessage')||$('#patternMessage')
   if(message)message.textContent=label+' · '+job.progress+(job.result?.length?' · 已完成 '+job.result.length:'')
   if(job.state==='running'){patternJobTimer=setTimeout(poll,1800);return}
   const button=$('#patternExtract [type=submit]');if(button)button.disabled=false
   if(job.state==='failed'){if(message)message.textContent=job.error;return}
   if(label==='提取图案'&&job.result[0])return patternDetail(job.result[0])
   if(label==='生成商品图'&&job.result[0])return productDetail(job.result[0])
   if(label==='AI 二创'&&currentPatternId)return patternDetail(currentPatternId)
   if($('#patternGrid'))await loadPatterns()
  }catch(e){const message=$('#patternActionMessage')||$('#patternMessage');if(message)message.textContent=e.message}
 }
 poll()
}
let currentPatternId=null
async function patternDetail(id){
 try{
  const {pattern:p,lineage,children,products,similar,combinations}=await api('patterns/'+id)
  currentPatternId=id;nav(3)
  const origin=lineage.at(-1)
  main.innerHTML=`<section class="variant-heading line"><div><h1>图案详情</h1><p>以图案为起点，查看二创关系与生成的商品。</p></div><button onclick="page(3)">返回图案库</button></section>
  <div class="work"><section class="panel glass"><img class="pattern-large" src="${patternImage(id)}" alt="${esc(p.description)}"><div class="group"><a class="btn soft" href="${patternImage(id)}" download="${id}.png">下载透明 PNG</a><span class="tag">${p.type==='selected'?'选品图案':'二创图案'}</span></div></section>
  <aside class="panel glass"><h2>基础信息</h2><div class="product-facts"><p><b>图案 ID</b> ${esc(p.id)}</p><p><b>创建时间</b> ${esc(p.created_at)}</p><p><b>图案类型</b> ${esc(p.kind||'未分类')}</p><p><b>尺寸</b> ${p.width} × ${p.height} px · 透明 PNG</p><p><b>视觉描述</b> ${esc(p.description)}</p></div><details><summary>特征向量</summary><p>图像 ${p.image_vector.length} 维 · 文本 ${p.text_vector.length} 维</p><small>图像向量</small><code class="vector-data">${JSON.stringify(p.image_vector)}</code><small>文本向量</small><code class="vector-data">${JSON.stringify(p.text_vector)}</code></details></aside></div>
  <section class="panel glass"><h2>图案来源</h2>${p.source_id?`<p>由以下图案二创：</p><button class="pattern-source-link" onclick="patternDetail('${p.source_id}')"><img src="${patternImage(p.source_id)}" alt="${esc(lineage[1]?.description||'来源图案')}"><span>${esc(lineage[1]?.description||p.source_id)}<small>查看来源图案 →</small></span></button>`:`<p>来自原商品图${origin.source_product_name?' · '+esc(origin.source_product_name):''}${origin.product_url?` · <a href="${esc(origin.product_url)}" target="_blank" rel="noreferrer">打开原商品网站 ↗</a>`:''}</p>`}${origin.source_product_id?`<p>来源商品 ID：${esc(origin.source_product_id)}</p>`:''}<div class="group source-stats"><span class="tag">7 天销量 ${origin.sales==null?'未知':esc(origin.sales)}</span><span class="tag">价格 ${origin.price==null?'未知':'$'+esc(origin.price)}</span><span class="tag">趋势 ${esc(origin.trend||'未知')}</span></div></section>
  <section class="panel glass"><div class="line"><h2>关联图案 <span class="tag">${children.length}</span></h2><button class="soft" onclick="remixPattern('${id}')">AI 二创 · 生成 10 种</button></div><p>显示从当前图案继续创作出的图案。点击可查看各自的来源和商品。</p><div class="relation-grid">${children.map(x=>`<button class="relation-card" onclick="patternDetail('${x.id}')"><img src="${patternImage(x.id)}" alt="${esc(x.description)}"><span>${esc(x.description)}</span><small>${esc(x.kind||'未分类')} · ${esc(x.created_at.slice(0,10))}</small></button>`).join('')||'<p>尚无关联图案</p>'}</div><details><summary>相似图案</summary>${similar.length?similar.map(x=>`<p><button onclick="patternDetail('${x.pattern.id}')">${esc(x.pattern.description)}</button> · 相似度 ${Math.round(x.score*100)}%</p>`).join(''):'<p>暂无其他图案</p>'}</details></section>
  <section class="panel glass"><div class="line"><h2>关联商品 <span class="tag">${products.length}</span></h2><button onclick="page(1)">查看商品池</button></div><div class="relation-grid">${products.map(x=>`<button class="relation-card" onclick="productDetail('${x.id}')"><img src="${productImage(x.id)}" alt="${esc(x.title)}"><span>${esc(x.title)}</span><small>${esc(types[x.garment]||x.garment)} · ${esc(x.color)} · ${esc(x.placement)}</small></button>`).join('')||'<p>尚未生成关联商品图</p>'}</div></section>
  <section class="panel glass"><h2>第二次裂变 · 生成商品图</h2><p>选择款式、颜色和印花位置，以当前图案生成商品图并关联入商品池。</p><form id="productCreate" class="fields" onsubmit="event.preventDefault();makePatternProduct('${id}',this)"><label class="wide">商品名称<input name="title" required maxlength="200" value="${esc(p.description.slice(0,80))}"></label><label>服装款式<select name="garment">${Object.entries(types).filter(([key])=>['TEE','HOOD','CREW','WASH'].includes(key)).map(([key,name])=>`<option value="${key}">${esc(name)}</option>`).join('')}</select></label><label>衣身颜色<input name="color" type="color" value="#1c1c1c"></label><label>印花位置<select name="placement"><option>正面</option><option>背面</option><option>左胸</option><option>右胸</option></select></label><div class="wide"><button class="primary" type="submit">生成并关联商品图</button></div></form><p id="patternActionMessage" role="status"></p></section>
  <section class="panel glass"><div class="line"><h2>商品组合规划</h2><button class="soft" onclick="planPatternCombinations('${id}',this)">AI 规划组合</button></div><p>可从规划结果选择一组参数，填入上面的生成表单。</p><div id="patternCombos">${comboMarkup(combinations)}</div><p id="patternDetailMessage" role="status"></p></section>`
 }catch(e){toast(e.message)}
}
function comboMarkup(rows){return rows.length?`<table><tr><th>款式</th><th>颜色</th><th>位置</th><th>筛选理由</th><th></th></tr>${rows.map(x=>`<tr><td>${esc(types[x.garment]||x.garment)}</td><td><span class="pattern-swatch" style="background:${x.color}"></span>${esc(x.color)}</td><td>${esc(x.placement)}</td><td>${esc(x.reason)}</td><td><button onclick="prefillProduct('${x.garment}','${x.color}','${x.placement}')">使用</button></td></tr>`).join('')}</table>`:'<p>尚未规划组合</p>'}
function prefillProduct(garment,color,placement){const form=$('#productCreate');form.elements.garment.value=garment;form.elements.color.value=color;form.elements.placement.value=placement;form.scrollIntoView({block:'center'})}
async function makePatternProduct(id,form){
 const button=form.querySelector('[type=submit]'),message=$('#patternActionMessage'),f=form.elements
 button.disabled=true;message.textContent='正在生成商品图…'
 try{const job=await api('patterns/'+id+'/products',{title:f.title.value.trim(),garment:f.garment.value,color:f.color.value,placement:f.placement.value});watchPatternJob(job.id,'生成商品图')}
 catch(e){message.textContent=e.message;button.disabled=false}
}
async function planPatternCombinations(id,button){
 button.disabled=true;$('#patternDetailMessage').textContent='正在规划商品组合…'
 try{const {rows}=await api('patterns/'+id+'/combinations',{});$('#patternCombos').innerHTML=comboMarkup(rows);$('#patternDetailMessage').textContent='已保存 '+rows.length+' 个组合'}
 catch(e){$('#patternDetailMessage').textContent=e.message}finally{button.disabled=false}
}
async function remixPattern(id){
 try{const {id:job}=await api('patterns/'+id+'/remix',{});const message=$('#patternActionMessage');if(message)message.textContent='正在规划 10 种二创图案…';watchPatternJob(job,'AI 二创')}
 catch(e){const message=$('#patternActionMessage');if(message)message.textContent=e.message;else toast(e.message)}
}
