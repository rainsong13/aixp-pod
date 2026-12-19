const $=s=>document.querySelector(s),main=$('main'),dialog=$('dialog')
const {types,stores,bg,spec,plan,check}=Rules
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;').replaceAll('>','&gt;')
const paths=[
'M20 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M18 16l5 6M12 6v8M8 10h8',
'M12 2l9 5-9 5-9-5zM3 12l9 5 9-5M3 17l9 5 9-5',
'M4 13v7h16v-7M12 16V3M6 9l6-6 6 6',
'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM20 2v5m-2.5-2.5h5M4 17v5m-2.5-2.5h5',
'M4 12h16M13 5l7 7-7 7',
'M12 4v16M4 12h16',
'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 15l6 6',
'M5 5l14 14M19 5L5 19',
'M5 6h14M5 12h14M5 18h14M9 4v4m7 2v4m-7 2v4',
'M21 13v7H3v-7M12 3v13m-6-6 6 6 6-6',
'M4 5h16l2 5-2 3-3-1-2 1-3-1-3 1-2-1-3 1-2-3zM5 13v8h14v-8M10 21v-5h4v5']
function icon(i,w=18){return `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[i]}"/></svg>`}
function scene(){
 return `<div class="scene"><svg viewBox="0 0 520 280">
 <defs>
 <linearGradient id="glass" x2=".9" y2="1"><stop stop-color="#fff"/><stop offset=".6" stop-color="#f7faff" stop-opacity=".66"/><stop offset="1" stop-color="#abc6ff"/></linearGradient>
 <linearGradient id="ring" x2=".7" y2="1"><stop stop-color="#ecffff"/><stop offset=".28" stop-color="#8cbeff"/><stop offset=".74" stop-color="#4668fb"/><stop offset="1" stop-color="#6152df"/></linearGradient>
 <filter id="sh" x="-60%" y="-60%" width="220%" height="240%"><feDropShadow dx="2" dy="14" stdDeviation="12" flood-color="#3153bb" flood-opacity=".24"/></filter>
 <path id="spark" d="M0-23Q2-2 20 0Q2 2 0 23Q-2 2-20 0Q-2-2 0-23"/>
 </defs>
 <ellipse cx="255" cy="162" rx="249" ry="82" fill="none" stroke="#fff" stroke-opacity=".7" transform="rotate(-11 255 162)"/>
 ${[[84,72,-16,'#a6b5fb','HOOD'],[298,58,16,'#c5b8fc','CREW'],[181,28,-5,'#4d87ef','TEE']].map(([x,y,a,c,t],i)=>`<g transform="translate(${x} ${y}) rotate(${a} 75 95) scale(${i===2?1.13:.9})" filter="url(#sh)"><rect width="158" height="188" rx="23" fill="url(#glass)" stroke="white" stroke-width="2"/><image href="${garment(t,c)}" x="11" y="12" width="136" height="135"/><rect x="21" y="156" width="70" height="8" rx="4" fill="#a2bdff"/><circle cx="130" cy="160" r="6" fill="#91acfc"/></g>`).join('')}
 <g transform="translate(335 163) rotate(-43)" filter="url(#sh)"><rect x="-12" y="49" width="24" height="87" rx="12" fill="url(#ring)" stroke="#cfdbff" stroke-width="2"/><circle r="55" fill="#abd8ff" fill-opacity=".36" stroke="url(#ring)" stroke-width="15"/><circle r="62" fill="none" stroke="#e6f4ff" stroke-width="2"/><path d="M-34 0A34 34 0 0 1 0-34" fill="none" stroke="white" stroke-width="6" stroke-linecap="round"/></g>
 <use href="#spark" fill="#fff" transform="translate(84 63)"/><use href="#spark" fill="#6995ff" transform="translate(459 177) scale(.7)"/><use href="#spark" fill="#fff" transform="translate(143 229) scale(.65)"/><use href="#spark" fill="#fff" transform="translate(410 38) scale(.6)"/></svg></div>`
}
let timer
function toast(s){$('#toast').textContent=s;$('#toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('#toast').hidden=true,4000)}
function modal(title,html){dialog.innerHTML=`<div class="line"><h2>${title}</h2><button aria-label="关闭" onclick="dialog.close()">${icon(7)}</button></div>${html}`;dialog.showModal()}
const api=async(path,data)=>{
 check(location.protocol!=='file:','当前为离线模式，请先启动本地服务')
 const res=await fetch('/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
 const v=await res.json()
 check(res.ok,v?.error||'服务异常')
 return v
}
$('#settings').innerHTML=icon(8,22)
$('#settings').onclick=async()=>{
 const v=await api('status').catch(()=>null)
 if(!v?.models)return modal('模型设置','<p>请启动本地 Node 服务后配置模型。</p>')
 const providers={apiyi:'API易',deepseek:'DeepSeek',openai:'OpenAI'}
 const labels={llm:'LLM 规划',edit:'图片编辑'}
 modal('模型设置',`<div id="modelSettings"><div class="model-tabs">${Object.entries(labels).map(([role,label])=>`<button data-role="${role}">${label}<small></small></button>`).join('')}</div>
 ${Object.keys(labels).map(role=>`<form data-config="${role}" autocomplete="off">
 <label>服务商<select name="provider">${Object.entries(providers).filter(([id])=>role==='llm'||id!=='deepseek').map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select></label>
 <label>API Key<input type="password" name="key" autocomplete="new-password" maxlength="1024"></label>
 <div class="line"><small class="providerHint"></small><button type="button" class="soft fetchList">获取模型</button></div>
 <label>模型<select name="model" disabled><option>请先获取模型</option></select></label>
 <small role="status"></small><button type="submit" class="primary full" disabled>保存设置</button>
 </form>`).join('')}<small>密钥仅保存在本机服务端。获取列表和保存时不会生成内容。标准裂变继续使用本地调图。</small></div>`)
 const root=$('#modelSettings'),tabs=[...root.querySelectorAll('[data-role]')],forms=[...root.querySelectorAll('form')]
 function summary(){
  for(const tab of tabs){
   const current=v.models[tab.dataset.role]
   tab.querySelector('small').textContent=current.configured?current.model:'未配置'
  }
 }
 summary()
 for(const tab of tabs)tab.onclick=()=>{
  for(const item of tabs)item.setAttribute('aria-pressed',String(item===tab))
  for(const form of forms)form.hidden=form.dataset.config!==tab.dataset.role
 }
 for(const form of forms){
  const role=form.dataset.config,{provider,key,model}=form.elements
  const load=form.querySelector('.fetchList'),save=form.querySelector('[type=submit]'),status=form.querySelector('[role=status]')
  provider.value=v.models[role].provider==='custom'?'apiyi':v.models[role].provider
  function reset(){
   const current=v.models[role],stored=current.configured&&current.provider===provider.value
   key.placeholder=stored?'已保存，留空沿用现有密钥':'粘贴服务商的 API Key'
   form.querySelector('.providerHint').innerHTML=provider.value==='apiyi'?'<a href="https://api.apiyi.com/token" target="_blank" rel="noopener noreferrer">获取 API易 令牌 ↗</a>':'使用 '+providers[provider.value]+' 官方密钥'
   model.replaceChildren(new Option(stored&&!key.value?current.model:'请先获取模型',''))
   save.textContent='保存设置';model.disabled=save.disabled=true
   load.disabled=!stored&&!key.value.trim()
   status.textContent='获取当前密钥的完整模型列表，按需选择。'
  }
  provider.onchange=()=>{key.value='';reset()}
  key.oninput=reset
  reset()
  async function submit(write){
   const payload={role,provider:provider.value,key:key.value.trim()}
   if(write){
    payload.model=model.value
   }
   const fields=[provider,key,model,save,load],disabled=fields.map(el=>el.disabled)
   fields.forEach(el=>el.disabled=true)
   status.textContent=write?'正在验证并保存…':'正在获取可用模型…'
   try{
    const result=await api('settings/models',payload)
    if(!root.isConnected)return
    if(write){
     v.models=result.models;summary();key.value='';reset()
     status.textContent='已保存 · '+payload.model
    }else{
     model.replaceChildren(...result.ids.map(id=>new Option(id,id)))
     if(result.ids.includes(v.models[role].model))model.value=v.models[role].model
     const hint=role==='edit'?'图片编辑需兼容 Images Edits 或 API易 Gemini 原生接口。':'规划需兼容 Chat Completions 并支持 JSON 输出。'
     status.textContent='服务商返回 '+result.ids.length+' 个模型，未按用途过滤。'+hint
    }
    provider.disabled=key.disabled=load.disabled=false
    model.disabled=save.disabled=write
   }catch(e){fields.forEach((el,i)=>el.disabled=disabled[i]);status.textContent=e.message}
  }
  load.onclick=()=>submit(false)
  form.onsubmit=e=>{e.preventDefault();if(!save.disabled)submit(true)}
 }
 tabs[v.models.llm.configured&&!v.models.edit.configured?1:0].click()
 dialog.addEventListener('close',()=>forms.forEach(form=>form.reset()),{once:true})
}
const samples=['落日山脉印花 T 恤','复古花卉圆领卫衣','星球印花连帽卫衣','海岸冲浪印花 T 恤'].map((name,i)=>{
 const type=['TEE','CREW','HOOD','TEE'][i],art=svg(prints[i])
 return {name,type,art,core:['Wild West','Botanical','Cosmic','Pacific Surf'][i],style:['Vintage','Retro','Casual','Vintage'][i],color:['#e1e3e7','#efe6da','#dbe4f1','#dbe8e2'][i],cover:garment(type,['#262728','#ece1c9','#232f4b','#527b6e'][i],art),sample:true}
})
let pool=[...samples],current,results,job,batch
function nav(n){
 leaveStudio()
 $('nav').innerHTML=[[0,'一键选品'],[3,'图案库'],[1,'商品池'],[2,'上架']].map(([i,x])=>`<button class="${i===n?'active':''}" onclick="page(${i})">${icon(i)}${x}</button>`).join('')
 window.scrollTo(0,0)
}
function page(n){
 nav(n)
 if(n===1)return productBoard()
 if(n===2){main.innerHTML=`<section class="glass empty">${icon(10,65)}<h2>上架</h2><p>即将开放</p></section>`;return}
 if(n===3)return patternBoard()
 main.innerHTML=`<section class="hero glass">${scene()}<span class="badge"><svg width="15" height="16" viewBox="0 0 24 24"><path d="M14 2v13a5 5 0 1 1-5-5M14 2q1 6 7 6" stroke="#111827" stroke-width="4" fill="none"/></svg>TikTok Shop · 美国站</span><h1>一键选品</h1><p>从 Deviantly 美区 POD 热销榜筛选 T 恤和卫衣</p><button class="primary" onclick="selectFlow()">${icon(3,21)}开始选品</button></section>
 <section class="line bar pool-heading"><div><h2>选品池 <span id="amount" class="tag" aria-live="polite"></span><button class="import-link" onclick="importList()">导入榜单</button></h2>${batchInfo()}</div>
 <div class="group"><div class="filter">${icon(6)}<input placeholder="搜索商品、店铺或趋势" aria-label="搜索商品" oninput="cards(this.value)"></div><button onclick="start(-1)">${icon(5)}手动添加</button></div></section>
 <section class="poolScope"><div id="poolTabs">${selectionTabs()}</div><div class="grid" id="mainCards"></div></section><div id="pickBar" hidden></div>`
 cards('')
 loadSelectionLinks()
}
const units=n=>n==null?'—':n.toLocaleString('en-US')
function productLink(x){
 return `<a href="${esc(x.url)}" target="_blank" rel="noreferrer">查看原品 ↗</a>`
}
function cardPhoto(x){
 if(!x.status)return {src:x.cover||garment(x.type,'#343952',x.art)}
 const row=batch.snapshot.rows[x.index]||{}
 const first=row.images?.[0]
 const options=[reviewFor(x).image,first?.url,first,row.image_url,row.cover_url,row.image,row.cover]
 const supplied=options.find(v=>typeof v==='string'&&/^https:\/\/[^/\s]+\//i.test(v))
 if(x.id&&!batch.imported&&location.protocol!=='file:')return {src:'/api/selection/cover/'+x.id,fallback:supplied}
 return {src:supplied||''}
}
function coverFailed(img){
 if(img.dataset.fallback){
  const fallback=img.dataset.fallback
  delete img.dataset.fallback
  img.src=fallback
  return
 }
 img.hidden=true
 img.parentElement.classList.add('unavailable')
 img.previousElementSibling.lastElementChild.textContent='首图暂不可用'
}
function marketCard(x){
 const name=displayTitle(x),i=pool.indexOf(x),failed=x.status==='rejected',real=!!x.status
 const label=failed?(x.code==='TYPE'?'非目标版型':(/^R[1-5]$/.test(x.code)?x.code+' · ':'')+x.rule):
  x.sample?'示例':x.manual?'手动':x.status==='pending'?'待核':x.status==='reserve'?'候补':x.grade+' 档'
 const {src,fallback}=cardPhoto(x)
 const content=`<span class="image-state">${icon(0,31)}<span>${src?'':'暂无首图'}</span></span>
 ${src?`<img loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="${esc(name)}" src="${esc(src)}" onload="this.parentElement.classList.add('loaded')" data-fallback="${esc(fallback)}" onerror="coverFailed(this)">`:''}
 <span class="state-pill">${esc(label)}</span>`
 const photo=x.url?`<a class="product-photo" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" aria-label="打开原品 · ${esc(name)}">${content}</a>`:
  real?`<div class="product-photo">${content}</div>`:`<button class="product-photo" aria-label="编辑${esc(name)}" onclick="start(${i})">${content}</button>`
 const id=real?'product-'+x.index:'draft-'+i
 return `<article id="${id}" class="card glass product-card ${failed?'failed':x.status||'local'}">
 ${photo}
 ${pickControl(x)}
 <h3 class="product-name">${esc(name)}</h3>
 <div class="sale-line"><span>7 天销量</span><strong>${units(x.units7??batch?.snapshot.rows[x.index]?.units)}</strong>
 <button class="card-info" aria-expanded="false" aria-label="展开商品详情" aria-controls="${id}-details" onclick="toggleCard(this)">
 <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4" cy="10" r="1.65"/><circle cx="10" cy="10" r="1.65"/><circle cx="16" cy="10" r="1.65"/></svg></button>
 </div><div class="item-summary" hidden id="${id}-details">${productInfo(x)}${x.id&&x.status!=='rejected'?(queuedProduct(x.id)?'<small>已加入提取队列</small>':patternLinks.get(x.id)?`<button class="soft" onclick="patternDetail('${patternLinks.get(x.id).id}')">查看已入库图案</button>`:`<button class="soft" onclick="selectPatternProduct(${visibleProducts.indexOf(x)})">提取图案入库</button>`):''}</div></article>`
}
function cards(q){
 const keyword=q.trim().toLowerCase()
 const match=x=>[displayTitle(x),x.name,x.core,types[x.type],x.theme,x.shop,x.id,x.trend,x.grade,x.reason,x.rule,x.code].join(' ').toLowerCase().includes(keyword)
 const shown=poolList(selectionTab).filter(match)
 visibleProducts=shown
 $('#amount').textContent=shown.length+' 款'
 $('#mainCards').innerHTML=shown.map(marketCard).join('')||`<div class="empty glass">${keyword?'没有匹配的商品':'本批暂无'+(labels[selectionTab]||'')+'商品'}</div>`
 updatePickBar()
}
function importList(){
 modal('导入榜单',`<p>选择美区 POD 近 7 天榜单，最多 1,000 条、1 MB。导入成功后替换本批商品，并按相同规则重新筛选。</p>
 <p><a href="${PodSelection.feedUrl}" target="_blank" rel="noreferrer">查看 JSON 格式示例 ↗</a></p>${importField()}`)
 bindImport()
}
function importField(){
 return '<label>导入美区 POD 榜单<input type="file" id="snapshot" accept=".json,application/json"></label><p id="importError" role="alert"></p>'
}
function selectionHelp(message){
 modal('一键选品',`<p>${esc(message)}</p>
 ${location.protocol==='file:'?'<a class="primary btn full" href="http://127.0.0.1:8787/#selection">打开本地工作台并选品</a>':'<button class="primary full" onclick="selectFlow()">重试</button>'}
 <p>也可以打开 <a href="${PodSelection.feedUrl}" target="_blank" rel="noreferrer">Deviantly 公开数据 ↗</a>，将 JSON 保存到本机后导入。</p>
 ${importField()}`)
 bindImport()
}
function bindImport(){
 $('#snapshot').onchange=async e=>{
  const file=e.target.files[0],error=$('#importError')
  if(!file)return
  try{
   check(file.size<=1024*1024,'文件超过 1 MB')
   const data=JSON.parse(await file.text())
   check(!(data?.rows?.length>1000),'单次最多导入 1,000 条商品')
   if(Array.isArray(data?.rows))for(const row of data.rows)if(row)delete row.audit
   const result=PodSelection.select(data)
   if(!dialog.open||$('#importError')!==error)return
   dialog.close();applyBatch({...result,imported:true})
  }catch(err){error.textContent=err instanceof SyntaxError?'请导入原始 JSON 文件':err.message}
 }
}
async function selectFlow(){
 if(location.protocol==='file:')return selectionHelp('当前为离线预览。请先双击项目中的 start.command 启动服务，再点击下方按钮。')
 modal('一键选品','<p id="loading">正在读取美区 POD 周榜，核对原品、销量和本地图案库。首次核对可能需要一分钟。</p>')
 const loading=$('#loading')
 try{
  const v=await api('selection',{market:'US'})
  if(!dialog.open||$('#loading')!==loading)return
  dialog.close();applyBatch(v);toast('入选 '+batch.items.length+' 款 · 待核 '+batch.pending.length+' 款 · 落选 '+batch.rejected.length+' 款')
 }catch(err){
  if(dialog.open&&$('#loading')===loading)selectionHelp(err.message+'。原商品池已保留。')
 }
}
function start(i){
 if(job)return toast('AI 任务进行中，请在裂变池查看高级任务')
 current=i<0?null:pool[i];results=null;nav(1);editor(current)
}
const opts=(map,val)=>Object.entries(map).map(([k,x])=>`<option value="${esc(k)}" ${val===k?'selected':''}>${esc(x)}</option>`).join('')
const fld=(id,label,value='',extra='')=>`<label>${label}<input id="${id}" value="${esc(value)}" ${extra}></label>`
const sel=(id,label,map,value)=>`<label>${label}<select id="${id}">${opts(map,value)}</select></label>`
const tick=(id,label,on)=>`<label><input id="${id}" type="checkbox" ${on?'checked':''}>${label}</label>`
const val=k=>$('#'+k).value.trim(),on=k=>$('#'+k).checked
function editor(x={}){
 x=x||{}
 const type=x.type||'TEE',origin=x.id?x:x.origin
 main.innerHTML=`<div class="line" style="margin-bottom:22px"><div class="group"><button onclick="page(1)">‹ 裂变池</button><h2>高级设置</h2></div><button onclick="start(-1)">${icon(5)}新建商品</button></div>
 <div class="work"><div><section class="panel glass"><div class="line"><h3>原品信息</h3><select style="width:155px" aria-label="选择原品" onchange="start(+this.value)"><option value="-1">手动输入</option>${pool.map((a,i)=>`<option value="${i}" ${a===x?'selected':''}>${esc(a.name)}</option>`).join('')}</select></div>
 ${origin?`<p class="origin">Deviantly · ${esc(origin.shop)} · 近 7 天预估 ${units(origin.units7)} 件 · ${productLink(origin)}<br><small>榜单标题可能截断，主题和风格由标题推断，请对照原品核实。独立印花需自行上传。</small></p>`:''}
 <div class="fields">${fld('name','商品名称',x.name,'placeholder="输入商品名称" maxlength="80"')}${sel('source','商品来源',{manual:'手动录入',deviantly:'Deviantly · 美区 POD',rank:'出海匠 · 榜单',shop:'出海匠 · 店铺'},x.source)}
 ${sel('type','原版型',{TEE:types.TEE,CREW:types.CREW,HOOD:types.HOOD},type)}${sel('bg','原图背景',Object.fromEntries(bg.map((b,i)=>[i,'BG'+(i+1)+' · '+b])),x.bg)}
 ${fld('core','英文主题核心词',x.core,'placeholder="如 Wild West"')}${fld('style','实际风格',x.style||(origin?'':'Casual'))}
 ${fld('audience','目标人群',x.audience||'Unisex')}${fld('holiday','节日（常青款留空）',x.holiday,'placeholder="如 Christmas"')}
 <label class="wide">独立印花 PNG（透明背景）<input id="file" type="file" accept="image/png"></label>
 <div class="group wide"><img id="thumb" width="64" height="64" style="object-fit:contain;background:#dbe4f4;border-radius:10px" hidden><small id="artInfo">上传已提取的图案，或从商品池载入示例。</small></div>
 </div></section>
 <section class="panel glass"><h3>印花与主图</h3><div class="fields">${sel('face','实际印花面',{front:'正面',back:'背面',both:'双面 · 背面缩小至 70%'},x.face)}
 ${sel('design','图案类型',{graphic:'图案',text:'文字梗',religion:'宗教信仰',festival:'节日'},x.design)}
 ${fld('w','原印花宽度 (cm)',x.w||20,'type="number" min="0.1" step="0.1"')}${fld('h','原印花高度 (cm)',x.h||20,'type="number" min="0.1" step="0.1"')}
 <div class="wide group">${tick('white','追加白款',x.white)}${fld('fabric','实拍白布色值',x.fabric,'placeholder="#F5F4EF"')}</div>
 <details class="wide"><summary>原标题、品牌与实物信息</summary><div class="fields">${fld('original','原标题',x.original)}${fld('brand','已确认的自有品牌',x.brand)}${fld('facts','实物材质与工艺',x.facts)}${fld('notes','AI 裂变偏好',x.notes)}
 ${['黑','灰'].map((c,i)=>`<label>已质检原版${c}色主图（可选）<input type="file" id="ref${i}" accept="image/png,image/jpeg"></label>`).join('')}</div></details>
 </div></section>
 <section class="panel glass" id="matrix"><h3>店铺分配</h3><small>这里仅处理原版型。跨版型与二创请在裂变池选择单款设置。</small><table><tr><th>店铺</th>${Object.values(types).map(t=>'<th>'+t.replace(' T 恤','')+'</th>').join('')}</tr>${Object.entries(stores).map(([s,ts])=>`<tr><td>${s}</td>${Object.keys(types).map(t=>`<td>${ts.includes(t)?`<input type="checkbox" class="slot" value="${s}/${t}" aria-label="${s} ${t}" ${(x.slots?x.slots.includes(s+'/'+t):t===type)?'checked':''}>`:'–'}</td>`).join('')}</tr>`).join('')}</table>
 <div class="group">${tick('second','水洗棉已通过 7 天测试',x.second)}</div></section>
 <section class="panel glass"><details id="safety"><summary>工厂安全区 · AI 出图前必填</summary><p>按红线实测填写，系统另扣每边 1.5 cm。面 1 / 2 请按工厂模板确认。</p>
 ${Object.keys(types).map(t=>`<div id="safe${t}"><h3 style="margin-top:18px">${types[t]}</h3>${['CREW','WASH'].includes(t)?sel('flip'+t,'正面对应',{no:'面 1',yes:'面 2'},x.flip?.[t]?'yes':'no'):''}<div class="fields">${spec[t].slice(1).map((v,i)=>fld(t+i,'S'+(spec[t][0]+Math.floor(i/2))+(i%2?' 高':' 宽')+' (cm)',x.safe?.[t]?.[i]||'',`type="number" step="0.1" placeholder="上限 ${v}"`)).join('')}</div></div>`).join('')}</details>
 ${tick('rights','已核实图案权属、无水印，确认实物信息与印花面',x.rights)}</section></div>
 <aside class="glass panel"><h3>裂变方案</h3><div id="summary"></div>
 <div class="group"><button class="soft" id="save">保存到商品池</button><button class="soft" id="preview">本地预览</button></div>
 <button class="primary full" id="run">${icon(3)}AI 生成素材</button><p id="status"></p></aside></div>`
 bindForm(x)
}
const readFile=f=>new Promise((resolve,reject)=>{
 const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('文件读取失败'));r.readAsDataURL(f)
})
const loadImage=src=>new Promise((resolve,reject)=>{
 const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('图片解码失败'));img.src=src
})
function bindForm(x){
 let art=x.art,dims=x.dims,refs=[...(x.refs||[])],busy=0
 function thumb(){
  $('#thumb').hidden=!art
  if(art){$('#thumb').src=art;$('#artInfo').textContent=dims?dims.join(' × ')+' px':'示例图案 · 仅供本地预览'}
 }
 thumb()
 for(const [i,id] of ['file','ref0','ref1'].entries())$('#'+id).onchange=async e=>{
  const file=e.target.files[0];if(!file)return
  busy++
  try{
   check(file.size<12*1024*1024,'单张图片请小于 12 MB')
   check(file.type==='image/png'||i&&file.type==='image/jpeg','请检查图片格式')
   const data=await readFile(file),img=await loadImage(data)
   if(i)refs[i-1]=data
   else{art=data;dims=[img.width,img.height];$('#h').value=(+val('w')*img.height/img.width).toFixed(2);thumb()}
  }catch(err){e.target.value='';toast(err.message)}finally{busy--;refresh()}
 }
 function read(){
  const p={art,dims,refs,slots:Array.from(document.querySelectorAll('.slot:checked'),el=>el.value),safe:{},flip:{}}
  for(const k of 'name type source core style audience holiday face design bg fabric original brand facts notes'.split(' '))p[k]=val(k)
  const origin=x.id?x:x.origin
  if(origin&&p.source==='deviantly')p.origin=origin
  for(const k of ['rights','second','white'])p[k]=on(k)
  p.w=+val('w');p.h=+val('h')
  for(const t in types){p.safe[t]=[0,1,2,3].map(i=>+val(t+i));p.flip[t]=$('#flip'+t)?.value==='yes'}
  return p
 }
 function refresh(){
  const p=read()
  for(const el of document.querySelectorAll('.slot')){
   el.disabled=!el.value.endsWith('/'+p.type)
   if(el.disabled)el.checked=false
  }
  p.slots=p.slots.filter(k=>k.endsWith('/'+p.type))
  $('#fabric').parentElement.hidden=!p.white
  for(const t in types)$('#safe'+t).hidden=!(p.slots.some(k=>k.endsWith('/'+t))||p.type===t)
  try{
   const rows=plan(p),n=rows.length
   let msg=''
   try{plan(p,true)}catch{msg='按版型上限估算，实际安全区待填写。'}
   if(dims&&rows.some(r=>r.faces.some(f=>f.px.some((v,j)=>dims[j]<v))))msg+=' 源图不足 200 DPI。'
   $('#summary').innerHTML=`<div class="stat">${['素材套数','英文标题','商品主图'].map((s,i)=>`<small><b>${i===2?n*(p.white?3:2):n}</b>${s}</small>`).join('')}</div><div id="rows">${rows.map(r=>`<div class="row"><div class="line"><b>${r.store} · ${types[r.t]}</b><span class="tag">${r.kind} · ${r.band}版</span></div>${r.faces.map(f=>`<small>${f.id} ${f.face} · ${f.w} × ${f.h} cm · ${f.px.join('×')} px</small>`).join('<br>')}</div>`).join('')}</div>${msg?'<div class="warn">'+msg+'</div>':''}`
  }catch(err){$('#summary').innerHTML='<div class="warn">'+esc(err.message)+'</div>'}
 }
 $('.work').oninput=e=>{
  if(e.target.id==='type')document.querySelectorAll('.slot').forEach(el=>el.checked=el.value.endsWith('/'+val('type')))
  if(dims&&['w','h'].includes(e.target.id)){
   const width=e.target.id==='w'
   $(width?'#h':'#w').value=(+e.target.value*(width?dims[1]/dims[0]:dims[0]/dims[1])).toFixed(2)
  }
  refresh()
 }
 refresh()
 function prepare(){
  check(!busy,'请等待文件读取完成')
  const p=read()
  check(p.name&&p.core&&p.style&&p.audience,'请填写名称、主题、风格和目标人群')
  check(!p.white||(/^#[0-9a-f]{6}$/i.test(p.fabric)&&p.fabric.toLowerCase()!=='#ffffff'),'请提供实拍白布色值，不能使用纯白')
  return p
 }
 $('#save').onclick=()=>{
  try{
   const p=prepare()
   picked.delete(x)
   Object.assign(p,{localKey:x.manual?x.localKey:newKey(),manual:true,cover:garment(p.type,'#30343d',p.art)})
   const index=x.manual?pool.indexOf(x):x.origin?pool.findIndex(a=>a.manual&&a.origin?.id===x.origin.id):-1
   if(index>=0)pool[index]=p;else pool.unshift(p)
   current=p;if(batch)selectionTab='drafts';page(0);toast('已保存到当前会话的商品池')
  }catch(e){toast(e.message)}
 }
 $('#preview').onclick=()=>{
  try{
   const p=prepare(),rows=plan(p);check(art,'请先上传独立印花 PNG')
   current=p
   results=rows.map((r,i)=>({...r,title:[p.core,'Graphic',r.t==='HOOD'?'Hoodie':r.t==='CREW'?'Crewneck Sweatshirt':r.t==='WASH'?'Washed T-Shirt':'T-Shirt',', '+p.style+', '+p.audience,p.holiday].join(' ').replace(' ,',',').trim(),preview:true,images:['#1c1c1c','#9c9c9c',...(p.white?[p.fabric]:[])].map(c=>{
    const pair=['正面','背面'].map(side=>garment(r.t,c,r.faces.some(f=>f.face===side)?art:''))
    if(i%2)pair.reverse()
    return svg(`<rect width="800" height="475" fill="#ebeff6"/>${pair.map((src,j)=>`<image xlink:href="${src}" x="${j*358+20}" y="${j?53:12}" width="400" height="400"/>`).join('')}`,'0 0 800 475')
   })}))
   showResults()
  }catch(e){toast(e.message)}
 }
 $('#run').onclick=async()=>{
  try{
   const p=prepare()
   check(dims,'正式生成需上传真实印花 PNG')
   check(p.rights,'请核实图案权属和实物信息')
   $('#safety').open=true;plan(p,true)
   check(location.protocol!=='file:','请启动本地服务并配置模型，或先使用本地预览')
   if(!confirm('将向配置的模型服务发送商品数据与图片，可能产生 API 费用。确认生成？'))return
   current=p;job='starting';lock()
   const task=await api('jobs',p);job=task.id
   poll(task.id)
  }catch(e){job=null;lock();toast(e.message)}
 }
 if(job)lock()
}
function lock(){
 document.querySelectorAll('.work input,.work select,.work button').forEach(el=>el.disabled=!!job||(el.classList.contains('slot')&&!el.value.endsWith('/'+val('type'))))
 if($('#status'))$('#status').textContent=job?'正在生成，请保持页面打开…':''
}
async function poll(id){
 try{
  const v=await api('jobs/'+id)
  if(v.error)throw Error(v.error)
  if(v.rows){
   job=null;results=v.rows
   if($('#summary'))showResults();else toast('素材已生成，可在裂变池查看高级任务')
  }else{
   if($('#status'))$('#status').textContent=v.progress
   setTimeout(()=>poll(id),2000)
  }
 }catch(err){job=null;lock();toast(err.message);if($('#status'))$('#status').textContent=err.message}
}
function showResults(){
 const preview=results[0].preview
 main.innerHTML=`<div class="line bar"><h2>${preview?'本地预览':'AI 素材'} · ${results.length} 套</h2><button onclick="results=null;editor(current)">返回编辑</button></div>
 <p class="warn">${preview?'仅演示版型、印花面和分配方案。示意图不反映实际比例、背景，简短标题未经 AI 生成。':'请逐张复核印花一致性、色差、文字、权属及实物匹配后再使用。'}</p>
 ${preview?'':`<a class="primary btn" style="margin-bottom:18px" href="${results[0].archive}" download>${icon(9)}下载全部素材 ZIP</a>`}
 <section class="output">${results.map((r,i)=>`<article class="glass panel"><h3>${r.store} · ${types[r.t]} · ${r.kind}</h3><p>${esc(r.title)}</p><div class="pair">${r.images.map((src,j)=>`<a href="${src}" download="${i+1}-${j+1}.${preview?'svg':'png'}"><img src="${src}" alt="${['黑','灰','白'][j]}色主图"></a>`).join('')}</div><div class="line" style="margin-top:12px"><small>${r.faces.map(f=>f.id+f.face).join(' / ')} · ${r.band}版 · ${r.title.length} 字符</small><button class="soft" onclick="copyTitle(${i})">复制标题</button></div></article>`).join('')}</section>`
 window.scrollTo(0,0)
}
async function copyTitle(i){try{await navigator.clipboard.writeText(results[i].title);toast('已复制')}catch{prompt('复制标题',results[i].title)}}
page(0)
restoreVariants()

if(typeof location!=='undefined'&&location.protocol!=='file:'){
 if(location.hash==='#selection'){
  history.replaceState(null,'',location.pathname)
  selectFlow()
 }else api('selection').then(v=>{
  if(v&&!batch&&!current&&!picked.size&&!dialog.open&&$('#mainCards')&&!$('.filter input').value)applyBatch(v)
 }).catch(()=>{})
}
