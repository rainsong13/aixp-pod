const test=require('node:test'),assert=require('node:assert/strict')
const {mkdtemp,rm}=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {select}=require('../web/selection'),{createSource}=require('../selection'),{handler}=require('../server')
const {plan}=require('../web/rules')
const now=Date.parse('2026-12-15T00:00:00Z')
const row={rank:1,product_id:'1732141251453686616',name:"Women's Garden Shirt",product_type:'t-shirt',shop_name:'Garden',price_usd:19,theme:'Flowers',design_style:'text',units:100,units_daily_14d:[...Array(7).fill(null),10,10,10,10,20,20,20]}
const data={market:'US',list:'pod',window:{start:'2026-12-08',end:'2026-12-14',days:7},data_to:'2026-12-14T09:00:00Z',rows:[row]}
const review={fullTitle:row.name,history:'new',official:false,leaf:'女士短袖',listed:'2026-10-15',image:'https://example.com/one.jpg',
 complete:true,black:true,gray:true,contrast:true,extractable:true,season:'常青',w:20,h:20,pxW:1600,pxH:1600,safe:{TEE:[28,38,28,38]}}
const daily=days=>[...Array(7).fill(null),...days]
const scan=(rows,clock=now,reviews={})=>select({...data,rows},clock,reviews)
const make=(n,e={},r={})=>({...row,rank:n,product_id:String(BigInt(row.product_id)+BigInt(n)),review:{...review,...e},...r})
const one=(e={},r={})=>scan([make(1,e,r)])
const fail=(e,r)=>one(e,r).rejected[0]
test('有效长 ID、原品链接、来源和日均趋势，完整资料才能入选',()=>{
 const x=scan([{...row,review,product_url:'javascript:alert(1)'}]).items[0]
 assert.equal(x.id,row.product_id)
 assert.equal(x.url,'https://shop.tiktok.com/view/product/'+x.id)
 assert.equal(x.original,row.name)
 assert.equal(x.audience,'Women')
 assert.equal(x.units3,60)
 assert.equal(x.trend,'上升')
 assert.equal(x.grade,'A')
 assert.equal(plan({...x,rights:true,tests:true,face:'front',w:10,h:10,slots:['Accu2店/TEE']}).length,1)
 const v=scan([row])
 assert.equal(v.items.length,0)
 assert.ok(v.pending[0].missing.includes('店铺认证'))
 assert.equal(v.pending[0].grade,undefined)
})
test('缺项停止判定、近 3 天数据不可猜测，支持同口径核实值',()=>{
 for(const d of [daily([0,null,10,10,null,20,20]),daily([1,2,3,4,5,6,7]),null,[]]){
  const x=one({official:true},{units_daily_14d:d,growth_7d:1}).pending[0]
  assert.equal(x.units3,null)
  assert.equal(x.trend,'待核')
 }
 assert.equal(one({units3:60},{units_daily_14d:null}).items[0].grade,'A')
 for(const units3 of [-1,101,40])assert.equal(one({units3}).pending.length,1)
 assert.equal(one({units3:50},{units_daily_14d:daily([null,60,0,0,null,null,null])}).pending.length,1)
 assert.equal(one({history:null}).pending[0].missing[0],'历史查重')
})
test('ID、版型、历史查重最先执行；每条扫描记录只有一个去向',()=>{
 const v=scan([row,row,make(2,{official:true},{product_type:'sticker'}),make(3,{history:'design',official:true}),make(4,{history:'variant'}),{...row,product_id:null}])
 assert.deepEqual(v.rejected.map(x=>x.code),['DUPLICATE','TYPE','HISTORY'])
 assert.equal(v.rejected[0].id,row.product_id)
 assert.equal(v.items.length,1)
 assert.equal(v.pending.length,2)
 assert.equal(v.stats.scanned,v.pending.length+v.items.length+v.rejected.length+v.reserve.length)
 assert.equal(fail({leaf:'男士卫衣'}).code,'CATEGORY')
})
test('R1–R5 短路，多个失败条件只返回最早一条，显示证据',()=>{
 const bad={official:true,complete:false,gray:false,extractable:false,pxW:500,pxH:500}
 for(const [k,code] of [['official','R1'],['complete','R2'],['gray','R3'],['extractable','R4'],['pxW','R5']]){
  const v=one(bad)
  assert.equal(v.rejected.length,1)
  assert.deepEqual(v.stats.excluded,{[code]:1})
  assert.ok(v.rejected[0].reason)
  assert.equal(v.rejected[0].grade,undefined)
  delete bad[k]
 }
 assert.match(fail({pxW:500,pxH:500}).reason,/500×500.*1575×1575/)
 assert.match(fail({black:false,gray:false}).reason,/黑色、灰色/)
 assert.equal(fail({contrast:false}).code,'R3')
 assert.equal(fail({safe:{TEE:[3,20,3,30]}}).code,'R2')
})
test('逐面扣除余量、双印取较小面，缺实测和缺源像素均待核，允许合格迁移面',()=>{
 assert.equal(one({safe:{}}).pending.length,1)
 assert.equal(one({pxH:null}).pending.length,1)
 assert.match(one({pxH:3200}).pending[0].missing.join('、'),/宽高比/)
 assert.equal(one({pxW:100,pxH:100,safe:{TEE:[28,38,null,null]}}).pending.length,1)
 const safe={TEE:[25,32,20,30]}
 const x=one({safe,pxW:1400,pxH:1400}).items[0]
 assert.deepEqual(x.faces.map(f=>f.id),['S2'])
 assert.deepEqual(one({safe,pxW:1400,pxH:1400,sameBoth:true}).items[0].faces.map(f=>f.width),[17,17])
 assert.deepEqual(one({safe:{TEE:[3,20,3,30],WASH:[23,28,23,29]},flip:{WASH:true}}).items[0].faces.map(f=>f.face),['背面','正面'])
})
test('连帽高竖图或缩放小于 65% 只保留背面，65% 正面可用',()=>{
 const hood={product_type:'hoodie'}
 for(const e of [{w:15,h:27,pxW:1500,pxH:2700},{w:20,h:20,safe:{HOOD:[15,24,24,26]}}]){
  const x=one({leaf:'女士卫衣',safe:{HOOD:[24,24,24,34]},...e},hood).items[0]
  assert.equal(x.backOnly,true)
  assert.deepEqual(x.faces.map(a=>a.id),['S6'])
 }
 assert.equal(one({leaf:'女士卫衣',safe:{HOOD:[16,24,24,26]}},hood).items[0].faces.length,2)
})
test('销量阈值、趋势边界和 C 档优先于时效',()=>{
 const trend=(units,units3)=>one({units3},{units,units_daily_14d:null})
 assert.equal(trend(70,70).items[0].grade,'A')
 for(const a of [9,11])assert.equal(trend(80+6*a,6*a).items[0].grade,'A-')
 assert.equal(trend(0,0).rejected[0].trend,'持平')
 assert.equal(trend(69,60).rejected[0].code,'C')
 assert.equal(fail({season:'圣诞',end:'2026-12-25'},{units_daily_14d:daily([20,20,20,20,10,5,5])}).code,'C')
})
test('按美东日期核验 21 天、可售 0、1、13、14 天和当日例外',()=>{
 const seasonal=end=>({season:'节日',end})
 const low={units:60,units_daily_14d:daily([0,0,0,0,20,20,20])}
 assert.equal(fail(seasonal('2027-01-03'),low).code,'C')
 assert.equal(fail(seasonal('2027-01-04'),low).code,'RISK')
 assert.equal(fail(seasonal('2026-12-25')).code,'EXPIRED')
 for(const end of ['2026-12-26','2027-01-07'])assert.equal(fail(seasonal(end)).code,'RISK')
 assert.equal(one(seasonal('2027-01-08'),low).items[0].grade,'B')
 const r=make(2,seasonal('2027-01-07'))
 const reviews={[r.product_id]:{...r.review,exceptionDate:'2026-12-14'}}
 assert.equal(scan([r],now,reviews).items.length,1)
 assert.equal(scan([r],now+86400000,reviews).rejected[0].code,'RISK')
 assert.equal(scan([{...r,review:reviews[r.product_id]}]).rejected[0].code,'RISK')
})
test('圣诞降档只在时效允许后执行，过期不能例外',()=>{
 const t=Date.parse('2026-12-16T15:00:00Z'),r=make(1,{season:'Christmas',end:'2026-12-28'})
 const reviews={[r.product_id]:{...r.review,exceptionDate:'2026-12-16'}}
 assert.equal(scan([r],t,reviews).items[0].grade,'B')
 reviews[r.product_id].end='2026-12-27'
 assert.equal(scan([r],t,reviews).rejected[0].code,'EXPIRED')
})
test('按档再按销量，B 每三级类目 3 个，日限 A/A- 三个、B 两个，超日限候补',()=>{
 const b=(n,units,leaf='女士短袖')=>make(n,{season:'节日',end:'2027-02-14',leaf,units3:20},{units,units_daily_14d:null})
 const v=scan([b(1,50),b(2,55),b(3,58),b(4,62),b(5,68,'运动T恤'),make(6,{units3:90},{units:210,units_daily_14d:null}),make(7),make(8),make(9)])
 assert.deepEqual(v.items.map(x=>x.rank),[7,8,9,5,4])
 assert.deepEqual(v.reserve.map(x=>x.rank),[6,3,2])
 assert.deepEqual(v.rejected.map(x=>[x.rank,x.code]),[[1,'B_LIMIT']])
 assert.deepEqual(v.stats.grades,{A:3,'A-':1,B:4})
})
test('拒绝错误市场、错误周期、失效数据及失真数字 ID',()=>{
 for(const patch of [{market:'UK'},{list:'dropship'},{window:{...data.window,days:30}},{rows:[]},{rows:[{...row,product_id:Number(row.product_id)}]}]){
  assert.throws(()=>select({...data,...patch},now))
 }
 assert.throws(()=>select(data,now+86400000*3),/72/)
})
async function tempFile(t){
 const dir=await mkdtemp(path.join(os.tmpdir(),'aixp-test-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 return path.join(dir,'pod.json')
}
test('合并并发请求，跨进程缓存，来源异常降级，超过时限停止返回',async t=>{
 const file=await tempFile(t)
 let calls=0,time=now
 const options={file,clock:()=>time,load:async()=>{if(++calls>1)throw Error('HTTP 503');return data}}
 const s=createSource(options)
 assert.equal(await s.cached(),null)
 const [a,b]=await Promise.all([s.get(),s.get()])
 assert.deepEqual(a,b)
 assert.equal(a.cached,false)
 const next=createSource(options)
 assert.equal((await next.get()).cached,true)
 assert.equal(calls,1)
 time+=31*60000
 assert.match((await next.get()).warning,/503/)
 time+=3*86400000
 assert.equal(await next.cached(),null)
 await assert.rejects(next.get(),/503/)
})
test('本地接口无需模型密钥，拒绝跨站请求，错误与空候选分开返回',async t=>{
 const file=await tempFile(t),source=createSource({file,clock:()=>now,load:async()=>({...data,rows:[{...row,product_type:'mug'}]})})
 const call=async(method,origin,provider=source)=>{
  let status,value
  await handler({headers:{host:'127.0.0.1:'+(process.env.PORT||8787),'content-type':'application/json',origin},method,url:'/api/selection'},
   {setHeader(){},writeHead(code){status=code},end(s){value=JSON.parse(s)}},provider)
  return {status,value}
 }
 assert.equal((await call('POST','https://example.com')).status,400)
 assert.equal((await call('GET')).value,null)
 const result=await call('POST')
 assert.equal(result.status,200)
 assert.deepEqual(result.value.items,[])
 assert.equal(result.value.rejected[0].code,'TYPE')
 assert.match(result.value.rejected[0].reason,/mug/)
 assert.equal((await call('GET')).value.cached,true)
 assert.equal((await call('POST',null,{get(){throw Error('test')}})).status,502)
})
test('导入榜单原图只由受信任 CDN 代理读取',async t=>{
 const original=global.fetch,seen=[]
 t.after(()=>{global.fetch=original})
 global.fetch=async(url,options)=>{
  seen.push({url,redirect:options.redirect})
  return new Response(Buffer.from([137,80,78,71,13,10,26,10]),{headers:{'Content-Type':'image/png'}})
 }
 const call=async url=>{
  let status,body
  const payload=Buffer.from(JSON.stringify({url}))
  const req={method:'POST',url:'/api/selection/imported-photo',headers:{host:'127.0.0.1:'+(process.env.PORT||8787),'content-type':'application/json'},async *[Symbol.asyncIterator](){yield payload}}
  await handler(req,{setHeader(){},writeHead(code){status=code},end(value){body=JSON.parse(value)}})
  return {status,body}
 }
 assert.equal((await call('https://example.com/print.png')).status,400)
 assert.equal(seen.length,0)
 const result=await call('https://img.ttcdn-us.com/print.png')
 assert.equal(result.status,200)
 assert.match(result.body.photo,/^data:image\/png;base64,/)
 assert.deepEqual(seen,[{url:'https://img.ttcdn-us.com/print.png',redirect:'error'}])
})
test('全批处理 1000 条独立商品，超过导入上限则拒绝',()=>{
 const rows=Array.from({length:1000},(_,i)=>({...row,rank:i+1,product_id:String(BigInt(row.product_id)+BigInt(i))}))
 assert.equal(scan(rows).pending.length,1000)
 assert.throws(()=>scan([...rows,row]),/榜单/)
})
test('允许前四天或后三天局部缺失，禁止把未知天数补零或忽略矛盾',()=>{
 for(const [values,n,via] of [
  [[null,null,1156,1315,1331,1587,1239],4157,'近 3 天逐日合计'],
  [[716,469,499,590,null,null,993],1650,'周销量减前 4 天合计']
 ]){
  const item=scan([{...row,units:n===4157?8882:3924,units_daily_14d:daily(values)}]).pending[0]
  assert.equal(item.units3,n)
  assert.equal(item.salesMethod,via)
 }
 for(const values of [[99,null,0,0,1,2,3],[40,20,30,5,8,null,9],[0,0,0,0,0,0,0],[5,30,null,20,5,null,9]]){
  const x=one({},{units_daily_14d:daily(values)}).pending[0]
  assert.equal(x.units3,null)
  assert.ok(x.issue)
 }
})
test('宽高比可完成基础采集，尺寸仅在 R2 使用，封面尺寸不算图案尺寸',()=>{
 const missing={w:null,h:null,pxW:null,pxH:null}
 assert.deepEqual(one(missing).pending[0].missing,['图案形状及宽高比'])
 assert.equal(fail({...missing,ratio:1.5,official:true}).code,'R1')
 assert.equal(fail({w:null,h:null,official:true}).code,'R1')
 assert.match(one({...missing,ratio:1.5}).pending[0].missing[0],/R2/)
 assert.equal(one({...missing,gray:false}).pending[0].grade,undefined)
 assert.equal(one({season:'',fullTitle:'Christmas Sweater'}).pending[0].seasonHints[0],'圣诞节')
})
