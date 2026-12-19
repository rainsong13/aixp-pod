const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),os=require('node:os')
const {DatabaseSync}=require('node:sqlite')
const {createHash}=require('node:crypto')
const execFile=require('node:util').promisify(require('node:child_process').execFile)
const md5=b=>createHash('md5').update(b).digest('hex')
const isId=id=>typeof id==='string'&&/^\d{15,22}$/.test(id)

// 64-bit difference hash for review suggestions only. Equal bytes have a separate MD5.
async function fingerprint(bytes){
 const result={md5:md5(bytes),dhash:null}
 if(process.platform!=='darwin')return result
 const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'aixp-hash-'))
 try{
  const src=path.join(dir,'image'),dst=path.join(dir,'tiny.bmp')
  await fsp.writeFile(src,bytes,{mode:0o600})
  await execFile('/usr/bin/sips',['-s','format','bmp','--resampleHeightWidth','8','9',src,'--out',dst],{timeout:6000})
  const b=await fsp.readFile(dst),offset=b.readUInt32LE(10),h=b.readInt32LE(22),size=b.readUInt16LE(28)/8
  if(b.toString('ascii',0,2)!=='BM'||b.readInt32LE(18)!==9||Math.abs(h)!==8||![3,4].includes(size))return result
  const stride=Math.ceil(9*size/4)*4
  if(offset+8*stride>b.length)return result
  const gray=i=>b[i]*11+b[i+1]*59+b[i+2]*30
  let bits=0n
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){
   const i=offset+(h>0?7-y:y)*stride+x*size
   bits=(bits<<1n)|BigInt(gray(i)>gray(i+size))
  }
  result.dhash=bits.toString(16).padStart(16,'0')
 }catch{}finally{await fsp.rm(dir,{recursive:true,force:true})}
 return result
}
async function coverBytes(url){
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(12000)})
 if(!r.ok||!/^image\/(jpeg|png|webp|avif)(;|$)/i.test(r.headers.get('content-type')||'')){
  await r.body?.cancel()
  return null
 }
 const parts=[]
 let size=0
 for await(const part of r.body){
  if((size+=part.length)>8*1024*1024)return null
  parts.push(part)
 }
 return size?Buffer.concat(parts):null
}
function closeMatch(a,b){
 if(!a||!b)return false
 let diff=BigInt('0x'+a)^BigInt('0x'+b),n=0
 while(diff){if(++n>5)return false;diff&=diff-1n}
 return true
}
function createHistory({dir=process.env.AIXP_DATA_DIR||path.join(__dirname,'.aixp'),download=coverBytes}={}){
 fs.mkdirSync(dir,{recursive:true})
 for(const folder of ['library','artwork'])fs.mkdirSync(path.join(dir,folder),{recursive:true})
 const db=new DatabaseSync(path.join(dir,'history.sqlite'))
 db.exec('PRAGMA busy_timeout=5000;'+
  'CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,first_seen INTEGER NOT NULL,last_seen INTEGER NOT NULL);'+
  'CREATE TABLE IF NOT EXISTS weekly(id TEXT,cutoff TEXT,observed INTEGER,ending TEXT,units INTEGER,daily TEXT,PRIMARY KEY(id,cutoff,observed));'+
  'CREATE TABLE IF NOT EXISTS shop(id TEXT,observed INTEGER,sold INTEGER,category TEXT,colors TEXT,PRIMARY KEY(id,observed));'+
  'CREATE TABLE IF NOT EXISTS images(kind TEXT,owner TEXT,version TEXT,md5 TEXT,dhash TEXT,PRIMARY KEY(kind,owner,version))')
 const product=db.prepare('INSERT INTO products VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET first_seen=min(first_seen,excluded.first_seen),last_seen=max(last_seen,excluded.last_seen)')
 const weekly=db.prepare('INSERT OR IGNORE INTO weekly VALUES(?,?,?,?,?,?)')
 const shop=db.prepare('INSERT OR IGNORE INTO shop VALUES(?,?,?,?,?)')
 const find=db.prepare('SELECT md5,dhash FROM images WHERE kind=? AND owner=? AND version=?')
 const save=db.prepare('INSERT OR REPLACE INTO images VALUES(?,?,?,?,?)')
 const first=db.prepare('SELECT first_seen FROM products WHERE id=?')
 const recent=db.prepare('SELECT ending,daily FROM weekly WHERE id=? AND ending>=? AND ending<? ORDER BY observed DESC')
 function record(batch){
  db.exec('BEGIN')
  try{
   const seen=new Set()
   for(const row of batch.snapshot.rows){
    const id=row?.product_id
    if(!isId(id)||seen.has(id))continue
    seen.add(id)
    product.run(id,batch.fetchedAt,batch.fetchedAt)
    weekly.run(id,batch.dataTo,batch.fetchedAt,batch.end,Number.isSafeInteger(row.units)?row.units:null,JSON.stringify(row.units_daily_14d??null))
   }
   db.exec('COMMIT')
  }catch(err){db.exec('ROLLBACK');throw err}
 }
 // Only fill gaps from an identical calendar day of the same POD feed. Never subtract Shop counters.
 function previous(id,start,end){
  const days=new Map()
  for(const row of recent.all(id,start,end)){
   const values=JSON.parse(row.daily)
   if(!Array.isArray(values)||values.length!==14)continue
   values.slice(-7).forEach((n,i)=>{
    if(!Number.isSafeInteger(n)||n<0)return
    const day=new Date(Date.parse(row.ending)-(6-i)*86400000).toISOString().slice(0,10)
    if(day>=start)days.set(day,days.has(day)&&days.get(day)!==n?null:n)
   })
  }
  return Array.from({length:7},(_,i)=>days.get(new Date(Date.parse(start)+i*86400000).toISOString().slice(0,10))??null)
 }
 async function cache(kind,owner,version,read){
  const prior=find.get(kind,owner,version)
  if(prior)return prior
  const bytes=await read()
  if(!bytes?.length)return null
  const value=await fingerprint(bytes)
  save.run(kind,owner,version,value.md5,value.dhash)
  return value
 }
 async function localFiles(folder){
  const list=[]
  for(const item of await fsp.readdir(path.join(dir,folder),{withFileTypes:true})){
   if(!item.isFile()||!/\.(png|jpe?g|webp)$/i.test(item.name))continue
   const owner=folder==='library'?item.name:path.parse(item.name).name
   if(folder==='artwork'&&!isId(owner))continue
   const file=path.join(dir,folder,item.name),s=await fsp.stat(file)
   if(!s.size||s.size>32*1024*1024)continue
   const hash=await cache(folder,owner,item.name+':'+s.mtimeMs+':'+s.size,()=>fsp.readFile(file))
   if(hash)list.push({owner,...hash})
  }
  return list
 }
 async function library(){
  const refs=await localFiles('library'),art=await localFiles('artwork')
  return {refs,art:new Map(art.map(x=>[x.owner,x]))}
 }
 async function inspect(id,batch,listing,library,online){
  const {details,observedAt,url}=listing||{}
  const info={firstSeen:first.get(id)?.first_seen,previous:previous(id,batch.start,batch.end),librarySize:library.refs.length}
  if(details&&observedAt)shop.run(id,observedAt,details.counter??null,JSON.stringify(details.path||[]),JSON.stringify(details.colors||[]))
  let cover=null
  if(url&&observedAt){
   const version=String(observedAt)
   cover=find.get('cover',id,version)
   if(!cover&&online)cover=await cache('cover',id,version,()=>download(url)).catch(()=>null)
  }
  const art=library.art.get(id)
  info.coverMD5=cover?.md5
  info.artworkMD5=art?.md5
  const image=art||cover
  if(image){
   info.exact=library.refs.some(ref=>ref.md5===image.md5)
   info.similar=library.refs.filter(ref=>ref.md5!==image.md5&&closeMatch(image.dhash,ref.dhash)).length
  }
  return info
 }
 return {record,library,inspect,close:()=>db.close()}
}
module.exports={coverBytes,createHistory,fingerprint,closeMatch}
