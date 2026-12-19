// Local-only product image copies. Selection evidence and original media stay unchanged.
const picked=new Set(),tasks=[]
let visibleProducts=[],taskTab='all',variantDB,storageWarning='',studio
const newKey=()=>crypto.randomUUID()
const watermarks=[
 ['aixp','AIXP 标识','0 0 300 100','<rect x="3" y="7" width="294" height="86" rx="24" fill="#172b59" fill-opacity=".86"/><path d="M27 72 52 26H63L88 72H72L57 43 43 72Z" fill="#fff"/><path d="M51 72 58 58 65 72Z" fill="#91c4ff"/><text x="101" y="73" font-family="Arial,sans-serif" font-weight="900" font-size="63" letter-spacing="3" fill="white">AIXP</text>'],
 ['studio','圆形印章','0 0 200 200','<circle cx="100" cy="100" r="96" fill="#365790" fill-opacity=".86"/><g fill="none" stroke="white" stroke-width="3"><circle cx="100" cy="100" r="85"/><path d="M46 70H154M46 127H154"/></g><g text-anchor="middle" font-family="Arial" font-weight="bold" fill="white"><text x="100" y="58" font-size="17" letter-spacing="3">AIXP</text><text x="100" y="112" font-size="37">STUDIO</text><text x="100" y="151" font-size="18">✦ ✦ ✦</text></g>'],
 ['stars','星芒','0 0 200 200','<g fill="#ffb444" stroke="#b76430" stroke-width="3" stroke-linejoin="round"><path d="M85 22Q92 99 163 108Q92 114 85 190Q77 115 8 108Q78 98 85 22Z"/><path d="M157 4Q161 43 195 46Q160 51 157 88Q153 51 119 46Q153 41 157 4Z"/></g>'],
 ['orbit','星环','0 0 220 185','<g transform="rotate(-27 110 92)"><circle cx="110" cy="92" r="69" fill="#7065d6"/><ellipse cx="110" cy="92" rx="112" ry="24" fill="none" stroke="#afa9ff" stroke-width="11"/><path fill="#e6e1ff" d="M100 31 108 54 131 62 108 70 100 93 92 70 69 62 92 54Z"/></g>'],
 ['flower','小雏菊','0 0 200 200',Array.from({length:10},(_,i)=>`<ellipse cx="100" cy="49" rx="20" ry="43" fill="#fff4d9" stroke="#e4a766" stroke-width="2" transform="rotate(${i*36} 100 100)"/>`).join('')+'<circle cx="100" cy="100" r="35" fill="#ffad28"/><path d="M85 106Q100 123 115 106M89 94V89M111 94V89" stroke="#774615" stroke-linecap="round" stroke-width="5" fill="none"/>']
].map(([id,name,box,body])=>({id,name,src:svg('<g opacity=".92">'+body+'</g>',box),builtIn:true}))
const makeLayer=(asset,position=8)=>({...asset,position,opacity:60,size:asset.id==='aixp'?22:17})

function pickControl(x){
 const idx=visibleProducts.indexOf(x)
 if(!x.id||x.status==='rejected')return ''
 return `<label class="pick-box"><input type="checkbox" aria-label="勾选提取 ${esc(displayTitle(x))}" ${picked.has(x)?'checked':''} ${patternLinks.has(x.id)||queuedProduct(x.id)?'disabled':''} ${patternLinks.has(x.id)?'title="图案已入库"':''} onchange="pickProduct(${idx},this.checked)"><span></span></label>`
}
function pickProduct(index,yes){
 const x=visibleProducts[index]
 if(!x)return
 if(yes)picked.add(x);else picked.delete(x)
 updatePickBar()
}
function resetPicks(){
 picked.clear()
 document.querySelectorAll('.pick-box input').forEach(c=>c.checked=false)
 updatePickBar()
}
function updatePickBar(){
 const el=$('#pickBar')
 if(!el)return
 el.hidden=!picked.size
 if(!picked.size){el.innerHTML='';return}
 el.innerHTML=`<div class="picked-summary"><b>已选 ${picked.size} 款</b><button onclick="resetPicks()">清空</button></div>
 <label class="precise-option"><input type="checkbox" ${batchPrecise?'checked':''} onchange="batchPrecise=this.checked">精细识别</label>
 <small>${esc('默认直接提取，质检失败后精细重试。')}</small>
 <button class="primary" onclick="extractPicked()">${icon(3)}${queueRunning?'加入提取队列':'一键提取图案'}</button>`
}
function snapshotProduct(x){
 const {src,fallback}=cardPhoto(x)
 const label=x.status==='selected'?'入选':x.status==='rejected'?'落选':x.status==='pending'?'待核':x.status==='reserve'?'候补':x.sample?'示例':'手动'
 return {...x,localKey:productKey(x)||newKey(),name:displayTitle(x),label,original:x.status?displayTitle(x):x.original,
  src:src.startsWith('/api/selection/cover/')?'/api/selection/photo/'+x.id:src,thumb:src,fallback}
}
function queueOne(index){
 const x=itemAt(index)
 picked.delete(x)
 return submitProducts([snapshotProduct(x)])
}
function queuePicked(){
 if(!picked.size)return
 const products=[...picked].map(snapshotProduct)
 picked.clear()
 return submitProducts(products)
}

// Store a job's exact source and layers so that a retry never stacks over an earlier PNG.
function storageProblem(){
 storageWarning='浏览器存储不可用或已满，请及时下载本页结果。'
 if($('#variantStorage'))$('#variantStorage').textContent=storageWarning
}
function writeVariant(store,key,value){
 if(!variantDB)return Promise.resolve()
 return new Promise(resolve=>{
  try{
   const tx=variantDB.transaction(store,'readwrite'),s=tx.objectStore(store)
   if(value==null)s.delete(key);else s.put(value,key)
   tx.oncomplete=()=>resolve()
   tx.onabort=()=>{storageProblem();resolve()}
  }catch{storageProblem();resolve()}
 })
}
let ready=Promise.resolve()
function restoreVariants(){
 if(typeof indexedDB==='undefined'){storageProblem();return}
 ready=new Promise(resolve=>{
  const request=indexedDB.open('aixp-watermarks',1)
  request.onupgradeneeded=()=>{
   request.result.createObjectStore('tasks')
   request.result.createObjectStore('settings')
  }
  request.onerror=()=>{storageProblem();resolve()}
  request.onsuccess=()=>{
   variantDB=request.result
   const tx=variantDB.transaction(['settings','tasks'])
   const saved=tx.objectStore('settings').get('library'),savedTasks=tx.objectStore('tasks').getAll()
   tx.oncomplete=()=>{
    if(saved.result)watermarks.push(...saved.result.custom)
    for(const t of savedTasks.result){
     if(['running','queued'].includes(t.state)){
      t.state='waiting'
      if(t.aiStage==='drawing')t.aiStage='paused'
      else if(t.aiStage==='planning')t.aiStage='ready'
     }
     tasks.push(t)
    }
    tasks.sort((a,b)=>a.created-b.created)
    resolve()
    updatePickBar()
    renderTasks()
    refreshLamps()
   }
   tx.onabort=()=>{storageProblem();resolve()}
  }
 }).catch(storageProblem)
}
const rememberLibrary=()=>writeVariant('settings','library',{custom:watermarks.filter(a=>!a.builtIn)})
const saveTask=t=>writeVariant('tasks',t.key,t)
// Processing status is independent of the selection verdict and keyed by the source product.
const taskStates={idle:'未加入',waiting:'待设置',running:'裂变中',done:'裂变完成',failed:'裂变失败'}
const stateHints={idle:'尚未加入裂变池',waiting:'已加入裂变池，尚未生成结果',running:'正在生成预览',done:'已生成裂变结果',failed:'处理出错，请在裂变池检查图片'}
function productKey(p){
 if(p.id)return 'shop:'+p.id
 if(p.sample)return 'sample:'+p.core
 return p.localKey
}
function taskFor(p){
 const key=productKey(p)
 return key&&tasks.findLast(t=>productKey(t.product)===key)
}
function lamp(state='idle'){
 return `<span class="variant-lamp" data-state="${state}" title="${stateHints[state]}" aria-label="${stateHints[state]}">${taskStates[state]}</span>`
}
function refreshLamps(){
 document.querySelectorAll('.product-card .variant-lamp').forEach((el,i)=>{
  const x=visibleProducts[i]
  if(x)el.outerHTML=lamp(taskFor(x)?.state)
 })
}
function makeTask(product,created){
 return {key:newKey(),created,state:'waiting',product,layers:[]}
}
async function submitProducts(products){
 await ready
 const added=[]
 let created=Math.max(Date.now(),(tasks.at(-1)?.created||0)+1)
 for(const product of products){
  if(taskFor(product))continue
  const t=makeTask(product,created++)
  tasks.push(t)
  added.push(t)
 }
 taskTab='all'
 page(1)
 const skipped=products.length-added.length
 $('#joinNotice').textContent=[added.length?'已加入 '+added.length+' 款，等待单独设置':'',skipped?skipped+' 款已在池中，保留原状态':''].filter(Boolean).join(' · ')
 await Promise.all(added.map(saveTask))
}
function updateTask(t,state,error=''){
 t.state=state
 t.error=error
 refreshLamps()
 renderTasks()
 if(studio?.task===t&&$('#editorState'))$('#editorState').innerHTML=lamp(state)
 return saveTask(t)
}

async function sourceData(p){
 if(p.src?.startsWith('data:image/'))return p.src
 for(const src of new Set([p.src,p.fallback])){
  if(!src||!/^https:\/\/|^\/api\/selection\/photo\/\d+$/.test(src))continue
  try{
   const r=await fetch(src,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(22000)})
   if(!r.ok)continue
   const blob=await r.blob()
   if(blob.size<=12*1024*1024&&/^image\/(webp|png|jpeg|avif)$/.test(blob.type))return await readFile(blob)
  }catch{}
 }
 throw Error('无法读取商品首图，请重试或更换本地图片。')
}
function placement(layer,w,h,img){
 const factor=Math.min(w,h)*layer.size/100/Math.max(img.width,img.height)
 const width=img.width*factor,height=img.height*factor,pad=Math.min(w,h)*.04
 const x=layer.position%3,y=Math.floor(layer.position/3)
 return [x===0?pad:x===1?(w-width)/2:w-width-pad,y===0?pad:y===1?(h-height)/2:h-height-pad,width,height]
}
const defaults={exposure:0,crop:0,warmth:0,saturation:100}
const controls=[
 ['exposure','曝光',-1,1,0.1,' EV'],
 ['crop','居中裁剪',0,20,1,'%'],
 ['warmth','色温',-50,50,1,''],
 ['saturation','饱和度',0,150,1,'%']
]
function valueText(key,v){
 if(key==='warmth')return v===0?'原色':(v<0?'偏冷 ':'偏暖 ')+Math.abs(v)
 return (key==='exposure'&&v>0?'+':'')+v+controls.find(a=>a[0]===key)[5]
}
// Work on a canvas copy. A lookup table applies exposure in linear light.
function tonePixels(pixels,{exposure,warmth,saturation}){
 const gain=2**exposure,s=saturation/100
 const table=Array.from({length:256},(_,i)=>{
  const c=i/255,linear=(c<=.04045?c/12.92:((c+.055)/1.055)**2.4)*gain
  return 255*(linear<=.0031308?12.92*linear:1.055*linear**(1/2.4)-.055)
 })
 for(let i=0;i<pixels.length;i+=4){
  const r=table[pixels[i]],g=table[pixels[i+1]],b=table[pixels[i+2]]
  const gray=.2126*r+.7152*g+.0722*b
  pixels[i]=gray+(r-gray)*s+warmth*.6
  pixels[i+1]=gray+(g-gray)*s
  pixels[i+2]=gray+(b-gray)*s-warmth*.6
 }
}
function cropBox(image,crop){
 const width=Math.max(1,Math.round(image.width*(1-crop/100)))
 const height=Math.max(1,Math.round(image.height*(1-crop/100)))
 return [Math.floor((image.width-width)/2),Math.floor((image.height-height)/2),width,height]
}
async function composeImage(data,marks,limit=0,params=defaults){
 const image=typeof data==='string'?await loadImage(data):data
 check(image.width&&image.height&&image.width*image.height<=32000000,'原图过大或尺寸无效，请更换图片')
 const box=cropBox(image,params.crop)
 const scale=limit?Math.min(1,limit/Math.max(box[2],box[3])):1
 const canvas=document.createElement('canvas')
 const w=canvas.width=Math.max(1,Math.round(box[2]*scale)),h=canvas.height=Math.max(1,Math.round(box[3]*scale))
 const ctx=canvas.getContext('2d')
 check(ctx,'浏览器无法创建画布')
 ctx.imageSmoothingQuality='high'
 ctx.drawImage(image,...box,0,0,w,h)
 if(params.exposure||params.warmth||params.saturation!==100){
  const frame=ctx.getImageData(0,0,w,h)
  tonePixels(frame.data,params)
  ctx.putImageData(frame,0,0)
 }

 for(const layer of marks){
  const asset=await loadImage(layer.src)
  ctx.globalAlpha=layer.opacity/100
  ctx.drawImage(asset,...placement(layer,w,h,asset))
 }
 const png=limit?canvas.toDataURL('image/png'):await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
 check(png&&png!=='data:,','图片导出失败，请使用较小的原图')
 return {png,width:w,height:h}
}

async function localImage(file,asset=false){
 check(file&&/^image\/(png|jpeg|webp)$/.test(file.type),'请使用 PNG、JPEG 或 WebP 图片')
 check(file.size<=12*1024*1024,'单张图片不能超过 12 MB')
 const data=await readFile(file),img=await loadImage(data)
 check(img.width*img.height<=32000000,'图片尺寸过大，请使用 3200 万像素以内的图片')
 if(!asset||Math.max(img.width,img.height)<=1600)return data
 return (await composeImage(data,[],1600)).png
}

async function localProducts(input){
 const products=[]
 for(const file of input.files){
  try{
   const src=await localImage(file)
   products.push({localKey:newKey(),name:file.name.replace(/\.[^.]+$/,''),label:'本地图片',src,thumb:src})
  }catch(err){toast(err.message)}
 }
 input.value=''
 if(products.length)submitProducts(products)
}

function variantBoard(){
 main.innerHTML=`<section class="variant-heading line"><div><h1>裂变池</h1><p>选择一款商品设置参数，可本地调图，或先审核 AI 方案再生成。</p></div>
 <div class="group">${job||results?'<button onclick="nav(1);if(results)showResults();else editor(current)">查看高级任务</button>':''}<button onclick="page(0)">去商品池</button>
 <button class="soft" onclick="document.querySelector('#localProducts').click()">${icon(5)}导入商品图</button>
 <input hidden type="file" id="localProducts" accept="image/png,image/jpeg,image/webp" multiple onchange="localProducts(this)"></div></section>
 <p id="joinNotice" role="status"></p><p id="variantStorage" role="status">${esc(storageWarning)}</p>
 <div id="variantTabs"></div><div id="taskGrid" class="grid"></div>
 <section class="glass fail-section"><h3>裂变失败 <span id="failCount"></span></h3><div id="failedTasks"></div></section>`
 renderTasks()
}
function switchTasks(key){taskTab=key;renderTasks()}
function renderTasks(){
 if(!$('#variantTabs'))return
 const count=state=>tasks.filter(t=>t.state===state).length
 const list=tasks.filter(t=>t.state!=='failed'&&(taskTab==='all'||t.state===taskTab)).reverse()
 const failed=tasks.filter(t=>t.state==='failed').reverse()
 $('#variantTabs').innerHTML=`<div class="poolTabs" role="group" aria-label="裂变状态筛选">${['all','waiting','running','done'].map(k=>
  `<button onclick="switchTasks('${k}')" aria-pressed="${taskTab===k}">${taskStates[k]||'全部商品'}<span>${k==='all'?tasks.length:count(k)}</span></button>`).join('')}</div>`
 $('#taskGrid').innerHTML=list.map(taskMarkup).join('')||(taskTab==='all'&&failed.length?'':`<div class="glass empty task-empty">${icon(1,45)}<h3>${taskTab==='all'?'裂变池还是空的':'暂无'+taskStates[taskTab]+'的商品'}</h3>
 ${taskTab==='all'?'<p>在商品池批量勾选商品，也可直接导入本地图片。</p><button class="soft" onclick="page(0)">去选品 →</button>':''}</div>`)
 $('#failCount').textContent=failed.length
 $('#failedTasks').innerHTML=failed.map(taskMarkup).join('')||'<p>暂无失败任务</p>'
}
function taskMarkup(t){
 const p=t.product,i=tasks.indexOf(t),done=t.state==='done',busy=t.state==='running'
 const src=done?(t.bundles?.[t.latest]?.sets[0].images[0]||taskURL(t)):t.replacement||t.original||p.thumb
 const image=`<span class="no-thumb">${src?'加载图片…':'暂无首图'}</span>${src?`<img src="${esc(src)}" alt="${esc(p.name)}" referrerpolicy="no-referrer" style="opacity:0" onload="this.style.opacity=1" onerror="this.hidden=true;this.previousElementSibling.textContent='首图暂不可用'">`:''}`
 if(t.state==='failed')return `<article class="broken-task"><div>${image}</div><div>${lamp(t.state)}<h4>${esc(p.name)}</h4>${aiSteps(t.aiStage)}<p>${esc(t.error)}</p></div><div class="group">
 <button onclick="taskDetail(${i})">详情</button><button onclick="openStudio(${i})">${t.pendingAI&&t.aiStage==='drawError'?'继续生图':'重新设置'}</button><button aria-label="移除失败任务"  onclick="deleteTask(${i})">${icon(7,15)}</button></div></article>`
 const action=done||busy?'taskDetail':'openStudio'
 return `<article class="task-card glass card ${t.state}">
 <button class="task-photo" onclick="${action}(${i})" aria-label="${done?'查看结果':busy?'查看进度':'设置裂变'} · ${esc(p.name)}">${image}</button>
 <h3 class="product-name">${esc(p.name)}</h3>
 <div class="task-meta">${lamp(t.state)}<span>${esc(types[p.type]||p.label)}</span></div>
 ${aiSteps(t.aiStage)}
 <div class="task-actions"><button onclick="taskDetail(${i})">${done?'查看结果':'详情'}</button>
 ${busy?'<small>正在生成…</small>':`<button class="soft" onclick="openStudio(${i})">${done?'重新设置':'设置裂变'} ${icon(4,14)}</button>`}</div></article>`
}
function releaseURL(t){
 const url=downloadURLs.get(t.key)
 if(url)URL.revokeObjectURL(url)
 downloadURLs.delete(t.key)
}
function deleteTask(i){
 const t=tasks[i]
 if(!t||t.state==='running'||!confirm('从裂变池移除该商品及本地结果？商品池和原始文件不受影响。'))return
 tasks.splice(i,1)
 releaseURL(t)
 writeVariant('tasks',t.key,null)
 if(dialog.open)dialog.close()
 renderTasks()
 refreshLamps()
}
function taskDetail(i){
 const t=tasks[i],p=t.product
 const image=taskURL(t)||t.replacement||t.original||p.thumb
 modal(t.bundles?'裂变结果':t.png?'预览结果 · Demo':'商品详情',`<section class="task-detail" data-key="${t.key}">
 ${image?`<img class="task-big" src="${esc(image)}" alt="${esc(p.name)}" referrerpolicy="no-referrer" onerror="this.hidden=true">`:''}
 ${aiSteps(t.aiStage)} ${lamp(t.state)} ${t.png&&t.state!=='done'?'上次生成的结果':''}
 <div class="group">${t.png?`<a class="btn primary" href="${taskURL(t)}" download="${fileName(t)}">下载 PNG</a>`:''}
 ${t.state==='running'?'正在生成…':`<button class="soft" onclick="dialog.close();openStudio(${i})">${t.state==='waiting'?'设置裂变':'重新设置'}</button>
 <button class="remove-task" onclick="deleteTask(${i})">移出裂变池</button>`}</div>
 <h3>${esc(p.name)}</h3>
 <p>${esc([p.shop,p.label,types[p.type],p.units7!=null?'7 天预估 '+units(p.units7)+' 件':'',p.units3!=null?'3 天预估 '+units(p.units3)+' 件':'',p.trend,p.grade&&p.grade+' 档'].filter(Boolean).join(' · '))}
 ${p.url?' · '+productLink(p):''}</p>
 ${p.id?`<p>商品 ID ${esc(p.id)} · 榜单 #${esc(p.rank)}${p.price?' · $'+esc(p.price):''}${p.leaf?' · '+esc(p.leaf):''}</p>`:''}
 ${p.reason||p.missing?`<p class="source-review">${esc(p.label+'原因 · '+(p.reason||p.missing.join('、')))}</p>`:''}
 ${aiResults(t)} ${t.error?`<p class="fail-note">${esc(t.error)}</p>`:''}
 ${t.png?`<p>${t.params?'标准裂变 · '+controls.map(([k,n])=>n+' '+valueText(k,t.params[k])).join(' · '):'历史水印副本'} · ${t.width} × ${t.height} px</p>
 ${t.layers.length?`<p>水印 · ${esc(t.layers.map(a=>a.name).join('、'))}</p>`:''}<small>仅供预览，未完成生产素材质检。</small>`:''}
</section>`)
}

// Keep binary PNGs in IndexedDB and reuse one short URL for both preview and download.
const downloadURLs=new Map()
function taskURL(t){
 if(!t.png||typeof t.png==='string')return t.png
 if(!downloadURLs.has(t.key))downloadURLs.set(t.key,URL.createObjectURL(t.png))
 return downloadURLs.get(t.key)
}

function fileName(t){return 'AIXP-'+(t.product.id||'image')+'-'+t.key.slice(0,8)+'.png'}

const positionNames=['左上','上方','右上','左侧','居中','右侧','左下','下方','右下']
// SOP 5.2–5.5. Only the regular image adjustment demo has a handler.
const directions=['标准裂变','跨版型','二创']
function adjustmentInputs(params){
 return controls.map(([key,title,min,max,step])=>`<label class="adjust-row" for="edit-${key}">${title}<output id="value-${key}">${valueText(key,params[key])}</output>
 <input id="edit-${key}" type="range" min="${min}" max="${max}" step="${step}" value="${params[key]}" oninput="editValue('${key}',+this.value)"></label>`).join('')
}
function openStudio(index){
 const t=tasks[index]
 if(!t||t.state==='running')return
 const p=t.product,settings=t.draft||t
 const draft=settings.layers.map(a=>({...a}))
 const assets=[...watermarks]
 for(const l of draft)if(!assets.some(a=>a.id===l.id))assets.push(l)
 const s=studio={task:t,draft,active:draft[0]?.id,assets,params:{...defaults,...settings.params},revision:0,read:0}
 window.scrollTo(0,0)
 main.innerHTML=`<section id="markStudio">
 <div class="line studio-header"><div class="group"><button onclick="page(1)">‹ 裂变池</button><h2>裂变设置</h2><span id="editorState">${lamp(t.state)}</span></div>
 <div id="aiProgress" hidden></div><img id="compactPreview" alt="调图预览" hidden><button id="generateResult" class="primary" disabled onclick="generateResult()">${icon(3)}生成预览图</button></div>
 <div class="studio-grid">
 <section class="glass mark-preview"><div class="line"><h3>图片预览</h3><div class="compare"><button aria-pressed="false" onclick="compareImage(true)">原图</button><button aria-pressed="true" onclick="compareImage(false)">调整后</button></div></div>
 <div class="preview-area"><img id="markPreview" alt="当前商品预览" hidden><p id="previewHint">正在读取商品首图…</p></div>
 <div class="line preview-meta"><small id="previewSize"></small><div class="group"><button id="useOriginal" class="import-link" onclick="readSource(studio,null,true)" hidden>恢复原图</button><label class="btn change-source">更换图片<input hidden type="file" accept="image/png,image/jpeg,image/webp" onchange="readSource(studio,this.files[0]);this.value=''"></label></div></div>
 <h3 id="previewLabel" title="${esc(p.name)}">${esc(p.name)}</h3>
 <p id="editError" role="alert"></p><button id="reloadPhoto" hidden onclick="readSource(studio)">重试读取</button>
 <p id="variantStorage" role="status">${esc(storageWarning)}</p></section>
 <section class="glass mark-controls">
 <h3>裂变方向</h3>
 <div class="directions" role="radiogroup" aria-label="裂变方向">${directions.map((name,i)=>`<label><input type="radio" name="direction" value="${i}" onchange="chooseDirection(${i})" ${i?((location.protocol==='file:'||!['127.0.0.1','localhost'].includes(location.hostname))?'disabled':''):'checked'}><b>${name}</b><small>${i?((location.protocol==='file:'||!['127.0.0.1','localhost'].includes(location.hostname))?'需本地服务':i===1?'保留图案':'两套待测'):'本地调图'}</small></label>`).join('')}</div>
 <div id="aiControls" hidden></div><div id="localControls"><div class="line edit-heading"><h3>基础调图 <span class="tag">Demo</span></h3><button class="import-link" onclick="resetEdits()">恢复默认</button></div>
 <div id="adjustments">${adjustmentInputs(s.params)}</div>
 <small class="edit-help">裁剪按原比例缩小画面范围。色温和饱和度作用于整张图片，请核对主体是否完整。</small>
 <details class="optional-marks"><summary>水印与图案 <span id="layerCount"></span></summary>
 <div class="line"><h3>水印素材库</h3>
 <button class="soft" onclick="document.querySelector('#assetImport').click()">${icon(5,16)}导入素材</button></div>
 <input type="file" id="assetImport" hidden multiple accept="image/png,image/jpeg,image/webp" onchange="importMarks(this)">
 <p>点击素材可多选或取消，支持 PNG、JPEG、WebP。</p>
 <div id="assetTiles"></div><div id="layerEditor"></div><p id="assetError" role="alert"></p></details>
 <p class="demo-note">${t.png?'再次生成会更新已保存的预览图，原图保留。':'仅生成本地预览副本，保留原图。'}未制作标准黑灰主图或生产印花文件。</p></div>
 </section></div></section>`
 if(typeof IntersectionObserver!=='undefined'){
  s.observer=new IntersectionObserver(([entry])=>{
   if(studio===s)$('#compactPreview').hidden=entry.boundingClientRect.bottom>45
  },{rootMargin:'-45px 0px 0px 0px'})
  s.observer.observe($('.preview-area'))
 }
 renderMarks()
 return readSource(s).then(()=>{
  if(studio===s&&(t.pendingAI||t.aiStage==='planError')&&location.protocol!=='file:'){
   const index=(t.aiMode||t.pendingAI?.mode)==='cross'?1:2
   $('input[name=direction][value="'+index+'"]').checked=true
   chooseDirection(index)
  }
 })
}
function editValue(key,value){
 studio.params[key]=value
 $('#value-'+key).textContent=valueText(key,value)
 previewMarks()
}
function resetEdits(){
 studio.params={...defaults}
 studio.draft=[]
 studio.active=null
 $('#adjustments').innerHTML=adjustmentInputs(studio.params)
 renderMarks()
}
function rememberDraft(s){
 if(s.busy)return
 s.task.draft={params:{...s.params},layers:s.draft.map(a=>({...a}))}
 clearTimeout(s.timer)
 s.timer=setTimeout(()=>{s.timer=null;saveTask(s.task)},250)
}
function leaveStudio(){
 if(!studio)return
 studio.observer?.disconnect()
 if(studio.timer){
  clearTimeout(studio.timer)
  saveTask(studio.task)
 }
 studio=null
}
async function readSource(s,file,restore=false){
 if(!s||s.busy)return
 const read=++s.read
 s.revision++
 s.image=null
 s.preview=null
 $('#compactPreview').removeAttribute('src')
 $('#generateResult').disabled=true
 $('#editError').textContent=''
 $('#reloadPhoto').hidden=true
 $('#markPreview').hidden=true
 $('#previewHint').hidden=false
 $('#previewHint').textContent='正在读取图片…'
 $('#previewSize').textContent=''
 try{
  const t=s.task
  const data=file?await localImage(file):(!restore&&t.replacement)||t.original||await sourceData(t.product)
  const image=await loadImage(data)
  check(image.width&&image.height&&image.width*image.height<=32000000,'图片尺寸无效或过大，请选择 3200 万像素以内的图片。')
  if(studio!==s||read!==s.read)return
  s.image=image
  s.data=data
  if(file||restore){delete t.aiStage;delete t.pendingAI;if(s.mode)setStage(s,'ready');s.plan=null;if(s.mode)$('#aiPlan').innerHTML=''}
  if(file)t.replacement=data
  else if(restore)delete t.replacement
  if(!t.replacement)t.original=data
  $('#useOriginal').hidden=!t.replacement
  if((t.state==='failed'&&!t.pendingAI&&!t.aiStage)||file||restore)updateTask(t,'waiting')
  else saveTask(t)
  return previewMarks()
 }catch(e){
  if(studio===s&&read===s.read)showEditError(s,e)
 }
}
function showEditError(s,e){
 const message=e.message||'图片处理失败，请更换图片后再试。'
 updateTask(s.task,'failed',message)
 $('#editError').textContent=message
 $('#reloadPhoto').hidden=false
 $('#generateResult').disabled=true
 $('#markPreview').hidden=true
 $('#previewHint').hidden=false
 $('#previewHint').textContent='无法预览，请重试或更换图片'
}
function compareImage(original){
 const s=studio
 if(!s?.image||!s.preview)return
 document.querySelectorAll('.compare button').forEach((btn,i)=>btn.setAttribute('aria-pressed',String(original===(i===0))))
 $('#compactPreview').src=$('#markPreview').src=original?s.data:s.preview
 const [,,w,h]=cropBox(s.image,original?0:s.params.crop)
 $('#previewSize').textContent=w+' × '+h+' px'
}
async function previewMarks(){
 const s=studio,rev=++s.revision
 if(s.busy)return
 rememberDraft(s)
 if(!s.image)return
 $('#generateResult').disabled=true
 try{
  await new Promise(resolve=>requestAnimationFrame(resolve))
  if(studio!==s||s.revision!==rev)return
  const result=await composeImage(s.image,s.draft.map(l=>({...l})),850,{...s.params})
  if(studio!==s||s.revision!==rev)return
  s.preview=result.png
  compareImage(!!s.mode)
  $('#markPreview').hidden=false
  $('#previewHint').hidden=true
  $('#editError').textContent=''
  $('#reloadPhoto').hidden=true
  $('#generateResult').disabled=false
 }catch(e){if(studio===s&&s.revision===rev)showEditError(s,e)}
}
async function generateResult(){
 const s=studio
 if(!s?.image||!s.preview||s.busy||$('#generateResult').disabled||!$('input[name=direction][value="0"]').checked)return
 const t=s.task,params={...s.params},marks=s.draft.map(a=>({...a}))
 s.busy=true
 clearTimeout(s.timer)
 delete t.aiStage
 $('#generateResult').disabled=true
 $('#generateResult').textContent='生成中…'
 $('#markStudio').inert=true
 await updateTask(t,'running')
 try{
  const result=await composeImage(s.image,marks,0,params)
  releaseURL(t)
  Object.assign(t,result,{params,layers:marks,latest:'standard'})
  delete t.draft
  await updateTask(t,'done')
 }catch(e){
  await updateTask(t,'failed',e.message||'图片导出失败，请更换原图。')
 }
 const i=tasks.indexOf(t)
 if(studio===s){
  if(t.state==='done'){
   taskTab='all'
   page(1)
   taskDetail(i)
  }else{
   s.busy=false
   $('#markStudio').inert=false
   $('#generateResult').disabled=false
   $('#generateResult').textContent='重新生成'
   $('#editError').textContent=t.error
  }
 }else if(dialog.open&&$('.task-detail')?.dataset.key===t.key)taskDetail(i)
}

function toggleMark(i){
 const a=studio.assets[i],d=studio.draft,prior=d.findIndex(l=>l.id===a.id)
 if(prior>=0){
  d.splice(prior,1)
  if(studio.active===a.id)studio.active=d.at(-1)?.id
 }else{
  d.push(makeLayer(a,[8,0,2,6,4,1,7,3,5].find(p=>!d.some(l=>l.position===p))??4))
  studio.active=a.id
 }
 renderMarks()
}
async function importMarks(input){
 const state=studio,errors=[]
 for(const file of input.files){
  try{
   const src=await localImage(file,true)
   if(studio!==state||state.busy)return
   const asset={id:newKey(),src,name:file.name.replace(/\.[^.]+$/,'')}
   watermarks.push(asset)
   state.assets.push(asset)
   toggleMark(state.assets.length-1)
  }catch(err){errors.push(file.name+' · '+err.message)}
 }
 if(state!==studio)return
 input.value=''
 $('#assetError').textContent=errors.join('；')
 rememberLibrary()
}
function removeMark(i){
 const a=studio.assets[i]
 if(a.builtIn||!confirm('从素材库移除这个素材？已生成的图片会保留。'))return
 if(studio.draft.some(l=>l.id===a.id))toggleMark(i)
 studio.assets.splice(i,1)
 const ix=watermarks.findIndex(m=>m.id===a.id)
 if(ix!==-1)watermarks.splice(ix,1)

 rememberLibrary()
 renderMarks()
}
function renderMarks(){
 const {draft,active,assets}=studio
 $('#assetTiles').innerHTML=assets.map((a,i)=>`<div class="mark-tile"><button aria-pressed="${draft.some(l=>l.id===a.id)}" onclick="toggleMark(${i})"><span><img src="${esc(a.src)}" alt=""></span><small>${esc(a.name)}</small></button>
 ${a.builtIn?'':`<button class="remove-mark" aria-label="移除素材 ${esc(a.name)}" onclick="removeMark(${i})">×</button>`}</div>`).join('')
 const a=draft.find(l=>l.id===active)

 $('#layerCount').textContent=draft.length?draft.length+' 个图层':'未添加'
 $('#layerEditor').innerHTML=!a?'<p>未添加水印，直接使用调整后的图片。</p>':`<div class="layer-tabs">${draft.map((l,i)=>`<button aria-pressed="${a===l}" onclick="studio.active=studio.draft[${i}].id;renderMarks()">${esc(l.name)}</button>`).join('')}</div>
 <div class="layer-settings"><div><b>位置</b><div class="anchor-grid">${positionNames.map((n,i)=>`<button aria-label="${n}" title="${n}" aria-pressed="${i===a.position}" onclick="adjustMark('position',${i});renderMarks()"></button>`).join('')}</div></div>
 <div>${[['opacity','不透明度',5,100],['size','大小',5,80]].map(([key,title,min,max])=>`<label>${title}<output id="mark-${key}">${a[key]}%</output><input type="range" min="${min}" max="${max}" value="${a[key]}" oninput="adjustMark('${key}',+this.value)"></label>`).join('')}</div></div>`
 previewMarks()
}
function adjustMark(key,value){
 studio.draft.find(l=>l.id===studio.active)[key]=value
 if(key!=='position')$('#mark-'+key).textContent=value+'%'
 previewMarks()
}

function aiSteps(stage){
 if(!stage)return ''
 const states={
  ready:['待规划','待生图'],planning:['规划中','待生图'],planned:['规划完成','待确认'],
  drawing:['规划完成','生图中'],done:['规划完成','生图完成'],
  planError:['规划失败','待生图'],drawError:['规划完成','生图失败'],
  paused:['规划完成','生图暂停']
 }
 return '<div class="ai-steps" role="status">'+states[stage].map(label=>{
  const color=label.endsWith('中')?'blue':label.endsWith('完成')?'green':label.endsWith('失败')?'red':'gray'
  return `<span class="${color}">${label}</span>`
 }).join('')+'</div>'
}
function stageFor(t,mode){
 return t.aiMode===mode&&t.aiStage?t.aiStage:t.pendingAI?.mode===mode?'planned':t.bundles?.[mode]?'done':'ready'
}
function setStage(s,stage){
 s.task.aiStage=stage;s.task.aiMode=s.mode
 if(studio===s&&$('#aiProgress'))$('#aiProgress').innerHTML=aiSteps(stage)
}
function chooseDirection(n){
 const s=studio
 if(!s||s.busy)return
 s.plan=null
 s.mode=n===1?'cross':n===2?'remix':''
 $('#aiProgress').hidden=!n
 $('#aiProgress').innerHTML=n?aiSteps(stageFor(s.task,s.mode)):''
 $('#localControls').hidden=!!n
 $('#aiControls').hidden=!n
 $('#generateResult').hidden=!!n
 $('.compare').hidden=!!n
 compareImage(!!n)
 if(!n)return
 const p=s.task.product,remix=n===2
 const source=p.source||'manual'
 const options=(obj,value)=>Object.entries(obj).map(([k,v])=>`<option value="${k}" ${k===value?'selected':''}>${v}</option>`).join('')
 $('#aiControls').innerHTML=`<form id="aiInputs">
 <h3>${remix?'原版型 · 两套待测':'同图案 · 按店铺迁移'}</h3>
 <p>${remix?'分别改变造型与构图，保留原品主题和版型。':'每个店铺和目标版型生成一套，沿用同一份印花。'}每套含英文标题和黑灰主图。</p>
 <div class="fields"><label>原版型<select name="type">${options({TEE:types.TEE,CREW:types.CREW,HOOD:types.HOOD},p.type)}</select></label>
 <label>商品来源<select name="source">${options({manual:'手动 / 示例',deviantly:'Deviantly 榜单',rank:'销量榜单',shop:'店铺'},source)}</select></label></div>
 <div id="aiSlots"></div>
 <details><summary>主题与实物信息</summary>
 ${[['core','英文核心词'],['style','英文风格'],['audience','英文受众'],['holiday','英文节日']].map(([k,label])=>`<label>${label}<input name="${k}" value="${esc(k==='core'?Rules.titleCore(p.name,p.core):p[k]||'')}" placeholder="未填写时由模型判断"></label>`).join('')}
 <label>补充要求<textarea name="notes" maxlength="1200" placeholder="需要保留的文字、实物细节或创作要求"></textarea></label>
 <label>追加白款 · 可选<input name="white" placeholder="实物采样色，如 #F6F4EF"></label></details>
 <div class="fields"><label>印花面<select name="face">${options({front:'正面',back:'背面',both:'正背双面'},p.face)}</select></label>
 <label>图案宽度（cm）<input name="w" type="number" min="0.1" step="any" max="200" required value="${Number(p.w)||20}"></label></div>
 <label id="aiHeight">图案高度（cm）<input name="h" type="number" min="0.1" step="any" max="200" value="${Number(p.h)||20}" required></label>
 ${remix?'<label class="aiTick"><input name="verified" type="checkbox" required>原版型已经通过印花校验，来源为榜单或店铺</label>':`<label class="aiTick"><input name="production" type="checkbox">使用独立透明印花及实测安全区</label>
 <div id="aiFactory" hidden><label>透明 PNG 印花<input name="art" type="file" accept="image/png"></label><small>按印花宽度等比计算高度。填入红线内尺寸，每边另扣 1.5 cm。</small><div id="aiBounds"></div></div>`}
 <p class="demo-note">未提供独立印花与实测模板时仅生成视觉样稿。默认尺寸用于预估，二创新图案需另行抠图并复核印刷尺寸。</p>
 <label class="aiTick"><input name="rights" type="checkbox" required>已确认图案使用权、实物信息及印花面</label>
 <small id="aiModels">正在读取模型配置…</small>
 <button class="primary full" type="submit">分析原图并制定方案</button></form>
 <div id="aiMessage" role="status"></div><section id="aiPlan"></section>`
 const form=$('#aiInputs'),f=form.elements
 function slots(){
  if(remix)return
  $('#aiSlots').innerHTML=Object.entries(types).filter(([t])=>t!==f.type.value).map(([t,label])=>`<fieldset><legend>${label}</legend>${Object.entries(stores).filter(([,ts])=>ts.includes(t)).map(([store])=>`<label class="aiTick"><input type="checkbox" name="slot" value="${store}/${t}">${store}</label>`).join('')}</fieldset>`).join('')+`<label class="aiTick"><input type="checkbox" name="second">水洗棉已通过 7 天测试，可分配第二家店</label>`
  for(const el of form.querySelectorAll('[name=slot]'))el.onchange=bounds
  bounds()
 }
 function bounds(){
  const chosen=new Set(new FormData(form).getAll('slot').map(k=>k.split('/')[1]))
  for(const t of Object.keys(types)){
   const old=$('#factory'+t)
   if(old){old.hidden=!chosen.has(t);continue}
   if(chosen.has(t))$('#aiBounds').insertAdjacentHTML('beforeend',`<section id="factory${t}"><b>${types[t]}</b>
   ${['CREW','WASH'].includes(t)?`<label>正面对应<select name="flip${t}"><option value="">请选择</option><option value="1">面 1</option><option value="2">面 2</option></select></label>`:''}
   <div class="fields">${spec[t].slice(1).map((v,i)=>`<label>S${spec[t][0]+Math.floor(i/2)} ${i%2?'高':'宽'} (cm)<input type="number" step="any" name="${t}${i}" placeholder="上限 ${v}"></label>`).join('')}</div></section>`)
  }
 }
 slots();f.type.onchange=slots
 if(!remix)f.production.onchange=()=>{$('#aiFactory').hidden=!f.production.checked;$('#aiHeight').hidden=f.production.checked;f.h.disabled=f.production.checked}
 form.oninput=()=>{$('#aiPlan').innerHTML='';$('#aiMessage').textContent='';s.plan=null}
 form.onsubmit=e=>{e.preventDefault();prepareAI(s,form)}
 api('status').then(v=>{
  if(!form.isConnected)return
  const m=v.models
  $('#aiModels').textContent='读图 '+m.vision.model+' → 规划 '+m.llm.model+' → 出图 '+m.edit.model+'。分析会发送参考图和商品资料，最多 4 次模型请求，按服务商计费。'
 }).catch(()=>{if(form.isConnected)$('#aiModels').textContent='请使用本地 Node 工作台并配置模型。'})
 const saved=s.task.pendingAI
 if(saved?.mode===s.mode&&saved.sourceImage===s.data){
  s.plan=saved
  for(const k of ['type','source','core','style','audience','holiday','notes','white','face','w','h']){
   if(f[k]&&saved.input[k]!=null)f[k].value=saved.input[k]
  }
  slots()
  for(const el of form.querySelectorAll('[name=slot]'))el.checked=saved.sets.some(r=>el.value===r.store+'/'+r.t)
  if(!remix)bounds()
  f.rights.checked=true
  if(remix)f.verified.checked=true
  $('#aiMessage').textContent='已恢复上次方案，可直接继续生图，无需重新分析。'

  showAIPlan(s)
 }
}
async function prepareAI(s,form){
 if(s.busy)return
 if(!s.image){$('#aiMessage').textContent='请先加载商品图片或更换图片';return}
 const f=form.elements,d=new FormData(form),p=s.task.product
 const input={...Object.fromEntries(d),type:f.type.value,name:p.name,id:p.id,mode:s.mode,design:p.design,slots:d.getAll('slot'),w:+f.w.value,h:+f.h.value,rights:f.rights.checked,verified:!!f.verified?.checked,production:!!f.production?.checked,second:!!f.second?.checked,safe:{},flip:{}}
 delete input.art
 s.busy=true;$('#markStudio').inert=true
 const msg=$('#aiMessage')
 try{
  if(s.task.pendingAI&&!confirm('重新分析将替换尚未完成的方案及其中的图片，继续吗？'))return
  if(s.mode==='remix')check(input.source!=='manual','二创仅用于已核实的榜单或店铺原品')
  else{
   if(input.production){
    const file=f.art.files[0]
    check(file?.type==='image/png'&&file.size<=12*1024*1024,'请选择不超过 12 MB 的透明印花 PNG')
    input.art=await readFile(file)
    const art=await checkTransparent(input.art)
    input.h=input.w*art.height/art.width
    for(const k of input.slots){
     const t=k.split('/')[1]
     if(f['flip'+t])check(f['flip'+t].value,'请确认正面对应的模板编号')
     input.flip[t]=f['flip'+t]?.value==='2'
     input.safe[t]=[0,1,2,3].map(i=>+f[t+i].value)
    }
   }
   plan(input,input.production)
  }
  input.photo=(await composeImage(s.image,[],1440)).png
  msg.textContent='正在识别图案、规划构图并校验标题…'
  setStage(s,'planning')
  await updateTask(s.task,'running')
  const result=await api('variants',input)
  s.plan={...result,sourceImage:s.data,photo:input.photo,originalArt:input.art,colors:['#1C1C1C','#9C9C9C',...(input.white?[input.white]:[])]}
  s.task.pendingAI=s.plan;setStage(s,'planned');await updateTask(s.task,'waiting')
  if(studio===s){msg.textContent='';showAIPlan(s);$('#aiPlan').scrollIntoView({block:'nearest'})}
 }catch(e){msg.textContent=e.message;if(input.photo){setStage(s,'planError');await updateTask(s.task,'failed',e.message)}}
 finally{s.busy=false;if(studio===s)$('#markStudio').inert=false}
}
function showAIPlan(s){
 const a=s.plan,remix=a.mode==='remix'
 const count=a.sets.reduce((n,r)=>n+a.colors.length-(r.images?.length||0)+(remix&&!r.art?1:0),0)+(remix||a.originalArt||a.sets[0].art?0:1)
 $('#aiPlan').innerHTML=`<h3>${remix?'二创待测':'跨版型'} · ${a.sets.length} 套</h3>
 <p>${esc(a.summary)}</p><details><summary>原图识别结果</summary><p>${esc(a.vision)}</p></details>
 ${a.sets.map(r=>`<details open><summary>${r.store} · ${types[r.t]}</summary><small>${faceText(r)}</small><p>${esc(r.title)}</p><p>${esc(r.design)}</p><p>${esc(r.prompt)}</p></details>`).join('')}
 <p>${a.production?'已校验源图尺寸与安全区，成图待复核。':'视觉样稿 · 不含生产印花。'}将向 ${esc(a.models.edit.model)} 发送参考图和提示词，预计再调用 ${count} 次，可能产生费用。</p>
 <button class="primary full" onclick="renderAI()">${s.task.aiStage==='drawError'?'继续生图':'确认生成'} · ${count} 次出图</button>`
 const button=$('#aiPlan button'),label=button.textContent
 function tick(){
  if(!button.isConnected)return
  const left=Math.ceil(((s.task.retryAt||0)-Date.now())/1000)
  button.disabled=left>0
  button.textContent=left>0?'生图限流 · '+left+' 秒后可继续':label
  if(left>0)setTimeout(tick,1000)
 }
 tick()
 if(s.task.aiStage==='drawError')button.scrollIntoView({block:'center'})
}
function faceText(r){return r.faces.map(f=>f.id+' '+f.face+' '+f.w+' × '+f.h+' cm').join(' / ')}
async function aiBinary(path,body){
 const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 if(!res.ok){
  const data=await res.json().catch(()=>null)
  throw Object.assign(Error(data?.error||'本地服务异常 HTTP '+res.status),{retryAfter:data?.retryAfter})
 }
 return res.blob()
}
async function renderAI(){
 const s=studio,a=s?.plan,t=s?.task
 if(!a||s.busy||t.pendingAI!==a||t.retryAt>Date.now())return
 const msg=$('#aiMessage')
 s.busy=true;$('#markStudio').inert=true
 setStage(s,'drawing')
 await updateTask(t,'running')
 try{
  const config=(await api('status')).models.edit
  check(config.model===a.models.edit.model&&config.provider===a.models.edit.provider,'出图模型已变更，请重新制定方案')
  const remix=a.mode==='remix'
  async function draw(prompt,images){
   const blob=await aiBinary('models/edit',{prompt,images})
   const src=await readFile(blob)
   await loadImage(src)
   return src
  }
  for(const [i,r] of a.sets.entries()){
   msg.textContent='第 '+(i+1)+' 套 · 正在制作图案…'
   if(!r.art){
    r.art=a.originalArt||(!remix&&a.sets[0].art)||await draw((remix?'生成全新独立图案，显著改变原图案。':'只提取原印花，保持原图案、拼写、配色、比例完全一致，修复衣身褶皱干扰。')+'只输出一枚平面图案，不含衣物、人体、阴影、水印或边框。'+r.design,[a.photo])
    if(remix&&i&&r.art===a.sets[0].art){delete r.art;throw Error('两套图案完全重复，请重试第二套')}
    await saveTask(t)
   }
   r.images??=[]
   while(r.images.length<a.colors.length){
    const j=r.images.length,color=a.colors[j]
    msg.textContent='第 '+(i+1)+' 套 · 正在生成'+['黑','灰','白'][j]+'款主图…'
    const prompt=r.prompt+'\n必须执行以下约束。第一张是唯一印花依据，第二张仅参考原商品的摄影底型，忽略其图案和衣型。'+(j?'第三张是同套黑款，请保持构图和图案完全一致，仅替换衣身颜色。':'')+'制作一张 1:1 商品摄影主图，目标为'+types[r.t]+'，衣身基色 '+color+'，正背同框。严格按 '+faceText(r)+' 印制，未列面保持素面。完整保留第一张图案的全部细节和文字，等比缩放，图案外底色不印制。四边预留 1.5 cm，避开领口袖笼和下摆。不得绘制编号、辅助线、文字说明或水印。衣身完整，面料真实，自然柔光。'
    r.sentPrompts??=[];r.sentPrompts[j]=prompt
    const src=await draw(prompt,[r.art,a.photo,...r.images.slice(0,1)])
    check(!a.sets.some(x=>x.images?.includes(src)),'生成了完全重复的主图，请重试当前颜色')
    r.images.push(src);await saveTask(t)
   }
  }
  const {sourceImage,photo,originalArt,...bundle}=a
  t.bundles??={};t.bundles[a.mode]=bundle;t.latest=a.mode
  delete t.pendingAI;delete t.retryAt
  setStage(s,'done')
  await updateTask(t,'done')
  if(dialog.open&&$('.task-detail')?.dataset.key===t.key)taskDetail(tasks.indexOf(t))
  if(studio===s){taskTab='all';page(1);taskDetail(tasks.indexOf(t))}
 }catch(e){
  t.retryAt=e.retryAfter?Date.now()+e.retryAfter*1000:0
  setStage(s,'drawError')
  await updateTask(t,'failed',e.message)
  if(studio===s){msg.textContent=e.message+'。已保留完成的步骤。';showAIPlan(s);msg.scrollIntoView({block:'center'})}
 }finally{s.busy=false;if(studio===s)$('#markStudio').inert=false}
}
function aiResults(t){
 return Object.values(t.bundles||{}).map(a=>`<section class="ai-result"><h3>${a.mode==='cross'?'跨版型':'二创 · 待测'} · ${a.sets.length} 套</h3>
 <small>${a.production?'含实测尺寸印花，需核对工厂模板':'视觉样稿，缺少可生产的透明印花及最终尺寸复核'}。请复核图案、拼写、色差与实物一致性。</small>
 ${a.sets.map((r,i)=>`<h4>${r.store} · ${types[r.t]}</h4><small>${faceText(r)}</small><p>${esc(r.title)}</p><div class="ai-images">${[...r.images,r.art].map((src,j)=>`<a href="${src}" download="${i+1}-${j===r.images.length?'图案':['黑','灰','白'][j]}.${src.startsWith('data:image/jpeg')?'jpg':'png'}"><img src="${src}">${j===r.images.length?'图案':['黑款','灰款','白款'][j]} ↓</a>`).join('')}</div>
 <details><summary>查看方案与提示词</summary><p>${esc(r.design)}</p><p>${esc(r.prompt)}</p></details>`).join('')}
 ${!a.production?printUpload(a,t):''}
 <button class="soft full" onclick="downloadAI(${tasks.indexOf(t)},'${a.mode}',this)">下载本组 ZIP</button></section>`).join('')
}
async function downloadAI(i,mode,button){
 button.disabled=true
 try{
  const blob=await aiBinary('archive',tasks[i].bundles[mode]),link=document.createElement('a')
  link.href=URL.createObjectURL(blob);link.download='AIXP-'+mode+'.zip';link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 }catch(e){button.textContent=e.message}
 finally{button.disabled=false}
}
async function checkTransparent(src){
 const image=await loadImage(src)
 check(image.width*image.height<=32000000,'印花像素过大')
 const canvas=document.createElement('canvas')
 canvas.width=image.width;canvas.height=image.height
 const ctx=canvas.getContext('2d')
 ctx.drawImage(image,0,0)
 const pixels=ctx.getImageData(0,0,image.width,image.height).data
 let clear=false,ink=false
 for(let i=3;i<pixels.length&&!(clear&&ink);i+=4){clear||=pixels[i]===0;ink||=pixels[i]>0}
 check(clear&&ink,'请上传已抠图且含透明背景的独立印花')
 return image
}
function printUpload(a,t){
 const targets=[...new Set(a.sets.map(r=>r.t))]
 return `<details><summary>补交透明印花与工厂尺寸</summary>
 <form class="print-upload" onsubmit="event.preventDefault();attachPrints(this,${tasks.indexOf(t)},'${a.mode}')">
 <p>上传已核对的独立透明 PNG，宽度和模板红线尺寸按厘米填写。系统预留四边余量并校验 200 DPI。</p>
 ${a.sets.slice(0,a.mode==='cross'?1:2).map((r,i)=>`<label>${a.mode==='cross'?'共用图案':r.store}<input type="file" name="art${i}" accept="image/png" required></label><label>图案宽度<input name="width${i}" type="number" min="0.1" max="200" step="any" required></label>`).join('')}
 ${targets.map(t=>`<b>${types[t]}</b>${['CREW','WASH'].includes(t)?`<label>正面对应<select name="face${t}" required><option value="">请选择</option><option value="1">面 1</option><option value="2">面 2</option></select></label>`:''}
 <div class="fields">${spec[t].slice(1).map((v,i)=>`<label>S${spec[t][0]+(i>>1)} ${i%2?'高':'宽'}<input name="${t}${i}" type="number" step="any" placeholder="上限 ${v}"></label>`).join('')}</div>`).join('')}
 <button type="submit">校验并加入 ZIP</button><small role="status"></small></form></details>`
}
async function attachPrints(form,i,mode){
 const task=tasks[i],a=task.bundles[mode],f=form.elements
 try{
  const data=[],sets=[]
  for(const [j,r] of a.sets.entries()){
   const k=mode==='cross'?0:j,t=r.t,file=f['art'+k].files[0]
   check(file?.type==='image/png'&&file.size<=12*1024*1024,'请选择不超过 12 MB 的透明印花 PNG')
   if(!data[k]){
    const art=await readFile(file)
    data[k]={art,image:await checkTransparent(art)}
   }
   const {image,art}=data[k],w=+f['width'+k].value
   const safe={[t]:[0,1,2,3].map(n=>+f[t+n].value)},flip={[t]:f['face'+t]?.value==='2'}
   const faces=plan({type:a.input.type,source:a.input.source,w,h:w*image.height/image.width,safe,flip,face:a.input.face,slots:['Accu2店/'+t]},true)[0].faces
   check(faces.map(x=>x.face).join()===r.faces.map(x=>x.face).join(),'印花面已变化，请按实测版型重新生成主图')
   for(const face of faces)check(image.width>=face.px[0]&&image.height>=face.px[1],face.id+' 像素不足，至少需要 '+face.px.join(' × ')+' px')
   sets.push({...r,art,faces})
  }
  check(mode!=='remix'||sets[0].art!==sets[1].art,'请分别上传两款不同的二创图案')
  if(!confirm('请确认上传的印花、实际尺寸和印花面与主图一致。确认后更新本组文件。'))return
  a.sets=sets;a.production=true;await saveTask(task);taskDetail(i)
 }catch(e){form.querySelector('[role=status]').textContent=e.message}
}
