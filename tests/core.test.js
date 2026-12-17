const test=require('node:test'),assert=require('node:assert/strict')
const R=require('../web/rules'),S=require('../server'),{deflateSync,crc32}=require('node:zlib')
const p={type:'TEE',source:'manual',w:10,h:10,face:'front',safe:{TEE:[28,38,28,38],HOOD:[27,24,28,38]},slots:['Accu2店/TEE'],core:'Wild West',style:'Vintage',audience:'Unisex',design:'graphic',name:'测试',rights:true,bg:'0'}
function png(n,shade){
 const chunk=(type,b)=>{
  const a=Buffer.alloc(b.length+12);a.writeUInt32BE(b.length);a.write(type,4);b.copy(a,8);a.writeUInt32BE(crc32(a.subarray(4,-4)),a.length-4);return a
 }
 const h=Buffer.alloc(13);h.writeUInt32BE(n);h.writeUInt32BE(n,4);h[8]=8;h[9]=6
 const b=Buffer.alloc(n*(n*4+1),shade)
 for(let i=0;i<n;i++)b[i*(n*4+1)]=0
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',deflateSync(b)),chunk('IEND',Buffer.alloc(0))])
}
test('标题分档',()=>{
 assert.deepEqual(R.lengths(7),['长','长','长','中','中','中','短'])
 for(let i=0;i<=16;i++)assert.equal(R.lengths(i).length,i)
})
test('单店总额与水洗限制',()=>{
 assert.throws(()=>R.plan({...p,slots:['Accu2店/TEE','Accu2店/CREW','Accu2店/HOOD']}),/两个/)
 assert.throws(()=>R.plan({...p,slots:['大商3店/WASH','Accu2店/WASH']}),/首轮/)
 const slots=Object.entries(R.stores).flatMap(([s,ts])=>ts.slice(0,2).map(t=>s+'/'+t))
 assert.equal(R.plan({...p,source:'rank',tests:true,slots}).length,14)
})
test('自动转背印和双面边界',()=>{
 const r=R.plan({...p,w:20,h:29,slots:['大商3店/HOOD']},true)
 assert.equal(r[0].faces[0].id,'S6')
 const faces=R.plan({...p,face:'both',w:30,h:30})[0].faces
 assert.deepEqual(faces.map(f=>f.w),[25,17.5])
 assert.throws(()=>R.plan({...p,safe:{}},true),/安全区/)
})
test('移除供应链，旧任务不能绕过未开放方向',()=>{
 assert.throws(()=>R.plan({...p,source:'supply'}),/来源/)
 assert.throws(()=>S.prepare({...p,tests:true}),/仅限原版型/)
 assert.throws(()=>S.prepare({...p,slots:['Accu2店/HOOD']}),/仅限原版型/)
})
test('真实分辨率与印刷元数据',()=>{
 const f=R.plan(p)[0].faces[0]
 assert.throws(()=>S.printFile(png(700,1),f),/200 DPI/)
 const b=S.printFile(png(800,1),f);assert.equal(b.toString('ascii',37,41),'pHYs');assert.equal(b.readUInt32BE(41),8000)
})
test('模拟模型返回，重试、主图和 ZIP',async()=>{
 const title='Unisex Wild West Mountain Graphic T-Shirt, Vintage Sunset Tee, Western Landscape Everyday Top, Outdoor Adventure Gift for Nature Lovers, Casual Weekend Streetwear'
 const x={...p,art:'data:image/png;base64,'+png(800,30).toString('base64')}
 const prepared=S.prepare(x),job={files:new Map(),id:'test'}
 assert.throws(()=>R.validate(x,prepared.rows,[title.replace('Sunset','Grinch')]))
 let count=0
 global.fetch=async(url,opts)=>({ok:true,json:async()=>url.endsWith('edits')?{data:[{b64_json:png(60,++count).toString('base64')}]}:{choices:[{message:{content:JSON.stringify({titles:[count++?title:'invalid']})}}]}})
 await S.generate(x,prepared,job)
 assert.equal(count,4);assert.equal(job.rows[0].images.length,2)
 const zip=S.zip(job.files)
 assert.equal(zip.readUInt32LE(zip.length-22),0x06054b50)
 if(process.env.TEST_ZIP)require('fs').writeFileSync(process.env.TEST_ZIP,zip)
})
test('跨版型按店铺迁移，连帽竖图只交 S6，二创限定原版两套',()=>{
 const x={...p,mode:'cross',w:18,h:32,slots:['大商3店/HOOD']}
 assert.deepEqual(S.variantRows(x)[0].faces.map(f=>f.id),['S6'])
 assert.throws(()=>S.variantRows({...x,slots:p.slots}),/其他版型/)
 assert.throws(()=>S.variantRows({...x,rights:false}),/权属/)
 const r={...x,mode:'remix',source:'deviantly',verified:true}
 assert.throws(()=>S.variantRows({...r,verified:false}),/印花校验/)
 assert.throws(()=>S.variantRows({...r,source:'manual'}),/榜单/)
 assert.deepEqual(S.variantRows(r).map(v=>[v.store,v.t,v.band]),[['待测 1','TEE','短'],['待测 2','TEE','长']])
})
test('视觉识别、SOP 规划、标题重试、透明印花与压缩包',async()=>{
 const art='data:image/png;base64,'+png(800,23).toString('base64')
 const x={...p,mode:'cross',slots:['Accu2店/CREW'],safe:{CREW:[28,38,28,38]},art,photo:art,production:true}
 const title='Unisex Wild West Mountain Graphic Crewneck, Vintage Sunset Pullover, Western Landscape Sweatshirt, Outdoor Adventure Gift for Nature Lovers, Casual Weekend Streetwear'
 let count=0
 const api={status:{llm:{configured:true},edit:{configured:true}},inspect:async()=> '落日',direct:async(system,content)=>{
  assert.match(system,/跨版型迁移规则/);assert.equal(JSON.parse(content).vision,'落日')
  return {summary:'方案',sets:[{title:count++?title:'bad',design:'保留',prompt:'正背同框'}]}
 }}
 const plan=await S.variantPlan(x,api)
 assert.equal(count,2)
 assert.equal(plan.sets[0].faces[0].id,'S3')
 Object.assign(plan.sets[0],{art,images:[art,art]})
 assert.ok(S.variantArchive(plan).includes(Buffer.from('印花_S3_正面_1.png')))
 await assert.rejects(S.variantPlan({...x,w:20,h:20},api),/200 DPI/)
})
test('Sister Love 缺词本地修复，保留分档和版型约束',async()=>{
 const name="Women's Funny 'Sister Love' Dabbing Graphic T-Shirt, Black"
 const x={...p,name,core:'',style:'Illustration',audience:'Women',mode:'cross',slots:['叶豪1店/CREW'],photo:'data:image/png;base64,'+png(32,5).toString('base64')}
 let calls=0
 const api={status:{llm:{configured:true},edit:{configured:true}},inspect:async()=> 'Dabbing',direct:async(_,body)=>{
  calls++
  assert.deepEqual(JSON.parse(body).titleRules[0].required,['Sister Love','Illustration','Women'])
  return {summary:'保留图案',sets:[{title:"Women's Funny Sister Love Dabbing Graphic Crewneck, Casual Pullover, Family Reunion Sweatshirt, Matching Sibling Gift for Birthdays and Holidays",design:'保持文字',prompt:'正背同框'}]}
 }}
 const result=await S.variantPlan(x,api)
 assert.equal(calls,1)
 assert.match(result.sets[0].title,/Illustration/)
 const fields={...x,core:'Sister Love'},row={t:'TEE',band:'短'}
 const repaired=R.repairTitle(fields,row,'Funny Dabbing T-Shirt, Casual Tee, Family Matching Top')
 R.validate(fields,[row],[repaired])
 assert.throws(()=>R.validate(fields,[row],[repaired.replace('Illustration','Hand Drawn Art')]),/风格「Illustration」/)
 assert.throws(()=>R.validate(fields,[row],[repaired.replace('T-Shirt','Hoodie')]),/版型混写/)
 assert.equal(R.titleCore(name,'Family'),'Family')
})
