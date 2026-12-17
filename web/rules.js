const Rules=(()=>{
const types={TEE:'短袖 T 恤',CREW:'圆领卫衣',HOOD:'连帽卫衣',WASH:'水洗棉 T 恤'}
const stores={'叶豪1店':['TEE','CREW','HOOD'],'Accu2店':Object.keys(types),'Pod女装店':['CREW'],'运动2店':['CREW'],'大商2店':['HOOD'],'大商3店':['HOOD','WASH'],'大商4店':['HOOD'],'爱尔1店':['HOOD','CREW'],'爱尔2店':['HOOD','CREW']}
const spec={TEE:[1,31,41.5,30,40.1],CREW:[3,30,40.2,30,40.2],HOOD:[5,30,26.6,30,39.3],WASH:[7,34,46,34,45.9]}
const bg=['纯白平铺','纯白折叠摆拍','浅灰摄影布','木纹桌面','砖墙挂拍','大理石','豹纹','真人半身穿着','节日场景']
const bands={短:[95,130],中:[148,200],长:[222,250]}
function lengths(n){
 if(n<5)return [[],['中'],['短','长'],['中','短','长'],['中','短','长','长']][n]
 const a=[2,2,1].map((w,i)=>({i,n:Math.floor(n*w/5),r:n*w%5}))
 let left=n-a.reduce((s,x)=>s+x.n,0)
 for(const x of [...a].sort((x,y)=>y.r-x.r))if(left-->0)x.n++
 return a.flatMap(x=>Array(x.n).fill(['长','中','短'][x.i]))
}
function check(ok,msg){if(!ok)throw Error(msg)}
function fit(p,t,strict){
 const [id,...bounds]=spec[t], s=p.safe?.[t]||[]
 const flip=['CREW','WASH'].includes(t)&&p.flip?.[t]
 const side=i=>{
  const k=flip?1-i:i
  const [w,h]=[0,1].map(j=>{
   const max=bounds[k*2+j],v=Number(s[k*2+j])
   check((!strict&&!v)||(v>3&&v<=max),t+' S'+(id+k)+' 请填写实际安全区，须大于 3 且不超过 '+max+' cm')
   return (v||max)-3
  })
  return {id:'S'+(id+k),face:i?'背面':'正面',scale:Math.min(1,w/p.w,h/p.h)}
 }
 let faces=p.face==='back'?[side(1)]:p.face==='front'?[side(0)]:[side(0),side(1)]
 if(t==='HOOD'&&p.face!=='back'&&((p.h>26.6&&p.h>p.w)||faces[0].scale<.65))faces=[side(1)]
 const scale=Math.min(...faces.map(f=>f.scale))
 return faces.map((f,i)=>{
  const ratio=scale*(i?.7:1)
  const w=Math.floor(p.w*ratio*100+.00001)/100,h=Math.floor(p.h*ratio*100+.00001)/100
  check(w>0&&h>0,'印花尺寸过小')
  return {...f,w,h,px:[w,h].map(x=>Math.ceil(x*200/2.54))}
 })
}
function plan(p,strict=false){
 check(['TEE','CREW','HOOD'].includes(p.type)&&['manual','rank','shop','deviantly'].includes(p.source),'来源或原版型无效')
 check([p.w,p.h].every(x=>Number.isFinite(x)&&x>0&&x<=200)&&['front','back','both'].includes(p.face),'请检查印花尺寸和印花面')
 const rows=[],used={}
 const add=(t,store,kind)=>rows.push({t,store,kind,faces:fit(p,t,strict)})
 for(const key of new Set(p.slots)){
  const [store,t]=key.split('/')
  check(stores[store]?.includes(t)&&key===store+'/'+t,'店铺与品类不匹配')
  used[store]=(used[store]||0)+1
  check(used[store]<=2,store+' 最多选择两个品类')
  check(t!=='WASH'||p.second||!rows.some(r=>r.t===t),'水洗棉首轮最多一家店')
  add(t,store,t!==p.type?'迁移':rows.some(r=>r.t===t)?'裂变':'原版')
 }
 check(rows.length,'请至少分配一个店铺')
 for(const t of Object.keys(types)){
  const batch=rows.filter(r=>r.t===t),sizes=lengths(batch.length)
  batch.forEach((r,i)=>r.band=sizes[i])
 }
 return rows
}
const banned=/home[\s-]*alone|steel magnolias|grinch|kevin screaming|beto quintanilla|firearm enthusiasts|fansviral/i
function titleCore(name,core){
 if(core?.trim())return core.trim()
 const match=String(name||'').match(/(?:^|\s)['"‘“]([A-Za-z0-9][A-Za-z0-9 &'-]{1,60})['"’”](?=\s|[,.]|$)/)
 return match&&!banned.test(match[1])?match[1].trim():''
}
function missingWords(p,s){
 const normalized=s.toLowerCase()
 const missing=[]
 for(const [label,word] of [['核心词',p.core],['风格',p.style],['受众',p.audience]]){
  if(!word?.trim())continue
  const phrase=word.trim().toLowerCase()
  let pos=normalized.indexOf(phrase)
  while(pos>=0&&(/[a-z0-9]/.test(normalized[pos-1]||'')||/[a-z0-9]/.test(normalized[pos+phrase.length]||'')))pos=normalized.indexOf(phrase,pos+1)
  if(pos<0)missing.push({label,word:word.trim()})
 }
 if(!/\b(graphic|print|pattern|design|decal)\b/i.test(s))missing.push({label:'图案词',word:'Graphic'})
 return missing
}
function repairTitle(p,row,raw){
 if(typeof raw!=='string')return raw
 const s=raw.trim().replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[‐‑–—]/g,'-').replace(/\s*,\s*/g,', ').replace(/ +/g,' ')
 const missing=missingWords(p,s)
 if(!missing.length)return s
 const parts=s.split(', ')
 for(const {label,word} of missing){
  if(label==='受众')parts[parts.length-1]+=' for '+word
  else if(label==='风格'&&parts.length>1)parts[1]=word+' '+parts[1]
  else if(label==='图案词')parts[0]=parts[0].replace(/\b(T-Shirt|Tee|Hoodie|Sweatshirt|Top|Pullover|Shirt)\b/i,'Graphic $1')
  else parts[0]=word+' '+parts[0]
 }
 if(missingWords(p,parts.join(', ')).some(x=>x.label==='图案词'))parts[0]+=' Graphic'
 const candidate=parts.join(', ')
 if(candidate.length<=bands[row.band][1])return candidate
 // Drop only optional trailing clauses, and revalidate every remaining requirement.
 for(let j=parts.length-1;j>=2&&parts.length>3;j--){
  const shorter=parts.filter((_,k)=>k!==j).join(', ')
  try{validate(p,[row],[shorter]);return shorter}catch{}
 }
 return candidate
}
function validate(p,rows,titles){
 check(Array.isArray(titles)&&titles.length===rows.length,'标题数量不符')
 const seen={}
 rows.forEach(({t,band},i)=>{
  const s=titles[i], [min,max]=bands[band]
  check(typeof s==='string'&&s.length>=min&&s.length<=max,'第 '+(i+1)+' 条须为 '+min+'–'+max+' 字符')
  check(!banned.test(s)&&!/[|;.!?\n]| ,|,(?! [^ ])|  |[^\x20-\x7e]/.test(s)&&/^[A-Z0-9]/.test(s),'标题含禁词或格式不符')
  check(!/shinycoco|harsin/i.test(s.replace(p.brand||'','')),'存在待确认品牌')
  if(p.brand)check(s.split(p.brand).length<=2,'品牌重复')
  const has=x=>s.toLowerCase().includes(x.toLowerCase())
  const missing=missingWords(p,s)
  check(!missing.length,'第 '+(i+1)+' 条标题缺少'+missing.map(x=>x.label+'「'+x.word+'」').join('、'))
  if(p.holiday)check(p.holiday==='Christmas'?/christmas|xmas|holiday|festive/i.test(s):has(p.holiday),'缺少节日词')
  const tee=t==='TEE'||t==='WASH'
  check(!(tee?/hood|sweatshirt|pullover/i:t==='CREW'?/hood|\btee\b|t-shirt/i:/crew|round neck|\btee\b|t-shirt/i).test(s),'版型混写')
  if(t==='WASH')check(has('Washed'),'缺少水洗工艺')
  const terms=s.toLowerCase().match(tee?/\b(t-shirt|tee|crew neck shortsleeve|everyday top|top|shirt)\b/g:t==='CREW'?/\b(crewneck|crew neck|round neck|pullover|sweatshirt|top)\b/g:/\b(hoodie|pullover hoodie|hooded sweatshirt|pullover|sweatshirt)\b/g)||[]
  check(new Set(terms).size>=3&&terms.length<=4,'需要 3–4 个同品类版型词')
  const parts=s.toLowerCase().split(', '),key=[parts[0].split(terms[0])[0].trim(),terms.join('/'),parts.at(-1)]
  check(parts.length>=3&&!(seen[t]||[]).some(a=>a.filter((v,j)=>key[j]===v).length>=2),'同批标题需至少两处不同')
  ;(seen[t]??=[]).push(key)
 })
}
return {types,stores,spec,bg,bands,plan,lengths,check,validate,banned,titleCore,repairTitle,missingWords}
})()
if(typeof module!=='undefined')module.exports=Rules
