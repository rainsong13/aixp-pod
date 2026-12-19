const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {deflateSync,crc32}=require('node:zlib')
const {createPatternAssets,inspectPng}=require('../pattern-assets')
const {createPatternWorkflow}=require('../pattern-workflow')
function png(color=70,opaque=false,size=1024){
 const chunk=(type,data)=>{const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);b.write(type,4);data.copy(b,8);b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4);return b}
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(size);ihdr.writeUInt32BE(size,4);ihdr[8]=8;ihdr[9]=6
 const raw=Buffer.alloc(size*(size*4+1))
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=y*(size*4+1)+1+x*4
  if(x>size*.2&&x<size*.8&&y>size*.2&&y<size*.8){raw[i]=color;raw[i+1]=160;raw[i+2]=230;raw[i+3]=255}
  else if(opaque)raw[i+3]=255
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])
}
function tempAssets(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aixp-pattern-'));return {dir,assets:createPatternAssets(dir),cleanup(){fs.rmSync(dir,{recursive:true,force:true})}}}
test('透明 PNG 质量检测、资产持久化、来源链和组合',()=>{
 const t=tempAssets()
 try{
  assert.throws(()=>inspectPng(png(30,true)),/透明背景/)
  assert.throws(()=>inspectPng(png(30,false,512)),/1024/)
  const source=t.assets.add({bytes:png(50),type:'selected',kind:'花卉插画',description:'蓝色花卉',product:{id:'1722222222222222222',name:'蓝色花卉 T 恤',url:'https://shop.example/item',sales:100,price:19.99,trend:'上升'}})
  assert.equal(t.assets.selectionLinks()[0].product_id,'1722222222222222222')
  assert.equal(t.assets.find({productId:'1722222222222222222'})[0].id,source.id)
  assert.throws(()=>t.assets.add({bytes:png(50),type:'selected',description:'重复'}),/完全相同/)
  const remix=t.assets.add({bytes:png(180),type:'remix',description:'花卉重绘',sourceId:source.id,product:{url:'https://ignored.example',sales:999}})
  assert.equal(remix.product_url,null)
  assert.deepEqual(t.assets.lineage(remix.id).map(x=>x.id),[remix.id,source.id])
  assert.equal(t.assets.find({query:'蓝色'}).length,1)
  assert.equal(t.assets.similar(source.id)[0].pattern.id,remix.id)
  assert.equal(t.assets.search({query:'花卉',minSales:90,maxPrice:20,trend:'上升'}).length,2)
  assert.equal(t.assets.search({query:'花卉',minSales:101}).length,0)
  assert.equal(t.assets.search({imageId:source.id,type:'remix'})[0].market.sales,100)
  assert.equal(t.assets.search({kind:'花卉插画'}).length,1)
  t.assets.saveCombinations(source.id,[{garment:'TEE',color:'#202020',placement:'正面',reason:'清晰'}])
  assert.equal(createPatternAssets(t.dir).combinations(source.id)[0].placement,'正面')
  const child=t.assets.add({bytes:png(210),type:'remix',description:'花卉线稿',sourceId:remix.id})
  assert.deepEqual(t.assets.descendants(source.id).map(x=>x.id),[remix.id,child.id])
  const product=t.assets.addProduct({patternId:remix.id,title:'花卉卫衣',garment:'HOOD',color:'#202020',placement:'正面',bytes:png(80)})
  assert.equal(t.assets.products(remix.id)[0].id,product.id)
  assert.equal(t.assets.product(product.id).pattern_id,remix.id)
  assert.ok(fs.existsSync(t.assets.productImage(product.id)))
  assert.ok(fs.existsSync(t.assets.image(remix.id)))
 }finally{t.cleanup()}
})
test('第二次裂变生成商品图并持久关联来源图案',async()=>{
 const t=tempAssets()
 try{
  const source=t.assets.add({bytes:png(40),type:'selected',description:'山脉图案'})
  let sent
  const flow=createPatternWorkflow({assets:t.assets,models:{status:{edit:{configured:true}},edit:async args=>{sent=args;return png(90)}}})
  const {id}=flow.makeProduct(source.id,{title:'山脉 T 恤',garment:'TEE',color:'#1c1c1c',placement:'背面'})
  for(let i=0;i<50&&flow.status(id).state==='running';i++)await new Promise(resolve=>setTimeout(resolve,10))
  assert.equal(flow.status(id).state,'done',flow.status(id).error)
  assert.equal(sent.images.length,1)
  assert.match(sent.prompt,/背面/)
  const product=t.assets.product(flow.status(id).result[0])
  assert.equal(product.pattern_id,source.id)
  assert.equal(product.title,'山脉 T 恤')
 }finally{t.cleanup()}
})
test('二创一次规划十种，逐一保存且不记录生成指令',async()=>{
 const t=tempAssets()
 try{
  const source=t.assets.add({bytes:png(20),type:'selected',description:'原图案',product:{sales:30,trend:'上升'}})
  let calls=0
  const models={status:{edit:{configured:true},llm:{configured:true},vision:{configured:true}},
   inspect:async()=> '圆形花卉',direct:async()=>({ideas:Array.from({length:10},(_,i)=>({kind:'插画',description:'创意 '+i,instruction:'变化 '+i}))}),
   edit:async()=>png(40+(calls++*19))}
  const flow=createPatternWorkflow({assets:t.assets,models}),{id}=flow.remix(source.id)
  for(let i=0;i<200&&flow.status(id).state==='running';i++)await new Promise(resolve=>setTimeout(resolve,10))
  const job=flow.status(id)
  assert.equal(job.state,'done',job.error)
  assert.equal(job.result.length,10)
  assert.equal(calls,10)
  assert.equal(t.assets.find({type:'remix',sourceId:source.id}).length,10)
  assert.deepEqual(t.assets.db.prepare('PRAGMA table_info(patterns)').all().map(x=>x.name),['id','created_at','type','description','kind','image_vector','text_vector','sha256','width','height','source_id','product_url','source_product_id','source_product_name','sales','price','trend'])
 }finally{t.cleanup()}
})
test('默认直接提取且不调用视觉模型，保存来源商品关联',async()=>{
 const t=tempAssets()
 try{
  let analysisCalls=0,editCalls=0,sent
  const models={status:{vision:{configured:false},edit:{configured:true}},
   analyzePattern:async()=>{analysisCalls++;throw Error('不应调用视觉模型')},
   edit:async args=>{editCalls++;sent=args;const bytes=png(70);bytes.analysis='{"kind":"文字图案","description":"蓝色英文字母"}';return bytes}}
  const flow=createPatternWorkflow({assets:t.assets,models})
  const {id}=flow.extract({photo:'data:image/png;base64,'+png(30).toString('base64'),product:{id:'1722222222222222222',name:'原商品',url:'https://shop.example/item',sales:200,price:20,trend:'上升'}})
  for(let i=0;i<100&&flow.status(id).state==='running';i++)await new Promise(resolve=>setTimeout(resolve,10))
  assert.equal(flow.status(id).state,'done',flow.status(id).error)
  assert.equal(analysisCalls,0);assert.equal(editCalls,1)
  assert.match(sent.prompt,/transparent alpha/)
  assert.equal(sent.includeText,true)
  const row=t.assets.get(flow.status(id).result[0])
  assert.equal(row.source_product_id,'1722222222222222222')
  assert.equal(row.source_product_name,'原商品')
  assert.equal(row.sales,200)
  assert.equal(row.kind,'文字图案')
  assert.equal(row.description,'蓝色英文字母')
 }finally{t.cleanup()}
})
test('精细识别先分析；默认首图质检失败后才分析并重试',async()=>{
 const t=tempAssets()
 try{
  let analysisCalls=0,editCalls=0,round=0
  const models={status:{vision:{configured:true},edit:{configured:true}},
   analyzePattern:async()=>{analysisCalls++;return {kind:'文字图案',description:'蓝色英文字母',extraction:'保留准确字母和蓝色轮廓'}},
   edit:async args=>{editCalls++;if(editCalls===2)assert.match(args.prompt,/准确字母/);return editCalls===1?png(70,false,512):png(80+round*30)}}
  const flow=createPatternWorkflow({assets:t.assets,models}),photo='data:image/png;base64,'+png(30).toString('base64')
  const {id}=flow.extract({photo})
  for(let i=0;i<100&&flow.status(id).state==='running';i++)await new Promise(resolve=>setTimeout(resolve,10))
  assert.equal(flow.status(id).state,'done',flow.status(id).error)
  assert.equal(editCalls,2);assert.equal(analysisCalls,1)
  assert.equal(t.assets.get(flow.status(id).result[0]).description,'蓝色英文字母')
  editCalls=analysisCalls=0;round=1
  const {id:preciseId}=flow.extract({photo,precise:true})
  for(let i=0;i<100&&flow.status(preciseId).state==='running';i++)await new Promise(resolve=>setTimeout(resolve,10))
  assert.equal(flow.status(preciseId).state,'done',flow.status(preciseId).error)
  assert.equal(analysisCalls,1);assert.equal(editCalls,2)
 }finally{t.cleanup()}
})
test('旧图像向量字段迁移后可继续文本检索',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aixp-pattern-migrate-'))
 try{
  const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(path.join(dir,'patterns.sqlite'))
  db.exec('CREATE TABLE patterns (id TEXT PRIMARY KEY, created_at TEXT, type TEXT, description TEXT, feature_vector TEXT, sha256 TEXT, width INTEGER, height INTEGER, source_id TEXT, product_url TEXT, sales REAL, price REAL, trend TEXT)')
  db.prepare('INSERT INTO patterns VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run('legacy',new Date().toISOString(),'selected','复古花卉',JSON.stringify(Array(576).fill(0)),'hash',1024,1024,null,null,10,20,'上升')
  db.close()
  const assets=createPatternAssets(dir)
  assert.equal(assets.get('legacy').text_vector.length,256)
  assert.equal(assets.search({query:'花卉'})[0].pattern.id,'legacy')
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
test('常见原图格式可读取，模型返回纯色底 JPEG 可直接转透明 PNG，复杂背景拒绝入库',async()=>{
 const sharp=require('sharp'),{sourcePhoto,transparentPrint}=require('../pattern-images')
 const original=png(110,true)
 for(const format of ['jpeg','webp','avif','gif','tiff']){
  const src=await sharp(original).resize(100).toFormat(format).toBuffer()
  assert.match(await sourcePhoto('data:image/'+format+';base64,'+src.toString('base64')),/^data:image\/(jpeg|webp);/)
 }
 const output=await transparentPrint(await sharp(original).jpeg().toBuffer())
 assert.equal(inspectPng(output).width,1024)
 const pixels=await sharp(output).raw().toBuffer()
 assert.equal(pixels[3],0)
 assert.equal(pixels[(512*1024+512)*4+3],255)
 const mixed=await sharp(original).composite([{input:{create:{width:1024,height:200,channels:3,background:'white'}},top:0,left:0}]).jpeg().toBuffer()
 await assert.rejects(transparentPrint(mixed),/背景不均匀/)
})
