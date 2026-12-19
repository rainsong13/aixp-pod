const fs=require('node:fs')
const {randomUUID}=require('node:crypto')
const {createPatternAssets,inspectPng}=require('./pattern-assets')

const {sourcePhoto,transparentPrint}=require('./pattern-images')
const garments=['TEE','HOOD','CREW','WASH']
const placements=['正面','背面','左胸','右胸']
const extractionPrompt='Edit the single reference product photo. Extract ONLY the printed artwork on the garment as one independent, flat, front-facing graphic. Treat the photo as the exact visual source, not inspiration for a redesign. Preserve the visible composition, shapes, colors, line work, and every clearly readable letter in its original order; do not invent unreadable words or add new motifs. Remove the garment, person, fabric texture, folds, lighting, shadows, background, labels, watermarks and mockup effects. Keep the entire artwork uncropped, centered with a small clear margin. Output one high-resolution 1024×1024 RGBA PNG with genuine transparent alpha outside the artwork, not a white or checkerboard background. If alpha is unavailable, use a perfectly uniform solid background color absent from the artwork for local removal. No product photo, border, drop shadow or extra text. If your API returns text alongside the image, include a short JSON object with "kind" (artwork type) and "description" (visual theme, readable text, colors and layout).'
function imageAnalysis(bytes){
 const raw=bytes?.analysis
 if(typeof raw!=='string')return null
 try{
  const data=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1))
  if(typeof data.kind==='string'&&data.kind.trim()&&data.kind.length<=100&&typeof data.description==='string'&&data.description.trim()&&data.description.length<=2000)return data
 }catch{}
 return null
}
function createPatternWorkflow({assets=createPatternAssets(),models}){
 const jobs=new Map()
 let extractionTail=Promise.resolve()
 const pending=new Map()
 const imageData=id=>'data:image/png;base64,'+fs.readFileSync(assets.image(id)).toString('base64')
 function start(kind,run){
  const id=randomUUID(),job={id,kind,state:'running',progress:'正在准备',created:new Date().toISOString(),result:[]}
  jobs.set(id,job)
  Promise.resolve().then(()=>run(job)).then(()=>{job.state='done';job.progress='已完成'},e=>{job.state='failed';job.error=e.message;job.progress='已停止'})
  setTimeout(()=>jobs.delete(id),24*3600000).unref()
  return {id}
 }
 function extract(input){
  const productId=input?.product?.id
  if(productId&&pending.has(productId))return {id:pending.get(productId)}
  const precise=input?.precise===true
  if(!models.status.edit.configured)throw Error('请先配置图片编辑模型')
  if(precise&&!models.status.vision?.configured)throw Error('精细识别需配置支持读图的规划模型')
  const previous=extractionTail
  let release
  extractionTail=new Promise(resolve=>{release=resolve})
  const task=start('extract',async job=>{
   await previous
   try{await processPhoto(job,input,precise)}
   finally{if(productId)pending.delete(productId);release()}
  })
  jobs.get(task.id).progress='排队中'
  if(productId)pending.set(productId,task.id)
  return task
 }
 async function processPhoto(job,input,precise){
   job.progress='正在读取原商品图'
   const photo=await sourcePhoto(input?.photo)
   let info=null
   if(precise){job.progress='正在精细识别原图';info=await models.analyzePattern(photo,input.product||{})}
   let qualityError
   for(let attempt=0;attempt<2;attempt++){
    job.progress=attempt?'正在根据识别结果重试图案':'正在直接提取透明图案'
    const detail=info?' Specific extraction requirements: '+info.extraction.slice(0,2000):''
    const repair=attempt?' The previous output failed PNG quality inspection: '+qualityError.message+'. Fix this defect while preserving the original artwork.':''
    const output=await models.edit({prompt:extractionPrompt+detail+repair,images:[photo],quality:'high',size:'1024x1024',includeText:true})
    job.progress='正在处理生成图背景并检测质量'
    let bytes
    try{
     bytes=await transparentPrint(output)
     inspectPng(bytes)
     qualityError=null
    }catch(e){qualityError=e}
    if(!qualityError){
     const metadata=info||imageAnalysis(output)||{}
     const row=assets.add({bytes,type:'selected',kind:metadata.kind||'待分类',description:metadata.description||input.product?.name||'从原商品图提取的独立图案',product:input.product})
     job.result=[row.id];return
    }
    if(!attempt){
     if(!info){
      if(!models.status.vision?.configured)throw Error('首次图案未通过质量检测（'+qualityError.message+'）；请配置支持读图的规划模型以精细重试')
      job.progress='质量检测未通过，正在精细识别原图'
      info=await models.analyzePattern(photo,input.product||{})
     }
    }
   }
   throw Error('模型生成图未通过质检：'+qualityError.message)
 }
 function remix(id){
  const source=assets.get(id)
  if(!source)throw Error('来源图案不存在')
  if(!models.status.edit.configured||!models.status.llm.configured)throw Error('请先配置规划与图片编辑模型')
  return start('remix',async job=>{
   job.progress='正在规划 10 种二创图案'
   const root=assets.lineage(id).at(-1)
   const plan=await models.direct('你是 POD 图案设计师。参考原图案和市场信息，规划 10 种彼此明显不同且可生产的二创视觉方案。仅返回 JSON {"ideas":[{"kind":"图案类型","description":"中文视觉描述","instruction":"明确的图案视觉变化与画面细节"}]}，必须恰好 10 项。不要生成商品图，不使用未授权品牌。',JSON.stringify({source:source.description,market:{url:root.product_url,sales:root.sales,price:root.price,trend:root.trend}}))
   const ideas=plan?.ideas
   if(!Array.isArray(ideas)||ideas.length!==10||ideas.some(x=>typeof x.kind!=='string'||!x.kind.trim()||typeof x.description!=='string'||!x.description.trim()||typeof x.instruction!=='string'||!x.instruction.trim())||new Set(ideas.map(x=>x.description.trim())).size!==10)throw Error('AI 未返回 10 种不同的二创方案')
   const reference=imageData(id)
   for(let i=0;i<10;i++){
    job.progress='正在生成并筛选第 '+(i+1)+' / 10 种图案'
    let last
    for(let attempt=0;attempt<2;attempt++)try{
     const bytes=await models.edit({prompt:'基于参考独立图案创作新的 POD 印花。'+ideas[i].instruction+'。保持主题关联，但在构图、造型或配色上有显著变化。只输出独立平面图案，不含服装、模特、商品场景、阴影或水印。画布透明，输出高清 RGBA PNG，四周有透明边距。'+(attempt?' 必须修复透明背景、清晰度或重复问题。':''),images:[reference],quality:'high',size:'1024x1024'})
     const info=inspectPng(bytes)
     const close=assets.all().some(row=>row.sha256&&row.image_vector.length===info.vector.length&&require('./pattern-assets').similarity(row.image_vector,info.vector)>.998)
     if(close)throw Error('图案与资产库现有图案过于相似')
     const row=assets.add({bytes,type:'remix',kind:ideas[i].kind,description:ideas[i].description,sourceId:id})
     job.result.push(row.id);last=null;break
    }catch(e){last=e}
    if(last)throw Error('第 '+(i+1)+' 种图案未通过质量或去重检测：'+last.message)
   }
  })
 }
 async function planCombinations(id){
  const row=assets.get(id)
  if(!row)throw Error('图案不存在')
  if(!models.status.llm.configured)throw Error('请先配置规划模型')
  const root=assets.lineage(id).at(-1)
  const plan=await models.direct('你是 POD 商品规划师。针对独立图案，从服装款式 TEE、HOOD、CREW、WASH，衣身颜色和印花位置 正面、背面、左胸、右胸 中挑选 4–12 个最有价值的组合，考虑图案可读性、对比度和市场数据。仅返回 JSON {"combinations":[{"garment":"TEE","color":"#000000","placement":"正面","reason":"简短中文筛选理由"}]}。不生成图片。',JSON.stringify({description:row.description,market:{sales:root.sales,price:root.price,trend:root.trend}}))
  const rows=plan?.combinations
  if(!Array.isArray(rows)||rows.length<4||rows.length>12)throw Error('AI 未返回有效的商品组合')
  const unique=new Set()
  for(const x of rows){
   if(!garments.includes(x?.garment)||!/^#[0-9a-f]{6}$/i.test(x.color)||!placements.includes(x.placement)||typeof x.reason!=='string'||!x.reason.trim()||x.reason.length>300)throw Error('商品组合字段不完整')
   const key=[x.garment,x.color.toLowerCase(),x.placement].join('|');if(unique.has(key))throw Error('商品组合重复');unique.add(key)
  }
  return assets.saveCombinations(id,rows)
 }
 function makeProduct(id,input){
  const pattern=assets.get(id)
  if(!pattern)throw Error('来源图案不存在')
  if(!models.status.edit.configured)throw Error('请先配置图片编辑模型')
  const {garment,color,placement,title}=input||{}
  if(!garments.includes(garment)||!/^#[0-9a-f]{6}$/i.test(color)||!placements.includes(placement)||typeof title!=='string'||!title.trim()||title.length>200)throw Error('请填写有效的商品名称、款式、颜色和印花位置')
  return start('product',async job=>{
   job.progress='正在生成商品图'
   const names={TEE:'短袖 T 恤',HOOD:'连帽卫衣',CREW:'圆领卫衣',WASH:'水洗 T 恤'}
   const prompt=`制作一张清晰的 1:1 POD 商品主图。商品为${names[garment]}，衣身颜色 ${color}，在${placement}印制参考图案。参考图是唯一图案依据，必须保持全部图形、可辨文字、配色和比例，不重绘或添加元素。衣服完整居中，布料纹理真实，背景干净，光线自然；不要模特、水印、边框或说明文字。`
   const bytes=await models.edit({prompt,images:[imageData(id)],quality:'high',size:'1024x1024'})
   const row=assets.addProduct({patternId:id,title,garment,color,placement,bytes})
   job.result=[row.id]
  })
 }
 return {assets,jobs,extract,remix,planCombinations,makeProduct,status:id=>jobs.get(id)}
}
module.exports={createPatternWorkflow}
