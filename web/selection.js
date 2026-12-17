// Shared by the local service and the single-file importer. No model calls.
const PodSelection=(()=>{
 const {spec,banned}=typeof module==='undefined'?Rules:require('./rules')
 const sourceUrl='https://deviantly.ai/trending/pod',feedUrl=sourceUrl+'.json'
 const day=86400000
 const products=new Map([['t-shirt','TEE'],['hoodie','HOOD'],['sweatshirt','CREW']])
 const leaves={
  '女士短袖':['TEE'],'男士T恤':['TEE'],'运动T恤':['TEE'],
  '女士卫衣':['CREW','HOOD'],'女士毛衣与针织衫':['CREW'],
  '男士卫衣':['CREW','HOOD'],'男士毛衣与针织衫':['CREW'],'运动外套＆卫衣':['CREW','HOOD']
 }
 const count=n=>Number.isSafeInteger(n)&&n>=0
 const positive=n=>Number.isFinite(n)&&n>0
 const clean=v=>typeof v==='string'?v.trim().slice(0,1000):''
 const date=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s)
 const sum=a=>a.reduce((n,v)=>n+v,0)
 const reject=(x,code,rule,reason)=>({...x,status:'rejected',code,rule,reason})
 const pending=(x,...missing)=>({...x,status:'pending',missing})
 function sales(r,e){
  const daily=Array.isArray(r.units_daily_14d)&&r.units_daily_14d.length===14
   ?r.units_daily_14d.slice(-7).map(n=>count(n)?n:null):Array(7).fill(null)
  const units7=count(r.units)?r.units:null
  const verified=e.units3??r.units_3d
  const history=r.audit?.history?.previous
  let issue='',units3=null,salesMethod=''
  const partial=daily.includes(null)
  const needHistory=partial&&daily.slice(0,4).includes(null)&&daily.slice(-3).includes(null)&&verified==null
  let supplemented=false
  if(needHistory&&Array.isArray(history)&&history.length===7){
   if(daily.some((n,i)=>n!==null&&count(history[i])&&history[i]!==n))issue='历史记录与本期逐日销量冲突'
   else daily.forEach((n,i)=>{if(n===null&&count(history[i])){daily[i]=history[i];supplemented=true}})
  }
  const early=daily.slice(0,4),late=daily.slice(-3)
  const earlySum=sum(early),lateSum=sum(late)
  if(units7===null)issue='近 7 天销量缺失'
  else if(!daily.includes(null)&&sum(daily)!==units7)issue='逐日合计 '+sum(daily)+' 与周销量 '+units7+' 不符'
  else if(sum(daily)>units7)issue='已知逐日销量超过周销量'
  else if(verified!=null&&(!count(verified)||verified>units7))issue='近 3 天销量须在 0 至 '+units7+' 之间'
  else if(verified!=null&&(!late.includes(null)&&lateSum!==verified||lateSum>verified||
    earlySum>units7-verified||(!early.includes(null)&&earlySum!==units7-verified)))issue='近 3 天销量与已知逐日销量冲突'
  if(!issue){
   if(verified!=null){units3=verified;salesMethod='同口径补录'}
   else if(!late.includes(null)){units3=lateSum;salesMethod='近 3 天逐日合计'}
   else if(!early.includes(null)){units3=units7-earlySum;salesMethod='周销量减前 4 天合计'}
   else issue='逐日销量缺失，需同口径近 3 天销量'
   if(supplemented&&salesMethod)salesMethod+='（含历史同日数据）'
  }
  const first=units7-units3
  // Avoid rounding the daily averages before comparing the 0.9 and 1.1 thresholds.
  const trend=issue?'待核':40*units3>33*first?'上升':40*units3<27*first?'下降':'持平'
  return {daily,units7,units3,trend,issue,salesMethod}
 }

 // Independent faces. Missing templates cannot prove that all faces failed.
 function printAreas(type,e){
  const areas=[],unknown=[]
  for(const t of Object.keys(spec)){
   if(t!==type&&!Object.hasOwn(e.safe||{},t))continue
   const [base,...max]=spec[t],safe=e.safe?.[t]
   const needsMap=t==='CREW'||t==='WASH'
   if(needsMap&&typeof e.flip?.[t]!=='boolean'){unknown.push(t+' 正背面序');continue}
   const start=areas.length
   for(let i=0;i<2;i++){
    const id='S'+(base+i),w=safe?.[2*i],h=safe?.[2*i+1]
    if(t==='HOOD'&&!i&&e.h>26.6&&e.h>e.w)continue
    if(!positive(w)||!positive(h)||w>max[2*i]||h>max[2*i+1]){unknown.push(id+' 实测安全区');continue}
    const scale=Math.min(1,(w-3)/e.w,(h-3)/e.h)
    if(scale<=0||id==='S5'&&scale<.65)continue
    const front=needsMap&&e.flip[t]?i===1:i===0
    areas.push({type:t,id,face:front?'正面':'背面',width:e.w*scale,height:e.h*scale})
   }
   // A same-size T-shirt pair must fit the smaller measured face on both axes.
   if(t==='TEE'&&e.sameBoth===true&&areas.length===start+2){
    const pair=areas.slice(start)
    const width=Math.min(...pair.map(a=>a.width)),height=Math.min(...pair.map(a=>a.height))
    for(const a of pair)Object.assign(a,{width,height})
   }
  }
  return {areas,unknown}
 }

 function evidence(r,review){
  const fields={...r.audit?.fields}
  const manual=review??{...r.review,exceptionDate:null}
  for(const [k,v] of Object.entries(manual)){
   if(v!==''&&v!=null)fields[k]=v
  }
  if(r.audit?.history?.exact)fields.history='file'
  return fields
 }
 function seasonHints(name){
  const rules=[[/\b(?:christmas|xmas|santa claus)\b/i,'圣诞节'],[/\bthanksgiving\b/i,'感恩节'],
   [/\bfather['’]?s day\b/i,'父亲节'],[/\bmother['’]?s day\b/i,'母亲节'],[/\bhalloween\b/i,'万圣节'],
   [/\bvalentine['’]?s? day\b/i,'情人节'],[/\bnew year\b/i,'新年'],[/\bsummer\b/i,'夏季'],
   [/\bfall\b|\bautumn\b/i,'秋季'],[/\bwinter\b/i,'冬季'],[/\bspring\b/i,'春季']]
  return rules.filter(([re])=>re.test(name)).map(([,tag])=>tag)
 }
 function evaluate(x,r,e,today){
  if(!x.id)return pending(x,'缺少有效的字符串商品 ID')
  const kind=clean(r.product_type).toLowerCase()
  if(kind&&!x.type)return reject(x,'TYPE','版型范围','榜单类型为 '+kind+'，选品只接受短袖 T 恤、圆领卫衣和连帽卫衣。')
  if(e.history==='file'||e.history==='design')return reject(x,'HISTORY','历史查重',e.history==='file'?'历史库已有相同文件。':'历史库已有同一图案。')
  const leaf=clean(e.leaf)
  Object.assign(x,sales(r,e),{leaf,holiday:e.season==='常青'?'':clean(e.season),seasonHints:seasonHints(x.name)})
  if(leaf&&(!Object.hasOwn(leaves,leaf)||x.type&&!leaves[leaf].includes(x.type)))
   return reject(x,'CATEGORY','三级类目','“'+leaf+'”不在该原版型的目标类目内。')

  // Step 1. The public feed may abbreviate names and does not certify SKU or artwork.
  const missing=[]
  if(!x.type)missing.push('原版型')
  if(!clean(e.fullTitle))missing.push('完整原标题')
  if(!x.shop)missing.push('店铺名')
  if(typeof e.official!=='boolean')missing.push('店铺认证')
  if(!leaf)missing.push('三级类目')
  if(!x.price)missing.push('价格')
  if(!date(e.listed)||e.listed>today)missing.push('上架日期')
  if(!/^https?:\/\/[^/\s]+(\/\S*)?$/i.test(clean(e.image)))missing.push('封面原图链接')
  if(typeof e.extractable!=='boolean')missing.push('图案可提取性')
  if(typeof e.black!=='boolean'||typeof e.gray!=='boolean')missing.push('黑灰 SKU')
  if(x.issue)missing.push(x.issue)
  if(!clean(e.season)||e.season!=='常青'&&!date(e.end))missing.push('节日或季节结束日，或确认常青')
  // Step 1 needs a shape and an aspect ratio. A product photo is not the artwork.
  const ratios=[e.ratio,positive(e.w)&&positive(e.h)?e.w/e.h:null,
   positive(e.pxW)&&positive(e.pxH)?e.pxW/e.pxH:null].filter(positive)
  if(!ratios.length)missing.push('图案形状及宽高比')
  else if(ratios.some(v=>Math.abs(v/ratios[0]-1)>=.01))missing.push('原始像素与印花宽高比不一致')
  else {
   x.ratio=ratios[0]
   x.shape=x.ratio>=1.4?'横宽型':x.ratio<1?'竖长型':'方形或近方形'
  }
  if(missing.length)return pending(x,...missing,...(['new','variant'].includes(e.history)?[]:['历史查重']))

  // Step 2. Stop at the first failure. Do not convert an unknown into a rejection.
  if(e.official)return reject(x,'R1','店铺认证','已确认是平台认证品牌店或官方店。')
  if(e.complete===false)return reject(x,'R2','图案完整性','原图案不完整。')
  if(e.complete!==true)return pending(x,'图案完整性')
  if(!positive(e.w)||!positive(e.h))return pending(x,'R2 印花面核验需印花实际宽高（cm）')
  const {areas,unknown}=printAreas(x.type,e)
  if(!areas.length){
   if(unknown.length)return pending(x,...unknown)
   return reject(x,'R2','印花安全区','扣除每边 1.5 cm 后，所有计划印花面均无法容纳完整图案。')
  }
  if(!e.black||!e.gray)return reject(x,'R3','黑灰 SKU','缺少'+[!e.black?'黑色':'',!e.gray?'灰色':''].filter(Boolean).join('、')+' SKU。')
  if(e.contrast===false)return reject(x,'R3','黑灰成图','图案无法在黑、灰两色衣身上均合格成图。')
  if(e.contrast!==true)return pending(x,'黑灰成图可用性')
  if(!e.extractable)return reject(x,'R4','图案提取','已核实原图案无法干净提取。')
  if(![e.pxW,e.pxH].every(n=>count(n)&&n>0))return pending(x,'图案原始像素')
  const required=areas.map(a=>({...a,px:[a.width,a.height].map(n=>Math.ceil(n*200/2.54-1e-9))}))
  const faces=required.filter(a=>e.pxW>=a.px[0]&&e.pxH>=a.px[1])
  if(!faces.length){
   if(unknown.length)return pending(x,...unknown)
   return reject(x,'R5','印花分辨率','原图 '+e.pxW+'×'+e.pxH+' px，未达到 200 DPI。'+required.map(a=>a.id+' 至少 '+a.px.join('×')+' px').join('，')+'。')
  }
  x.faces=faces
  x.unverifiedFaces=unknown
  x.backOnly=faces.some(f=>f.id==='S6')&&!faces.some(f=>f.id==='S5')

  // Steps 3–4. The raw 21-day distance and the post-delivery window are distinct.
  const days=x.holiday?(Date.parse(e.end)-Date.parse(today))/day:null
  x.windowDays=days===null?null:days-11
  let grade
  if(x.units7>=70){
   if(x.trend==='下降')return reject(x,'C','销量下降','近 3 天日均 '+(x.units3/3).toFixed(2)+' 件，前 4 天日均 '+((x.units7-x.units3)/4).toFixed(2)+' 件，比值低于 0.9。')
   grade=x.trend==='上升'?'A':'A-'
  }else{
   if(days===null||days<21)return reject(x,'C','日均销量不足','7 天售出 '+x.units7+' 件，日均不足 10 件，'+(days===null?'常青款无远期节日窗口。':'距结束日 '+days+' 天，少于 21 天。'))
   grade='B'
  }
  if(days!==null){
   const reason=x.holiday+' 于 '+e.end+' 结束，扣除生产和物流 11 天后可售 '+x.windowDays+' 天。'
   if(x.windowDays<=0)return reject(x,'EXPIRED','可售窗口已关闭',reason)
   if(x.windowDays<14&&e.exceptionDate!==today)return reject(x,'RISK','高风险时效',reason+'不足 14 天，默认淘汰。')
   if(today.slice(5)>='12-16'&&/圣诞|christmas|xmas/i.test(x.holiday))grade='B'
  }
  if(!['new','variant'].includes(e.history))return pending(x,'历史查重')
  return {...x,status:'selected',grade}
 }

 function select(data,now=Date.now(),reviews={}){
  const w=data?.window,cutoff=Date.parse(data?.data_to)
  if(data?.market!=='US'||data.list!=='pod'||w?.days!==7||!date(w.start)||!date(w.end)||
   Date.parse(w.end)-Date.parse(w.start)!==6*day||typeof data.data_to!=='string'||!Number.isFinite(cutoff)||
   Math.abs(cutoff-Date.parse(w.end))>2*day||cutoff>now+3600000||
   !Array.isArray(data.rows)||!data.rows.length||data.rows.length>1000)
   throw Error('美区 POD 榜单为空或格式已变化，请核对数据源')
  if(now-cutoff>3*day)throw Error('榜单数据已超过 72 小时，请等待来源更新')
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(now)
  const seen=new Map(),items=[],waiting=[],rejected=[],reserve=[],passed=[]
  for(const [index,raw] of data.rows.entries()){
   const r=raw||{},id=typeof r.product_id==='string'&&/^\d{15,22}$/.test(r.product_id)?r.product_id:''
   const rank=count(r.rank)&&r.rank?r.rank:index+1
   if(id&&seen.has(id)){
    rejected.push(reject({id,rank,index,name:clean(r.name),shop:clean(r.shop_name),url:seen.get(id).url},'DUPLICATE','商品 ID 重复','与榜单 #'+seen.get(id).rank+' 相同，保留首次记录。'))
    continue
   }
   const e=evidence(r,reviews[id])
   const name=clean(e.fullTitle)||clean(r.name),theme=clean(r.theme),style=clean(r.design_style)
   const core=theme&&!/^other$/i.test(theme)?theme.split(/[,(&]/)[0].trim():''
   const audience=/\bunisex\b/i.test(name)?'Unisex':/\bgirls?\b/i.test(name)?'Girls':/\bboys?\b/i.test(name)?'Boys':
    /\bwomens?\b/i.test(name)?'Women':/\bmens?\b/i.test(name)?'Men':'Unisex'
   const x={source:'deviantly',id,index,rank,url:id?'https://shop.tiktok.com/view/product/'+id:'',
    name,original:name,type:products.get(clean(r.product_type).toLowerCase()),shop:clean(e.shop)||clean(r.shop_name),theme,audience,
    core:/^[ -~]+$/.test(core)&&!banned.test(core)?core:'',
    style:style==='text'?'Typography':style==='illustration'?'Illustration':style==='photo'?'Photographic':'',
    design:/christian|faith/i.test(theme)?'religion':style==='text'?'text':'graphic',
    personalized:r.is_personalized===true,price:positive(e.price)?e.price:positive(r.price_usd)&&!r.price_flag?r.price_usd:null,
    dataTo:data.data_to,units7:count(r.units)?r.units:null}
   if(id)seen.set(id,x)
   const result=evaluate(x,r,e,today)
   if(result.holiday)result.design='festival'
   if(result.status==='rejected')rejected.push(result)
   else if(result.status==='pending')waiting.push(result)
   else passed.push(result)
  }
  if(!seen.size)throw Error('榜单缺少有效商品 ID，请核对来源格式')
  const order={'A':0,'A-':1,'B':2}
  const hoodie=x=>Number(x.faces?.some(f=>f.type==='HOOD')||false)
  const byVolume=(a,b)=>b.units7-a.units7||hoodie(b)-hoodie(a)||a.rank-b.rank
  passed.sort((a,b)=>order[a.grade]-order[b.grade]||byVolume(a,b))
  waiting.sort((a,b)=>Number(!!a.issue)-Number(!!b.issue)||byVolume(a,b))
  const byLeaf=new Map(),grades={A:0,'A-':0,B:0}
  for(const x of passed){
   const potential=x.grade==='B',n=byLeaf.get(x.leaf)||0
   if(potential&&n>=3){
    rejected.push(reject(x,'B_LIMIT','B 档类目上限',x.leaf+' 已优先保留日均销量最高的 3 款 B 档商品。'))
    continue
   }
   if(potential)byLeaf.set(x.leaf,n+1)
   const full=potential?grades.B>=2:grades.A+grades['A-']>=3
   grades[x.grade]++
   if(full)reserve.push({...x,status:'reserve',reason:potential?'B 档当日 2 款已满':'A 和 A- 当日合计 3 款已满'})
   else items.push(x)
  }
  const excluded={}
  for(const x of rejected)excluded[x.code]=(excluded[x.code]||0)+1
  const stats={scanned:data.rows.length,excluded,grades,selected:items.length,pending:waiting.length,rejected:rejected.length,reserve:reserve.length}
  return {items,pending:waiting,rejected,reserve,stats,today,start:w.start,end:w.end,dataTo:data.data_to,snapshot:data}
 }
 return {sourceUrl,feedUrl,select,leaves,evidence}
})()
if(typeof module!=='undefined')module.exports=PodSelection
