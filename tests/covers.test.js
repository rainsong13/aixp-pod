const test=require('node:test'),assert=require('node:assert/strict')
const {mkdtemp,rm}=require('node:fs/promises'),path=require('node:path'),os=require('node:os')
const {resolveCover,createCovers}=require('../selection'),{handler}=require('../server')
const id='1732141251453686616',cdn='https://p16-oec-general.ttcdn-us.com/product.webp?a=7&b=8'
const page=html=>new Response(html,{headers:{'content-type':'text/html; charset=utf-8'}})
test('按商品 ID 访问同一原品页，取第一张分享图，解码 CDN 参数',async()=>{
 let visits=0
 const image=await resolveCover(id,async(url,options)=>{
  visits++
  assert.equal(options.redirect,'manual')
  assert.equal(url.origin,'https://shop.tiktok.com')
  assert.ok(url.pathname.endsWith('/'+id))
  if(visits===1)return new Response(null,{status:301,headers:{location:'/us/pdp/shirt/'+id}})
  return page('<meta content="'+cdn.replace('&','&amp;')+'" property="og:image"><meta property="og:image" content="https://p16.ttcdn-us.com/other.webp">')
 })
 assert.equal(image,cdn)
 assert.equal(visits,2)
})
test('验证页、跨站跳转、串款和非图片域名均不返回其他图片',async()=>{
 for(const location of ['https://other.example/'+id,'/us/pdp/other/1234567890123456789']){
  assert.equal(await resolveCover(id,async()=>new Response(null,{status:302,headers:{location}})),null)
 }
 for(const html of ['<title>Security Check</title>','<meta property="og:image" content="https://p16.ttcdn-us.com.example.org/bad">','</head><meta property="og:image" content="'+cdn+'">'])
  assert.equal(await resolveCover(id,async()=>page(html)),null)
})
test('同一首图合并请求，重启后可复用缓存，过期后重读',async t=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'aixp-covers-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 let calls=0,clock=1000
 const options={file:path.join(dir,'covers.json'),load:async()=>{calls++;return cdn},clock:()=>clock}
 const first=createCovers(options)
 assert.deepEqual(await Promise.all([first(id),first(id)]),[cdn,cdn])
 const next=createCovers(options)
 assert.equal(await next(id),cdn)
 assert.equal(calls,1)
 clock+=6*3600000
 assert.equal(await next(id),cdn)
 assert.equal(calls,2)
})
test('本地首图接口只服务当前榜单 ID，缺图返回 404',async()=>{
 const source={cached:async()=>({snapshot:{rows:[{product_id:id}]}})}
 const call=async(key,cover)=>{
  let status,headers
  await handler({method:'GET',url:'/api/selection/cover/'+key,headers:{host:'127.0.0.1:'+(process.env.PORT||8787)}},
   {setHeader(){},writeHead(code,h){status=code;headers=h},end(){}},source,cover)
  return {status,headers}
 }
 const res=await call(id,async()=>cdn)
 assert.equal(res.status,302)
 assert.equal(res.headers.Location,cdn)
 assert.equal((await call(id,async()=>null)).status,404)
 assert.equal((await call('1732141251453686617',async()=>cdn)).status,404)
})
test('以店铺可见的 H1 为准，保留完整名称并解码实体，分享标题不能代替原名',async()=>{
 const {resolveProduct}=require('../selection')
 const meta='<title>short - TikTok Shop</title><meta property="og:title" content="short"><meta property="og:image" content="'+cdn+'"></head>'
 const title="Women's Cotton & Linen — White / Brown"
 const html=meta+'<h1><span><img alt="logo">Women&#x27;s Cotton &amp; Linen &#8212; White / Brown</span></h1>'
 assert.deepEqual(await resolveProduct(id,async()=>page(html)),{url:cdn,title})
 assert.equal((await resolveProduct(id,async()=>page(meta))).title,null)
 assert.equal((await resolveProduct(id,async()=>page(meta+'<h1>Security Check</h1>'))).title,null)
})
test('原图和店铺标题共用一次读取，标题接口也校验本批商品 ID',async t=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'aixp-shop-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 let calls=0
 const cover=createCovers({file:path.join(dir,'covers.json'),load:async()=>{calls++;return {url:cdn,title:'Full name'}}})
 assert.deepEqual(await Promise.all([cover.title(id),cover(id)]),['Full name',cdn])
 const source={cached:async()=>({snapshot:{rows:[{product_id:id}]}})}
 for(const key of [id,'1732141251453686617']){
  let body,status
  await handler({method:'GET',url:'/api/selection/title/'+key,headers:{host:'127.0.0.1:'+(process.env.PORT||8787)}},
   {setHeader(){},writeHead(code){status=code},end(value){body=JSON.parse(value)}},source,cover)
  assert.equal(status,key===id?200:404)
  if(key===id)assert.equal(body.title,'Full name')
 }
 assert.equal(calls,1)
})
test('店铺刷新失败只回退最近的同款图片，不续期审核证据',async t=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'aixp-media-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 let now=0
 const cover=createCovers({file:path.join(dir,'covers.json'),clock:()=>now,load:async()=>now?null:{url:cdn,title:'Original'}})
 assert.equal(await cover(id),cdn)
 now=7*3600000
 assert.equal(await cover(id),cdn)
 assert.equal(await cover.peek(id),null)
 assert.equal(await cover.product(id),null)
 now=73*3600000
 assert.equal(await cover(id),null)
})
test('合成接口限定当前榜单及受信 CDN，按图片返回字节且不跟随跳转',async t=>{
 const source={cached:async()=>({snapshot:{rows:[{product_id:id}]}})}
 const bytes=Buffer.from('RIFF0000WEBP'),requests=[]
 t.mock.method(globalThis,'fetch',async (url,opts)=>{
  requests.push(url);assert.equal(opts.redirect,'error')
  return new Response(bytes,{headers:{'content-type':'image/webp'}})
 })
 async function get(key,src){
  let status,headers,body
  await handler({method:'GET',url:'/api/selection/photo/'+key,headers:{host:'127.0.0.1:'+(process.env.PORT||8787)}},
   {setHeader(){},writeHead(code,h){status=code;headers=h},end(b){body=b}},source,async()=>src)
  return {status,headers,body}
 }
 assert.equal((await get('1732141251453686617',cdn)).status,404)
 assert.equal((await get(id,'https://example.org/p.jpg')).status,404)
 const r=await get(id,cdn)
 assert.equal(r.status,200);assert.equal(r.headers['Content-Type'],'image/webp');assert.deepEqual(r.body,bytes)
 assert.deepEqual(requests,[cdn])
})
