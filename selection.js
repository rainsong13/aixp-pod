const {readListing}=require('./shop')
const fs=require('node:fs/promises'),path=require('node:path')
const {feedUrl,select}=require('./web/selection')
const ttl=30*60*1000
async function download(){
 const response=await fetch(feedUrl,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)})
 if(!response.ok)throw Error('榜单服务返回 HTTP '+response.status)
 const chunks=[]
 let size=0
 for await(const chunk of response.body){
  if((size+=chunk.length)>1024*1024)throw Error('榜单文件过大')
  chunks.push(chunk)
 }
 return JSON.parse(Buffer.concat(chunks).toString())
}
function createSource({file=path.join(process.env.AIXP_DATA_DIR||path.join(__dirname,'.aixp'),'pod.json'),load=download,clock=Date.now}={}){
 let saved,pending
 async function cached(){
  if(!saved){
   try{saved=JSON.parse(await fs.readFile(file,'utf8'))}catch{return null}
  }
  try{
   return {...select(saved.data,clock()),fetchedAt:saved.fetchedAt,cached:true}
  }catch{return null}
 }
 async function refresh(){
  const previous=await cached()
  if(previous&&clock()>=previous.fetchedAt&&clock()-previous.fetchedAt<ttl)return previous
  try{
   const data=await load(),result=select(data,clock()),fetchedAt=clock()
   if(previous&&Date.parse(result.dataTo)<Date.parse(previous.dataTo))throw Error('来源返回了更早的榜单')
   saved={data,fetchedAt}
   try{
    await fs.mkdir(path.dirname(file),{recursive:true})
    const temp=file+'.'+process.pid+'.tmp'
    await fs.writeFile(temp,JSON.stringify(saved))
    await fs.rename(temp,file)
   }catch{result.warning='本次榜单仅保存在内存中，无法写入本地缓存'}
   return {...result,fetchedAt,cached:false}
  }catch(err){
   const reason=err.name==='TimeoutError'?'获取榜单超时':err instanceof TypeError?'无法连接 Deviantly':err instanceof SyntaxError?'榜单文件格式异常':err.message
   if(previous)return {...previous,warning:reason+'，已使用上次成功获取的榜单'}
   throw Error(reason)
  }
 }
 return {cached,get:()=>pending??=refresh().finally(()=>{pending=null})}
}

// Only read public product metadata for IDs in the local feed. The browser loads the
// original image from the CDN. The local compositor also reads that verified URL.
function trustedImage(value){
 try{
  const url=new URL(value)
  if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&/\.(ttcdn-us|tiktokcdn-us|tiktokcdn|tiktokcdn-eu)\.com$/i.test(url.hostname))return url.href
 }catch{}
 return null
}
function publicImage(head){
 for(const [tag] of head.matchAll(/<meta\s+[^>]*>/gi)){
  const attrs=Object.fromEntries(Array.from(tag.matchAll(/\s([\w:-]+)\s*=\s*(["'])(.*?)\2/gs),m=>[m[1].toLowerCase(),m[3]]))
  if((attrs.property||attrs.name)?.toLowerCase()!=='og:image'||!attrs.content)continue
  const image=trustedImage(attrs.content.replace(/&(?:amp|#38|#x26);/gi,'&'))
  if(image)return image
 }
 return null
}
// The page title and og:title are short SEO variants. The shop displays the H1.
function shopTitle(html){
 const h1=html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1]
 if(!h1)return null
 const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}
 const title=h1.replace(/<[^>]*>/g,'').replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi,(raw,key)=>{
  if(key[0]!=='#')return entities[key.toLowerCase()]
  const n=Number(key.slice(1).replace(/^x/i,'0x'))
  return n>0&&n<=0x10ffff?String.fromCodePoint(n):raw
 }).replace(/\s+/g,' ').trim()
 return title&&title.length<=1000&&!/^(security check|captcha|access denied|page not found|verify to continue)$/i.test(title)?title:null
}
async function resolveProduct(id,request=fetch){
 if(!/^\d{15,22}$/.test(id))return null
 const signal=AbortSignal.timeout(20000)
 let url=new URL('https://shop.tiktok.com/view/product/'+id)
 for(let i=0;i<4;i++){
  const res=await request(url,{signal,redirect:'manual',headers:{Accept:'text/html'}})
  if(res.status>=300&&res.status<400){
   await res.body?.cancel()
   const location=res.headers.get('location')
   if(!location)return null
   url=new URL(location,url)
   if(url.origin!=='https://shop.tiktok.com'||url.username||url.password||!url.pathname.split('/').includes(id))return null
   continue
  }
  if(!res.ok||!res.headers.get('content-type')?.includes('text/html')){
   await res.body?.cancel()
   return null
  }
  let html=''
  const decoder=new TextDecoder()
  for await(const chunk of res.body){
   html+=decoder.decode(chunk,{stream:true})
   if(html.length>=2*1024*1024)break
  }
  const urlImage=publicImage(html.split(/<\/head\s*>/i,1)[0])
  const listing=readListing(html,id)
  if(listing){
   const url=trustedImage(listing.first)||urlImage
   const title=listing.fullTitle||shopTitle(html)
   return {url,title,details:listing.details}
  }
  return urlImage?{url:urlImage,title:shopTitle(html)}:null
 }
 return null
}
async function resolveCover(id,request){
 return (await resolveProduct(id,request))?.url??null
}
function createCovers({load=resolveProduct,clock=Date.now,file=path.join(process.env.AIXP_DATA_DIR||path.join(__dirname,'.aixp'),'covers.json')}={}){
 // Only the image URL may outlive a metadata refresh failure. Never reuse stale
 // shop evidence for screening. Even this fallback expires 72 hours after collection.
 const recentImage=hit=>hit?.until>clock()-66*3600000&&trustedImage(hit.url)
 const entries=new Map(),queue=[]
 let running=0,write=Promise.resolve()
 const read=fs.readFile(file,'utf8').then(JSON.parse).catch(()=>({}))
 async function lookup(id){
  const saved=await read
  const hit=saved[id]?.until>clock()&&trustedImage(saved[id].url)?saved[id]:null
  if(hit?.version===2)return hit
  // A legacy entry may have only an image. Keep it if the shop is unavailable.
  const loaded=await Promise.resolve().then(()=>load(id)).catch(()=>null)
  const url=trustedImage(loaded?.url??loaded)
  if(url){
   for(const key in saved)if(!recentImage(saved[key]))delete saved[key]
   saved[id]={url,title:loaded.title||hit?.title||null,details:loaded.details,version:2,observedAt:clock(),until:clock()+6*3600000}
   write=write.then(async()=>{
    await fs.mkdir(path.dirname(file),{recursive:true})
    const tmp=file+'.'+process.pid+'.tmp'
    await fs.writeFile(tmp,JSON.stringify(saved))
    await fs.rename(tmp,file)
   }).catch(()=>{})
   await write
  }
  return url?saved[id]:hit
 }
 function pump(){
  while(running<4&&queue.length){
   running++
   const {id,resolve,entry}=queue.shift()
   lookup(id).catch(()=>null).then(product=>{
    entry.until=product?.version===2?0:clock()+60000
    resolve(product)
    running--
    pump()
   })
  }
 }
 function product(id){
  if(!/^\d{15,22}$/.test(id))return Promise.resolve(null)
  const previous=entries.get(id)
  if(previous&&previous.until>clock())return previous.promise
  for(const [key,e] of entries)if(e.until<=clock())entries.delete(key)
  const entry={until:Infinity}
  entry.promise=new Promise(resolve=>queue.push({id,entry,resolve}))
  entries.set(id,entry)
  pump()
  return entry.promise
 }
 async function cover(id){
  const hit=(await read)[id]
  if(hit?.until>clock()&&trustedImage(hit.url))return hit.url
  return (await product(id))?.url||recentImage(hit)||null
 }
 cover.product=product
 cover.peek=async id=>{
  const hit=(await read)[id]
  return hit?.until>clock()&&trustedImage(hit.url)?hit:null
 }
 cover.title=async id=>(await cover.peek(id))?.title||(await product(id))?.title||null
 return cover
}
module.exports={trustedImage,createSource,resolveCover,resolveProduct,createCovers}
