const {test}=require('node:test'),vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict')
test('离线首页、搜索、商品表单和上架占位',()=>{
 const nodes={},document={querySelector:k=>nodes[k]??={value:'',innerHTML:'',parentElement:{}},querySelectorAll:()=>[]}
 const scope=vm.createContext({document,window:{scrollTo(){}}})
 for(const file of ['art','rules','selection','review','variants','patterns','products','app'])vm.runInContext(fs.readFileSync('web/'+file+'.js','utf8'),scope)
 assert.match(nodes.main.innerHTML,/开始选品/)
 assert.equal(nodes['#mainCards'].innerHTML.match(/<article/g).length,4)
 vm.runInContext("cards('山脉')",scope)
 assert.equal(nodes['#mainCards'].innerHTML.match(/<article/g).length,1)
 vm.runInContext('start(0)',scope)
 assert.match(nodes.main.innerHTML,/Wild West/)
 assert.match(nodes.main.innerHTML,/工厂安全区/)
 vm.runInContext('page(2)',scope)
 assert.doesNotMatch(nodes.main.innerHTML,/input|button/)
})
test('单文件离线导入、重复选品、隐藏落选原因及补录重筛',async()=>{
 const nodes={},document={querySelector:k=>nodes[k]??={value:'',innerHTML:'',parentElement:{}},querySelectorAll:()=>[]}
 const dialog=document.querySelector('dialog')
 dialog.showModal=()=>{dialog.open=true}
 dialog.close=()=>{dialog.open=false}
 const stored=new Map()
 const scope=vm.createContext({document,localStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)},clearTimeout(){},setTimeout(){},location:{protocol:'file:'},window:{scrollTo(){}}})
 const html=fs.readFileSync('AIXP.html','utf8')
 for(const [,js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(js,scope)
 const date=offset=>new Date(Date.now()-offset*86400000).toISOString().slice(0,10)
 const data={market:'US',list:'pod',data_to:new Date().toISOString(),window:{days:7,start:date(6),end:date(0)},rows:[
  {rank:1,product_id:'1722222222222222222',name:'<b>Garden</b> Hoodie',shop_name:'Store One',units:210,product_type:'hoodie',theme:'Garden',design_style:'text',price_usd:18,images:[{url:'https://example.com/first.webp'},{url:'https://example.com/second.webp'}]},
  {rank:2,product_id:'1722222222222222223',name:'<i>Sticker</i>',shop_name:'Store Two',units:900,product_type:'sticker'}
 ]}
 for(let i=0;i<2;i++){
  await vm.runInContext('selectFlow()',scope)
  assert.match(dialog.innerHTML,/导入美区/)
  await nodes['#snapshot'].onchange({target:{files:[{size:200,text:async()=>JSON.stringify(data)}]}})
  assert.match(nodes.main.innerHTML,/入选<span>0<\/span><\/button><button id="rejected" aria-pressed="false"[^>]*>落选池/)
  assert.match(nodes['#mainCards'].innerHTML,/https:\/\/example.com\/first.webp/)
  assert.doesNotMatch(nodes['#mainCards'].innerHTML,/second.webp|Store One|查看原品|连帽卫衣/)
  assert.match(nodes['#mainCards'].innerHTML,/<h3 class="product-name">&lt;b&gt;Garden/)
  assert.match(nodes['#mainCards'].innerHTML,/<a class="product-photo" href="https:\/\/shop.tiktok.com\/view\/product\/1722222222222222222" target="_blank"/)
  assert.match(nodes['#mainCards'].innerHTML,/onclick="selectPatternProduct\(0\)"/)
  assert.match(nodes['#mainCards'].innerHTML,/aria-label="勾选提取/)
  assert.match(nodes['#mainCards'].innerHTML,/class="item-summary" hidden[^>]*>.*\n.*\n.*待核原因/)
  assert.match(nodes['#mainCards'].innerHTML,/onclick="toggleCard\(this\)"/)
  vm.runInContext("switchPool('rejected')",scope)
  assert.match(nodes['#mainCards'].innerHTML,/非目标版型/)
  assert.match(nodes['#mainCards'].innerHTML,/&lt;i&gt;Sticker/)
  assert.match(nodes['#mainCards'].innerHTML,/7 天销量<\/span><strong>900/)
  assert.match(nodes['#mainCards'].innerHTML,/落选原因 · TYPE · 版型范围/)
  assert.doesNotMatch(nodes['#mainCards'].innerHTML,/Garden/)
  const details={hidden:true},card={querySelector:()=>details,classList:{toggle:(k,v)=>card[k]=v}}
  scope.button={closest:()=>card,setAttribute(k,v){this[k]=v}}
  for(const open of [true,false]){
   vm.runInContext('toggleCard(button)',scope)
   assert.equal(card.expanded,open)
   assert.equal(details.hidden,!open)
   assert.equal(scope.button['aria-expanded'],String(open))
   assert.equal(dialog.open,false)
  }
  vm.runInContext("switchPool('rejected')",scope)
  assert.match(nodes['#mainCards'].innerHTML,/补充资料/)
  assert.doesNotMatch(nodes['#mainCards'].innerHTML,/>加入裂变池|Sticker/)
  assert.match(nodes['#mainCards'].innerHTML,/&lt;b&gt;Garden/)
  assert.doesNotMatch(nodes['#mainCards'].innerHTML,/示例|<b>Garden/)
 }
 assert.match(nodes.main.innerHTML,/导入榜单/)
 vm.runInContext('importList()',scope)
 const larger={...data,rows:Array.from({length:50},(_,i)=>({...data.rows[0],rank:i+1,product_id:String(1800000000000000000n+BigInt(i))}))}
 const json=JSON.stringify(larger)
 await nodes['#snapshot'].onchange({target:{files:[{size:json.length,text:async()=>json}]}})
 assert.equal(nodes['#mainCards'].innerHTML.match(/<article/g).length,50)
 assert.equal(vm.runInContext('batch.stats.scanned',scope),50)
 vm.runInContext('importList()',scope)
 await nodes['#snapshot'].onchange({target:{files:[{size:200,text:async()=>JSON.stringify(data)}]}})
 vm.runInContext("cards('store one')",scope)
 assert.equal(nodes['#amount'].textContent,'1 款')
 vm.runInContext('reviewItem(0)',scope)
 assert.match(dialog.innerHTML,/保存并重新筛选/)
 assert.match(dialog.innerHTML,/历史查重/)
 const evidence={fullTitle:'Garden Hoodie',official:false,leaf:'女士卫衣',history:'new',listed:date(20),image:'https://example.com/one.jpg',
  complete:true,black:true,gray:true,contrast:true,extractable:true,season:'常青',units3:120,w:20,h:20,pxW:1600,pxH:1600,HOOD0:25,HOOD1:24,HOOD2:25,HOOD3:35}
 for(const [key,value] of Object.entries(evidence)){
  assert.ok(dialog.innerHTML.includes('id="ev_'+key+'"'))
  document.querySelector('#ev_'+key).value=typeof value==='boolean'?(value?'yes':'no'):String(value)
 }
 nodes['#ev_official'].value='yes'
 nodes['#ev_black'].value='no'
 nodes['#reviewForm'].onsubmit({preventDefault(){}})
 assert.equal(vm.runInContext('selectionTab',scope),'rejected')
 assert.match(nodes['#mainCards'].innerHTML,/R1 · 店铺认证/)
 assert.doesNotMatch(nodes['#mainCards'].innerHTML,/R3 · 黑灰 SKU/)
 assert.doesNotMatch(nodes['#mainCards'].innerHTML,/>加入裂变池/)
 vm.runInContext('applyBatch(batch);reviewItem(0)',scope)
 assert.match(dialog.innerHTML,/ev_official.*value="yes" selected/)
 nodes['#ev_official'].value='no'
 nodes['#ev_black'].value='yes'
 nodes['#reviewForm'].onsubmit({preventDefault(){}})
 vm.runInContext('applyBatch(batch)',scope)
 assert.match(nodes['#mainCards'].innerHTML,/>加入裂变池/)
 assert.match(nodes['#mainCards'].innerHTML,/<h3 class="product-name">Garden Hoodie/)
 assert.equal(dialog.open,false)
 assert.match(nodes['#mainCards'].innerHTML,/A 档/)
 vm.runInContext('start(0)',scope)
 assert.match(nodes.main.innerHTML,/value="deviantly" selected/)
 assert.match(nodes.main.innerHTML,/value="HOOD" selected/)
 assert.match(nodes.main.innerHTML,/shop.tiktok.com\/view\/product\/1722222222222222222/)
})
