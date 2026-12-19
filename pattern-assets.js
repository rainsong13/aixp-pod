const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib')
const {DatabaseSync}=require('node:sqlite')
const {randomUUID,createHash}=require('node:crypto')

const signature='89504e470d0a1a0a'
function inspectPng(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.subarray(0,8).toString('hex')!==signature)throw Error('图案必须是 PNG')
 let at=8,width=0,height=0,depth=0,color=0,parts=[],ended=false
 while(at+12<=bytes.length){
  const n=bytes.readUInt32BE(at),type=bytes.toString('ascii',at+4,at+8)
  if(at+n+12>bytes.length)throw Error('PNG 文件不完整')
  if(zlib.crc32(bytes.subarray(at+4,at+8+n))!==bytes.readUInt32BE(at+8+n))throw Error('PNG 校验失败')
  if(type==='IHDR'){
   width=bytes.readUInt32BE(at+8);height=bytes.readUInt32BE(at+12)
   depth=bytes[at+16];color=bytes[at+17]
   if(bytes[at+20]!==0)throw Error('不支持交错 PNG')
  }
  if(type==='IDAT')parts.push(bytes.subarray(at+8,at+8+n))
  at+=n+12
  if(type==='IEND'){ended=true;break}
 }
 if(!ended||!parts.length||width<1024||height<1024||width>4096||height>4096)throw Error('图案需为 1024–4096 像素的完整高清 PNG')
 if(depth!==8||color!==6)throw Error('图案需为 8 位 RGBA 透明 PNG')
 const raw=zlib.inflateSync(Buffer.concat(parts),{maxOutputLength:height*(width*4+1)})
 if(raw.length!==height*(width*4+1))throw Error('PNG 像素数据不完整')
 const stride=width*4,out=Buffer.alloc(stride*height),bpp=4
 let from=0,transparent=0,ink=0
 for(let y=0;y<height;y++){
  const filter=raw[from++],offset=y*stride
  for(let x=0;x<stride;x++){
   const value=raw[from++],left=x>=bpp?out[offset+x-bpp]:0,up=y?out[offset-stride+x]:0,ul=y&&x>=bpp?out[offset-stride+x-bpp]:0
   let predict=0
   if(filter===1)predict=left
   else if(filter===2)predict=up
   else if(filter===3)predict=(left+up)>>1
   else if(filter===4){const p=left+up-ul,a=Math.abs(p-left),b=Math.abs(p-up),c=Math.abs(p-ul);predict=a<=b&&a<=c?left:b<=c?up:ul}
   else if(filter!==0)throw Error('PNG 滤镜不支持')
   out[offset+x]=(value+predict)&255
  }
  for(let x=3;x<stride;x+=4){if(out[offset+x]<16)transparent++;if(out[offset+x]>64)ink++}
 }
 const pixels=width*height
 if(transparent/pixels<.02||ink/pixels<.02)throw Error('图案需要可见内容和至少 2% 的透明背景')
 // Alpha and color on a coarse grid provide an image feature vector without another API dependency.
 const vector=[]
 for(let gy=0;gy<12;gy++)for(let gx=0;gx<12;gx++){
  let r=0,g=0,b=0,a=0,count=0
  for(let sy=0;sy<4;sy++)for(let sx=0;sx<4;sx++){
   const x=Math.min(width-1,Math.floor((gx+(sx+.5)/4)*width/12)),y=Math.min(height-1,Math.floor((gy+(sy+.5)/4)*height/12)),i=(y*width+x)*4,v=out[i+3]/255
   r+=out[i]*v;g+=out[i+1]*v;b+=out[i+2]*v;a+=v;count++
  }
  vector.push(Math.round(a/count*255),Math.round(r/count),Math.round(g/count),Math.round(b/count))
 }
 return {width,height,vector}
}
function similarity(a,b){
 if(a.length!==b.length)return 0
 let diff=0
 for(let i=0;i<a.length;i++)diff+=Math.abs(a[i]-b[i])
 return Math.max(0,1-diff/(a.length*255))
}
function textVector(value){
 const chars=Array.from(String(value).toLowerCase().normalize('NFKC').replace(/\s+/g,' ').trim()),vector=Array(256).fill(0)
 for(let i=0;i<chars.length;i++)for(const size of [1,2,3]){
  if(i+size>chars.length)continue
  let hash=2166136261
  for(const ch of chars.slice(i,i+size).join('')){hash^=ch.codePointAt(0);hash=Math.imul(hash,16777619)}
  vector[hash>>>0&255]++
 }
 const norm=Math.hypot(...vector)||1
 return vector.map(v=>Math.round(v/norm*10000)/10000)
}
function cosine(a,b){
 if(a.length!==b.length)return 0
 let dot=0,aa=0,bb=0
 for(let i=0;i<a.length;i++){dot+=a[i]*b[i];aa+=a[i]*a[i];bb+=b[i]*b[i]}
 return aa&&bb?dot/Math.sqrt(aa*bb):0
}
function createPatternAssets(dir=process.env.AIXP_DATA_DIR||path.join(__dirname,'.aixp')){
 fs.mkdirSync(dir,{recursive:true,mode:0o700})
 const images=path.join(dir,'patterns');fs.mkdirSync(images,{recursive:true,mode:0o700})
 const db=new DatabaseSync(path.join(dir,'patterns.sqlite'))
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS patterns (
 id TEXT PRIMARY KEY, created_at TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('selected','remix')),
 description TEXT NOT NULL, kind TEXT, image_vector TEXT NOT NULL, text_vector TEXT NOT NULL, sha256 TEXT NOT NULL,
 width INTEGER NOT NULL, height INTEGER NOT NULL, source_id TEXT REFERENCES patterns(id),
 product_url TEXT, source_product_id TEXT, source_product_name TEXT, sales REAL, price REAL, trend TEXT);
 CREATE INDEX IF NOT EXISTS idx_patterns_source ON patterns(source_id);
 CREATE INDEX IF NOT EXISTS idx_patterns_sha ON patterns(sha256);
 CREATE TABLE IF NOT EXISTS combinations (
 id TEXT PRIMARY KEY, pattern_id TEXT NOT NULL REFERENCES patterns(id), created_at TEXT NOT NULL,
 garment TEXT NOT NULL, color TEXT NOT NULL, placement TEXT NOT NULL, reason TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS idx_combinations_pattern ON combinations(pattern_id);
 CREATE TABLE IF NOT EXISTS products (
 id TEXT PRIMARY KEY, pattern_id TEXT NOT NULL REFERENCES patterns(id), created_at TEXT NOT NULL,
 title TEXT NOT NULL, garment TEXT NOT NULL, color TEXT NOT NULL, placement TEXT NOT NULL,
 image_type TEXT NOT NULL CHECK(image_type IN ('png','jpeg')));
 CREATE INDEX IF NOT EXISTS idx_products_pattern ON products(pattern_id);`)
 const columns=db.prepare('PRAGMA table_info(patterns)').all().map(x=>x.name)
 if(columns.includes('feature_vector'))db.exec('ALTER TABLE patterns RENAME COLUMN feature_vector TO image_vector')
 if(!columns.includes('kind'))db.exec('ALTER TABLE patterns ADD COLUMN kind TEXT')
 if(!columns.includes('source_product_id'))db.exec('ALTER TABLE patterns ADD COLUMN source_product_id TEXT')
 if(!columns.includes('source_product_name'))db.exec('ALTER TABLE patterns ADD COLUMN source_product_name TEXT')
 db.exec('CREATE INDEX IF NOT EXISTS idx_patterns_product ON patterns(source_product_id)')
 if(!columns.includes('text_vector')){
  db.exec('ALTER TABLE patterns ADD COLUMN text_vector TEXT')
  const update=db.prepare('UPDATE patterns SET text_vector=? WHERE id=?')
  for(const row of db.prepare('SELECT id,description FROM patterns').all())update.run(JSON.stringify(textVector(row.description)),row.id)
 }
 const parse=row=>row?{...row,image_vector:JSON.parse(row.image_vector),text_vector:JSON.parse(row.text_vector)}:null
 const all=()=>db.prepare('SELECT * FROM patterns ORDER BY created_at DESC').all().map(parse)
 const get=id=>parse(db.prepare('SELECT * FROM patterns WHERE id=?').get(id))
 function add({bytes,type,kind='',description,sourceId,product}){
  if(!['selected','remix'].includes(type)||typeof description!=='string'||!description.trim()||description.length>2000)throw Error('图案描述无效')
  if(typeof kind!=='string'||kind.length>100)throw Error('图案类型无效')
  if(type==='remix'&&!get(sourceId))throw Error('来源图案不存在')
  if(type==='selected'&&sourceId)throw Error('选品图案不能有来源图案')
  if(bytes.length>24*1024*1024)throw Error('图案 PNG 超过 24 MB')
  const info=inspectPng(bytes),sha256=createHash('sha256').update(bytes).digest('hex')
  if(db.prepare('SELECT id FROM patterns WHERE sha256=?').get(sha256))throw Error('完全相同的图案已在资产库中')
  const id=randomUUID(),file=path.join(images,id+'.png'),created=new Date().toISOString()
  const url=product?.url==null?null:String(product.url)
  if(type==='selected'&&url&&(!URL.canParse(url)||new URL(url).protocol!=='https:'))throw Error('商品链接需为 HTTPS')
  const productId=type==='selected'&&product?.id?String(product.id):null,productName=type==='selected'&&product?.name?String(product.name).trim():null
  if(productId&&!/^\d{15,22}$/.test(productId)||productName&&productName.length>500)throw Error('来源商品 ID 或名称无效')
  const numeric=v=>v==null||v===''?null:Number(v)
  const sales=type==='selected'?numeric(product?.sales):null,price=type==='selected'?numeric(product?.price):null
  if([sales,price].some(v=>v!=null&&(!Number.isFinite(v)||v<0)))throw Error('销量或价格无效')
  const trend=type==='selected'&&product?.trend?String(product.trend).slice(0,100):null
  fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600})
  try{db.prepare('INSERT INTO patterns (id,created_at,type,description,kind,image_vector,text_vector,sha256,width,height,source_id,product_url,source_product_id,source_product_name,sales,price,trend) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,created,type,description.trim(),kind.trim(),JSON.stringify(info.vector),JSON.stringify(textVector(description)),sha256,info.width,info.height,type==='remix'?sourceId:null,type==='selected'?url:null,productId,productName,sales,price,trend)}
  catch(e){fs.rmSync(file,{force:true});throw e}
  return get(id)
 }
 function find({query='',type='',sourceId='',productId='',limit=100}={}){
  const q=String(query).toLowerCase().trim()
  return all().filter(r=>(!type||r.type===type)&&(!sourceId||r.source_id===sourceId)&&(!productId||r.source_product_id===productId)&&(!q||[r.id,r.description,r.product_url,r.source_product_name,r.trend].some(x=>String(x||'').toLowerCase().includes(q)))).slice(0,Math.min(200,Math.max(1,Number(limit)||100)))
 }
 const selectionLinks=()=>db.prepare("SELECT source_product_id AS product_id,id,description FROM patterns WHERE type='selected' AND source_product_id IS NOT NULL ORDER BY created_at DESC").all()
 function search({query='',imageId='',type='',kind='',sourceId='',trend='',minSales,maxPrice,limit=20}={}){
  const target=imageId?get(imageId):null
  if(imageId&&!target)throw Error('参考图案不存在')
  const q=String(query).trim(),text=q?textVector(q):null
  const rows=all(),byId=new Map(rows.map(x=>[x.id,x])),root=row=>{while(row.source_id&&byId.has(row.source_id))row=byId.get(row.source_id);return row}
  const minimum=minSales==null||minSales===''?null:Number(minSales),maximum=maxPrice==null||maxPrice===''?null:Number(maxPrice)
  if([minimum,maximum].some(x=>x!=null&&(!Number.isFinite(x)||x<0)))throw Error('筛选数值无效')
  return rows.filter(row=>{
   const market=root(row)
   return row.id!==imageId&&(!type||row.type===type)&&(!kind||row.kind===kind)&&(!sourceId||row.source_id===sourceId)&&(!trend||market.trend===trend)&&
    (minimum==null||market.sales!=null&&market.sales>=minimum)&&(maximum==null||market.price!=null&&market.price<=maximum)
  }).map(row=>{
   const market=root(row),imageScore=target?similarity(target.image_vector,row.image_vector):null,textScore=text?cosine(text,row.text_vector):null
   const score=imageScore!=null&&textScore!=null?(imageScore+textScore)/2:imageScore??textScore??1
   return {pattern:row,market:{product_url:market.product_url,product_id:market.source_product_id,product_name:market.source_product_name,sales:market.sales,price:market.price,trend:market.trend},score:Math.round(score*10000)/10000}
  }).sort((a,b)=>b.score-a.score).slice(0,Math.min(100,Math.max(1,Number(limit)||20)))
 }
 function similar(id,limit=10){return search({imageId:id,limit})}
 function lineage(id){const chain=[];let row=get(id);if(!row)throw Error('图案不存在');while(row){chain.push(row);row=row.source_id?get(row.source_id):null}return chain}
 function descendants(id){if(!get(id))throw Error('图案不存在');const rows=all(),seen=new Set([id]),result=[];let current=[id];while(current.length){const next=rows.filter(x=>current.includes(x.source_id)&&!seen.has(x.id));for(const row of next){seen.add(row.id);result.push(row)}current=next.map(x=>x.id)}return result}
 function combinations(id){if(!get(id))throw Error('图案不存在');return db.prepare('SELECT * FROM combinations WHERE pattern_id=? ORDER BY created_at DESC').all(id)}
 function saveCombinations(id,rows){if(!get(id))throw Error('图案不存在');if(!Array.isArray(rows)||!rows.length||rows.length>24)throw Error('商品组合数量无效');const insert=db.prepare('INSERT INTO combinations VALUES (?,?,?,?,?,?,?)'),created=new Date().toISOString();db.exec('BEGIN');try{db.prepare('DELETE FROM combinations WHERE pattern_id=?').run(id);for(const row of rows)insert.run(randomUUID(),id,created,row.garment,row.color,row.placement,row.reason);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}return combinations(id)}
 const productImages=path.join(dir,'products');fs.mkdirSync(productImages,{recursive:true,mode:0o700})
 const product=id=>db.prepare('SELECT * FROM products WHERE id=?').get(id)||null
 const products=(patternId='')=>patternId?db.prepare('SELECT * FROM products WHERE pattern_id=? ORDER BY created_at DESC').all(patternId):db.prepare('SELECT * FROM products ORDER BY created_at DESC').all()
 function addProduct({patternId,title,garment,color,placement,bytes}){
  if(!get(patternId))throw Error('来源图案不存在')
  if(typeof title!=='string'||!title.trim()||title.length>200)throw Error('商品名称无效')
  if(!['TEE','HOOD','CREW','WASH'].includes(garment)||!/^#[0-9a-f]{6}$/i.test(color)||!['正面','背面','左胸','右胸'].includes(placement))throw Error('商品组合参数无效')
  if(!Buffer.isBuffer(bytes)||bytes.length<100||bytes.length>24*1024*1024)throw Error('商品图片格式或大小无效')
  const type=bytes.subarray(0,8).toString('hex')===signature?'png':bytes.subarray(0,3).toString('hex')==='ffd8ff'&&bytes.at(-2)===255&&bytes.at(-1)===217?'jpeg':null
  if(!type)throw Error('商品图片须为完整 PNG 或 JPEG')
  const id=randomUUID(),created=new Date().toISOString(),file=path.join(productImages,id+'.'+(type==='jpeg'?'jpg':'png'))
  fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600})
  try{db.prepare('INSERT INTO products VALUES (?,?,?,?,?,?,?,?)').run(id,patternId,created,title.trim(),garment,color.toLowerCase(),placement,type)}
  catch(e){fs.rmSync(file,{force:true});throw e}
  return product(id)
 }
 const productImage=id=>{const row=product(id);return row?path.join(productImages,id+'.'+(row.image_type==='jpeg'?'jpg':'png')):null}
 return {db,dir,all,get,add,find,selectionLinks,search,similar,lineage,descendants,combinations,saveCombinations,product,products,addProduct,productImage,image:id=>get(id)?path.join(images,id+'.png'):null}
}
module.exports={createPatternAssets,inspectPng,similarity,textVector,cosine}
