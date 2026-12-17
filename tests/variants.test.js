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
 for(const file of ['art','rules','selection','review','variants','app'])run(fs.readFileSync('web/'+file+'.js','utf8'))
 return {run,nodes,draws}
}
test('跨搜索批量勾选只入池，不读图、不启动合成，同款去重',async()=>{
 const {run,nodes,draws}=workbench()
 assert.equal(nodes['#mainCards'].innerHTML.match(/data-state="idle"/g).length,4)
 run("pickProduct(0,true);cards('山脉');pickProduct(0,true);cards('');pickProduct(1,true)")
 assert.equal(run('picked.size'),2)
 assert.match(nodes['#pickBar'].innerHTML,/加入裂变池/)
 assert.doesNotMatch(nodes['#pickBar'].innerHTML,/一键裂变|水印设置/)
 await run('queuePicked()')
 await run('submitProducts([snapshotProduct(samples[0])])')
 assert.equal(run('tasks.length'),2)
 assert.equal(run('tasks.every(t=>t.state==="waiting"&&!t.png&&!t.original)'),true)
 assert.equal(draws.length,0)
 assert.equal(run('picked.size'),0)
 assert.match(nodes['#joinNotice'].textContent,/已在池中/)
 assert.match(nodes['#taskGrid'].innerHTML,/设置裂变/)
 run('page(0)')
 assert.equal(nodes['#mainCards'].innerHTML.match(/data-state="waiting"/g).length,2)
 assert.equal(run("productKey({id:'123',name:'初始'})===productKey({id:'123',name:'新标题'})"),true)
})
test('离线时仅标准裂变可用，实时预览和重置不完成任务，明确生成仅处理当前款',async()=>{
 const {run,nodes}=workbench()
 await run('submitProducts(samples.slice(0,2).map(snapshotProduct))')
 await run('openStudio(0)')
 assert.equal(nodes.main.innerHTML.match(/需本地服务/g).length,2)
 assert.equal(nodes.main.innerHTML.match(/name="direction" value="[12]" onchange="[^"]+" disabled/g).length,2)
 assert.match(nodes.main.innerHTML,/标准裂变.*跨版型.*二创/)
 assert.doesNotMatch(nodes.main.innerHTML,/AI 生成素材|标题裂变/)
 assert.equal(run('studio.draft.length'),0)
 run("editValue('crop',15);resetEdits()")
 await new Promise(setImmediate)
 assert.equal(run('studio.params.crop'),0)
 run("editValue('crop',10)")
 await new Promise(setImmediate)
 assert.equal(run('tasks[0].state'),'waiting')
 await run('generateResult()')
 assert.equal(run('tasks[0].state'),'waiting')
 nodes['input[name=direction][value="0"]'].checked=true
 await run('generateResult()')
 assert.equal(run('tasks.map(t=>t.state).join()'),'done,waiting')
 assert.equal(run('tasks[0].width'),540)
 assert.equal(run('tasks[0].height'),360)
 assert.equal(run('tasks[0].original===samples[0].cover&&tasks[0].png!==tasks[0].original'),true)
 assert.match(nodes.dialog.innerHTML,/下载 PNG/)
 run('page(0)')
 assert.equal(nodes['#mainCards'].innerHTML.match(/data-state="done"/g).length,1)
})
test('读图失败只影响单品，两个页面标红，修复后仍须手动生成',async()=>{
 const {run,nodes}=workbench()
 run("samples[0].cover='data:image/png,bad'")
 await run('submitProducts(samples.slice(0,2).map(snapshotProduct))')
 await run('openStudio(0)')
 assert.equal(run("tasks.map(t=>t.state).join()"),'failed,waiting')
 assert.match(nodes['#editError'].textContent,/图片解码失败/)
 run('page(1)')
 assert.match(nodes['#failedTasks'].innerHTML,/图片解码失败/)
 run('page(0)')
 assert.match(nodes['#mainCards'].innerHTML,/data-state="failed"/)
 await run("tasks[0].product.src='data:image/png,correct';openStudio(0)")
 assert.equal(run('tasks[0].state'),'waiting')
 assert.equal(run('tasks[0].png'),undefined)
 run('page(1)')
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
