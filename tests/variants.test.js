const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const {randomUUID}=require('node:crypto')
function workbench(){
 const nodes={},draws=[],document={
  querySelector:key=>nodes[key]??={value:'',innerHTML:'',parentElement:{},removeAttribute(){},showModal(){this.open=true},close(){this.open=false}},querySelectorAll:()=>[],
  createElement(tag){
   assert.equal(tag,'canvas')
   return {getContext:()=>({globalAlpha:1,drawImage(img,...args){draws.push([this.globalAlpha,...args])}}),
    toBlob:cb=>cb('data:image/png;base64,AA=='),toDataURL:()=>'data:image/png;base64,AA=='}
  }
 }
 class Image{
  set src(s){this.width=600;this.height=400;queueMicrotask(()=>s.includes('bad')?this.onerror():this.onload())}
 }
 const scope=vm.createContext({window:{scrollTo(){}},requestAnimationFrame:queueMicrotask,setTimeout,clearTimeout,crypto:{randomUUID},Image,document,location:{protocol:'file:'}})
 const run=s=>vm.runInContext(s,scope)
 for(const file of ['art','rules','selection','review','variants','patterns','products','app'])run(fs.readFileSync('web/'+file+'.js','utf8'))
 return {run,nodes,draws}
}
test('入口聚焦图案与关联商品，选品多选用于批量提取',()=>{
 const {run,nodes}=workbench()
 assert.match(nodes['nav'].innerHTML,/图案库.*商品池/)
 assert.doesNotMatch(nodes['nav'].innerHTML,/裂变池/)
 assert.doesNotMatch(nodes['#mainCards'].innerHTML,/加入裂变池/)
 run("visibleProducts=[{id:'1722222222222222222',status:'pending',name:'商品一'},{id:'1722222222222222223',status:'pending',name:'商品二'}];pickProduct(0,true);pickProduct(1,true)")
 assert.match(nodes['#pickBar'].innerHTML,/已选 2 款/)
 assert.match(nodes['#pickBar'].innerHTML,/一键提取图案/)
 assert.match(nodes['#pickBar'].innerHTML,/精细识别/)
 run('page(1)')
 assert.match(nodes.main.innerHTML,/商品池/)
 assert.doesNotMatch(nodes.main.innerHTML,/裂变池/)
})
test('筛选后的选品对象可带入图案库',()=>{
 const {run}=workbench()
 run("visibleProducts=[{id:'1722222222222222222',name:'测试商品',cover:'data:image/png;base64,AAAA',units7:20}];patternBoard=()=>{};selectPatternProduct(0)")
 assert.equal(run('patternProduct.id'),'1722222222222222222')
 assert.equal(run('patternProduct.units7'),20)
})
test('整图曝光、冷暖和饱和度保留透明度，居中裁剪不放大原图',()=>{
 const {run}=workbench()
 const pixel=params=>Array.from(run("(()=>{const a=new Uint8ClampedArray([100,80,60,47]);tonePixels(a,{...defaults,"+params+"});return a})()"))
 assert.deepEqual(pixel(''),[100,80,60,47])
 assert.deepEqual(pixel('warmth:20'),[112,80,48,47])
 assert.ok(pixel('exposure:1')[0]>100&&pixel('exposure:-1')[0]<100)
 const mono=pixel('saturation:0')
 assert.equal(mono[0],mono[2])
 assert.equal(mono[3],47)
 assert.deepEqual(Array.from(run('cropBox({width:800,height:600},10)')),[40,30,720,540])
})
test('多图层分别使用透明度与九宫格位置，保留宽高比，预览缩小不影响导出',async()=>{
 const {run,draws}=workbench()
 await run(`composeImage(samples[0].cover,[{...makeLayer(watermarks[0]),position:0,size:30,opacity:40},{...makeLayer(watermarks[0]),position:4,size:60,opacity:80}],300)`)
 assert.deepEqual(draws,[[1,0,0,600,400,0,0,300,200],[.4,8,8,60,40],[.8,90,60,120,80]])
 assert.equal(run('watermarks.length'),5)
 for(let i=0;i<9;i++){
  const [x,y,w,h]=run(`placement({position:${i},size:80},400,600,{width:200,height:300})`)
  assert.ok(x>=0&&y>=0&&x+w<=400&&y+h<=600)
 }
})
test('规划和生图两盏灯独立显示完成、进行及失败状态',()=>{
 const {run}=workbench()
 assert.match(run("aiSteps('planning')"),/blue">规划中.*gray">待生图/)
 assert.match(run("aiSteps('planError')"),/red">规划失败.*gray">待生图/)
 assert.match(run("aiSteps('drawing')"),/green">规划完成.*blue">生图中/)
 assert.match(run("aiSteps('drawError')"),/green">规划完成.*red">生图失败/)
 assert.match(run("aiSteps('done')"),/green">规划完成.*green">生图完成/)
})
test('提取时追加新商品，首款失败不阻塞后续任务，精细识别按入队时设置',async()=>{
 const {run,nodes}=workbench()
 run(`location.protocol='http:'
 const calls=[],firstDone=new Promise(resolve=>globalThis.finishFirst=resolve)
 fetch=async(url,opts)=>{
  if(opts.method==='POST'){
   const data=JSON.parse(opts.body)
   calls.push([data.product.name,data.precise])
   return {ok:true,json:async()=>({id:calls.length})}
  }
  return {ok:true,json:async()=>url.endsWith('/1')?firstDone:{state:'done',result:['pattern2']}}
 }
 selectionPhoto=()=> 'data:image/png;base64,AAAA'
 const a={id:'1722222222222222222',name:'商品一'},b={id:'1722222222222222223',name:'商品二'}
 picked.add(a)`)
 const running=run('extractPicked()')
 await new Promise(resolve=>setImmediate(resolve))
 run('picked.add(b);batchPrecise=true;updatePickBar()')
 assert.match(nodes['#pickBar'].innerHTML,/加入提取队列/)
 await run('extractPicked()')
 assert.equal(run('calls.length'),1)
 run("finishFirst({state:'failed',error:'首款失败'})")
 await running
 assert.equal(run('JSON.stringify(calls)'),JSON.stringify([['商品一',false],['商品二',true]]))
 assert.match(nodes['#extractionQueue'].innerHTML,/首款失败/)
 assert.match(nodes['#extractionQueue'].innerHTML,/查看图案/)
 assert.equal(run('patternLinks.get(b.id).id'),'pattern2')
})
