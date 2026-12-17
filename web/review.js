// Selection-only controls. Manual evidence stays in this browser for the current snapshot.
let selectionTab='all',previousTab='all',reviews={}
const labels={items:'入选',pending:'待核',reserve:'候补',rejected:'落选'}
function batchInfo(){
 if(!batch)return ''
 return `<div class="feed-note"><a href="${PodSelection.sourceUrl}" target="_blank" rel="noreferrer">Deviantly ↗</a><span>${esc(batch.start)} 至 ${esc(batch.end)} · ${batch.imported?'本地导入':batch.cached?'本地缓存':'在线获取'} · ${batch.stats.scanned} 款 · 预估销量</span></div>
 ${batch.warning?'<p class="warn">'+esc(batch.warning)+'</p>':''}`
}
function selectionTabs(){
 if(!batch)return ''
 const tabs={all:'全部',pending:'待核',items:'入选',rejected:'落选池'}
 if(batch.reserve.length)tabs.reserve='候补'
 if(pool.some(x=>x.manual))tabs.drafts='手动'
 return `<div class="poolTabs" role="group" aria-label="商品池筛选">${Object.entries(tabs).map(([key,label])=>
  `<button ${key==='rejected'?'id="rejected"':''} aria-pressed="${key===selectionTab}" aria-controls="mainCards" onclick="switchPool('${key}')">${label}<span>${poolList(key).length}</span></button>`).join('')}</div>`
}
function poolList(key){
 if(!batch)return pool
 if(key==='all')return [...batch.items,...batch.pending,...batch.reserve]
 if(key==='drafts')return pool.filter(x=>x.manual)
 return batch[key]
}
function switchPool(key){
 if(key==='rejected'){
  if(selectionTab==='rejected')key=previousTab
  else previousTab=selectionTab
 }
 selectionTab=key
 $('#poolTabs').innerHTML=selectionTabs()
 cards($('.filter input').value)
}
function toggleCard(button){
 const card=button.closest('.product-card'),details=card.querySelector('.item-summary')
 const open=details.hidden
 details.hidden=!open
 card.classList.toggle('expanded',open)
 button.setAttribute('aria-expanded',String(open))
 button.setAttribute('aria-label',open?'收起商品详情':'展开商品详情')
}
function evidenceSummary(x){
 const row=batch.snapshot.rows[x.index],audit=row?.audit
 if(!audit||batch.imported)return ''
 const e=reviewFor(x),h=audit.history
 const color=b=>b===true?'有':b===false?'无':'待核'
 const flags=['黑色'+color(e.black),'灰色'+color(e.gray)]
 const history=h?.exact?'命中历史文件':h?.similar?'有 '+h.similar+' 个相似图案，请核对':
  !h?.librarySize?'历史图库为空':h.coverMD5||h.artworkMD5?'未命中相同文件，仍需核对图案':'缺少指纹'
 const first=h?.firstSeen?new Date(h.firstSeen).toLocaleDateString('zh-CN'):'未记录'
 return `<div class="audit-note">
 <b>榜单 #${x.rank} · 核对记录</b>
 <p>${esc(x.leaf||'三级类目待核')} · ${flags.join(' / ')}</p>
 ${audit.colors?.length?`<details><summary>原品颜色选项（${audit.colors.length}）</summary>${esc(audit.colors.join('、'))}</details>`:''}
 ${x.seasonHints?.length&&!e.season?`<p>标题线索 · ${esc(x.seasonHints.join('、'))}，需确认是否绑定</p>`:''}
 ${x.salesMethod?`<p>销量依据 · ${esc(x.salesMethod)}</p>`:''}
 <p>本地首次发现 · ${esc(first)}</p>
 <p>${h?.artworkMD5?'原图案已建指纹':h?.coverMD5?'首图已建指纹':'指纹待补'} · ${esc(history)}</p>
 </div>`
}
function productInfo(x){
 const index=x.index,failed=x.status==='rejected'
 if(!x.status)return `<button class="soft full" onclick="start(${pool.indexOf(x)})">编辑商品</button>`
 const canEdit=x.id&&x.type&&x.code!=='DUPLICATE'
 const action=x.status==='pending'?'补充资料':'核对资料'
 return `${!confirmedTitle(x)?'<p class="name-note">仅显示榜单名称，完整名称待核实。</p>':''}
 ${failed?`<p class="fail-note"><b>落选原因 · ${esc(x.code)} · ${esc(x.rule)}</b><br>${esc(x.reason)}</p>`:''}
 ${x.missing?`<p><b>待核原因 · ${x.missing.length} 项</b><br>${esc(x.missing.map(k=>k==='完整原标题'?'核对店铺原标题':k).join('、'))}</p>`:''}
 ${!failed&&x.grade?`<p><b>${esc(x.grade)} 档 · ${x.windowDays===null?'常青':'可售 '+x.windowDays+' 天'}</b><br>${x.faces.map(f=>f.id+' '+f.face).join(' · ')}${x.backOnly?' · 连帽仅背印':''}
 ${x.unverifiedFaces.length?'<br>待核 '+esc(x.unverifiedFaces.join('、')):''}${x.reason?'<br>'+esc(x.reason):''}</p>`:''}
 ${!failed&&x.units3!=null?`<p>近 3 天 ${units(x.units3)} 件 · 趋势${esc(x.trend)}</p>`:''}
 ${evidenceSummary(x)}
 ${canEdit?`<button class="soft full" onclick="reviewItem(${index})">${action}</button>`:''}
 ${x.status==='selected'?`<button class="primary full" onclick="queueOne(${index})">加入裂变池 ${icon(4,16)}</button>`:''}
 ${x.code==='RISK'?`<button class="primary full" onclick="allowRisk(${index})">确认例外保留</button>`:''}`
}
function confirmedTitle(x){
 if(!x.status)return x.name
 const manual=reviewFor(x).fullTitle
 return x.shopTitle||(typeof manual==='string'?manual.trim():'')
}
function displayTitle(x){
 return confirmedTitle(x)||x.name||'未提供商品名称'
}
async function loadShopTitle(source,x){
 if(!x.id)return
 const info=await api('selection/title/'+x.id).catch(()=>null)
 if(batch!==source||!info?.title)return
 x.shopTitle=info.title
 const card=$('#product-'+x.index)
 if(!card){
  const query=$('.filter input')?.value.trim().toLowerCase()
  if(query&&x.shopTitle.toLowerCase().includes(query)&&poolList(selectionTab).includes(x))cards(query)
  return
 }
 card.querySelector('.product-name').textContent=x.shopTitle
 card.querySelector('.name-note')?.remove()
 card.querySelector('.product-photo').setAttribute('aria-label','打开原品 · '+x.shopTitle)
 const img=card.querySelector('img')
 if(img)img.alt=x.shopTitle
}
function evidenceKey(v){
 return 'aixp.pod.'+(v.imported?'file.':'online.')+v.dataTo
}
function applyBatch(v,restore=true){
 if(restore){
  reviews={}
  try{reviews=JSON.parse(localStorage.getItem(evidenceKey(v)))||{}}catch{}
 }
 const keep=!restore?[...picked].filter(x=>x.status).map(x=>x.index):[]
 const drafts=[...picked].filter(x=>x.manual)
 batch={...v,...PodSelection.select(v.snapshot,Date.now(),reviews)}
 picked.clear()
 for(const x of [...drafts,...keep.map(itemAt)])if(x)picked.add(x)
 pool=[...batch.items,...pool.filter(x=>x.manual)]
 selectionTab=previousTab='all'
 page(0)
 if(!batch.imported&&location.protocol!=='file:'){
  for(const key of Object.keys(labels))for(const x of batch[key])if(!confirmedTitle(x))loadShopTitle(batch,x)
 }
}
function reviewFor(x){
 return PodSelection.evidence(batch.snapshot.rows[x.index]||{},reviews[x.id])
}
function itemAt(index){
 for(const key of Object.keys(labels)){
  const item=batch[key].find(a=>a.index===index)
  if(item)return item
 }
}
function saveEvidence(x,e){
 const previous=reviews
 reviews={...reviews,[x.id]:e}
 try{applyBatch(batch,false)}catch(err){reviews=previous;toast(err.message);return}
 let suffix=''
 try{localStorage.setItem(evidenceKey(batch),JSON.stringify(reviews))}catch{suffix=' · 仅本页有效'}
 const result=itemAt(x.index)
 if(result.status!=='selected')switchPool(result.status)
 const label=result.status==='selected'?'入选 '+result.grade+' 档':result.status==='rejected'?'落选 · '+result.rule:labels[result.status]
 toast(label+suffix)
}
function allowRisk(index){
 const x=itemAt(index)
 if(x.code==='RISK'&&confirm(x.reason+' 确认仅在本次美区日期内例外保留？')){
  saveEvidence(x,{...reviewFor(x),exceptionDate:batch.today})
 }
}
function reviewItem(index){
 const x=itemAt(index),e=reviewFor(x)
 const choice=(key,title,yes='是',no='否')=>sel('ev_'+key,title,{'':'待核',yes,no},e[key]===true?'yes':e[key]===false?'no':'')
 const number=(key,title,v=e[key])=>fld('ev_'+key,title,v??'','type="number" min="0" step="any"')
 const leaves=Object.keys(PodSelection.leaves).filter(k=>PodSelection.leaves[k].includes(x.type))
 const templates=[x.type,...Object.keys(spec).filter(t=>t!==x.type)].map(t=>{
  const [id,...bounds]=spec[t]
  return `<details class="template" ${t===x.type||e.safe?.[t]?'open':''}><summary>${types[t]} · ${t===x.type?'原版型':'可选迁移'}</summary>
  <div class="fields">${['CREW','WASH'].includes(t)?sel('ev_flip'+t,'正面对应',{'':'待核',no:'面 1',yes:'面 2'},typeof e.flip?.[t]==='boolean'?(e.flip[t]?'yes':'no'):''):''}
  ${bounds.map((n,i)=>number(t+i,'S'+(id+Math.floor(i/2))+(i%2?' 高':' 宽')+' ≤ '+n+' cm',e.safe?.[t]?.[i])).join('')}</div></details>`
 }).join('')
 modal('核对选品资料',`<section id="evidence"><p>${esc(displayTitle(x))} · ${productLink(x)}</p>
 <small>按原品填写，未知项留空。仅保存到本浏览器的同一期榜单。近 7 天预估销量 ${units(x.units7)} 件。</small>
 <form id="reviewForm"><div class="fields">
 <div class="wide">${fld('ev_fullTitle','核实后的完整原标题',e.fullTitle||x.shopTitle,'placeholder="请对照原品填写完整标题"')}</div>
 ${fld('ev_shop','店铺名',x.shop)}${number('price','价格（美元）',x.price)}
 ${sel('ev_leaf','三级类目',{'':'待核',...Object.fromEntries(leaves.map(k=>[k,k]))},e.leaf)}
 ${fld('ev_listed','上架日期',e.listed,'type="date"')}
 <div class="wide">${fld('ev_image','封面原图链接',e.image,'type="url" placeholder="https://…"')}</div>
 ${sel('ev_history','历史查重',{'':'待核',new:'未重复',variant:'正常素材变体',file:'相同文件',design:'相同图案'},e.history)}
 ${number('units3','同口径近 3 天销量',e.units3??x.units3)}
 ${fld('ev_season','节日 / 季节（无绑定填常青）',e.season)}${fld('ev_end','结束日（常青免填）',e.end,'type="date"')}
 ${choice('official','R1 · 认证品牌店或官方店')}${choice('complete','R2 · 图案完整')}
 ${choice('black','R3 · 有黑色 SKU')}${choice('gray','R3 · 有灰色 SKU')}
 ${choice('contrast','R3 · 黑灰成图均合格')}${choice('extractable','R4 · 可干净提取')}
 <div class="wide">${number('ratio','图案宽高比（宽 ÷ 高，有原始像素或尺寸时可留空）')}</div>
 <div class="wide"><b>后续印花核验</b><p>首次筛选只需图案宽高比。印花安全区与 200 DPI 在后续步骤核验。</p></div>
 ${number('w','原印花宽（cm）')}${number('h','原印花高（cm）')}
 ${number('pxW','R5 · 原始宽（px）')}${number('pxH','R5 · 原始高（px）')}
 </div><p>工厂红线安全区 · 每边自动预留 1.5 cm。无实测数据请留空，连帽正面受限时核验背面。</p>
 ${tick('ev_sameBoth','普通 T 恤同图同尺寸双印（按较小面验证）',e.sameBoth===true)}
 ${templates}
 <button class="primary full" type="submit">保存并重新筛选</button></form></section>`)
 dialog.scrollTop=0
 $('#reviewForm').onsubmit=event=>{
  event.preventDefault()
  const read=k=>val('ev_'+k),num=k=>read(k)===''?null:Number(read(k))
  const next={safe:{},flip:{},sameBoth:on('ev_sameBoth')}
  for(const k of ['fullTitle','shop','leaf','listed','image','season','end','history'])next[k]=read(k)
  for(const k of ['price','units3','ratio','w','h','pxW','pxH'])next[k]=num(k)
  for(const k of ['official','complete','black','gray','contrast','extractable'])if(read(k))next[k]=read(k)==='yes'
  for(const t of Object.keys(spec)){
   const bounds=[0,1,2,3].map(i=>num(t+i))
   if(bounds.some(n=>n!==null))next.safe[t]=bounds
   if($('#ev_flip'+t)&&read('flip'+t))next.flip[t]=read('flip'+t)==='yes'
  }
  // Persist edits only. Do not turn prefilled values into manual evidence on every save.
  const auto=batch.snapshot.rows[x.index]?.audit?.fields||{}
  for(const k of Object.keys(auto))if(next[k]===auto[k])delete next[k]
  if(next.units3===x.units3&&x.salesMethod!=='同口径补录')delete next.units3
  dialog.close()
  saveEvidence(x,next)
 }
}
