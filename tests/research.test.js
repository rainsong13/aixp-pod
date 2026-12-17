const test=require('node:test'),assert=require('node:assert/strict')
const {mkdtemp,rm,writeFile}=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {readListing,colorFlags}=require('../shop')
const {createHistory,closeMatch}=require('../history')
const {createResearch}=require('../research')
const {select}=require('../web/selection')
const id='1732141251453686616',now=Date.parse('2026-12-15T02:30:00Z'),url='https://p16.ttcdn-us.com/image.webp'
const row={rank:1,product_id:id,product_type:'t-shirt',name:'Short',units:100,price_usd:19,units_daily_14d:[...Array(7).fill(null),null,10,10,10,null,20,20]}
const data={market:'US',list:'pod',data_to:'2026-12-14T09:00:00Z',window:{start:'2026-12-08',end:'2026-12-14',days:7},rows:[row]}
const batch={...select(data,now),fetchedAt:now}
const page=component_data=>'<script type="application/json" id="__MODERN_ROUTER_DATA__">'+JSON.stringify({loaderData:{page:{page_config:{components_map:{a:{component_data}}}}}})+'</script>'
const colors=['Black','Washed-Grey','White']
const listing={product_info:{product_id:id,title:'Actual name',seller_id:'55',sold_count:'2000',images:[{url_list:[url]}],
 sale_props:[{prop_name:'Color',sale_prop_values:colors.map(prop_value=>({prop_value}))}],
 skus:colors.map(prop_value=>({sku_sale_props:[{prop_name:'Color',prop_value}]}))},
 categories:['601152','842248','601302'].map(category_id=>({category_name:'label',category_id})),
 shop_info:{seller_id:'55',shop_name:'Store',official_creator_uid:'1111'}}
test('商品与店铺同 ID，SKU 与选项交叉核验，不用榜单标题推断类目或认证',()=>{
 const a=readListing(page(listing),id)
 assert.equal(a.first,url)
 assert.equal(a.details.leaf,'女士短袖')
 assert.equal(a.details.counter,2000)
 assert.equal(a.details.official,undefined)
 assert.equal(readListing(page(listing),'1732141251453686617'),null)
 assert.equal(readListing(page({...listing,categories:null,category_info:{recommended_categories:listing.categories}}),id).details.leaf,undefined)
 assert.equal(readListing(page({...listing,shop_info:{seller_id:'55',badges:[{name:'Official Shop'}]}}),id).details.official,true)
 assert.equal(readListing(page({...listing,shop_info:{seller_id:'99',badges:[{name:'Official Shop'}]}}),id).details.official,undefined)
 assert.deepEqual(colorFlags(a.details,'TEE'),{black:true,gray:true})
 assert.equal(colorFlags({colors:['Black','Hoodie-Grey'],completeColors:true},'TEE').gray,false)
 assert.equal(colorFlags({colors:['Black','Washed'],completeColors:true},'TEE').gray,undefined)
 assert.equal(colorFlags({colors:['Mixed Color 4'],completeColors:true},'TEE').black,undefined)
 assert.equal(colorFlags({colors:['Black'],completeColors:false},'TEE').gray,undefined)
 assert.equal(readListing(page({...listing,categories:[{category_name:"Kids' Fashion"},{category_name:'Girls'},{category_name:'Tops'}]}),id).details.leaf,"Kids' Fashion / Girls / Tops")
})
test('本地历史跨重启、同日期对齐、首图指纹不自动认定为已铺图案',async t=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'aixp-history-'))
 t.after(()=>rm(dir,{force:true,recursive:true}))
 let downloads=0
 const opts={dir,download:async()=>{downloads++;return Buffer.from('cover')}}
 const prev={...batch,start:'2026-12-07',end:'2026-12-13',dataTo:'2026-12-13T09:00:00Z',fetchedAt:now-86400000,
  snapshot:{rows:[{...row,units:90,units_daily_14d:[...Array(7).fill(null),10,10,10,10,10,20,20]}]}}
 let db=createHistory(opts)
 db.record(prev)
 db.close()
 db=createHistory(opts)
 t.after(()=>db.close())
 const product={url,title:'Actual name',observedAt:now,details:readListing(page(listing),id).details}
 const cover={product:async()=>product,peek:async()=>product}
 const source={get:async()=>batch,cached:async()=>batch}
 const service=createResearch(source,cover,{open:()=>db,clock:()=>now})
 const live=await service.get(),cached=await service.cached()
 assert.deepEqual(live,cached)
 const x=live.pending[0],h=live.snapshot.rows[0].audit.history
 assert.equal(h.firstSeen,prev.fetchedAt)
 assert.equal(x.units3,60)
 assert.match(x.salesMethod,/历史同日/)
 assert.equal(x.name,'Actual name')
 assert.equal(x.leaf,'女士短袖')
 assert.ok(!x.missing.includes('封面原图链接')&&!x.missing.includes('黑灰 SKU'))
 assert.ok(x.missing.includes('上架日期')&&x.missing.includes('历史查重'))
 assert.equal(downloads,1)
 assert.equal(h.coverMD5.length,32)
 const sql=new DatabaseSync(path.join(dir,'history.sqlite'),{readOnly:true})
 assert.equal(sql.prepare('SELECT count(*) n FROM weekly').get().n,2)
 assert.equal(sql.prepare('SELECT sold FROM shop').get().sold,2000)
 assert.equal(sql.prepare('SELECT count(*) n FROM products').get().n,1)
 sql.close()
 assert.ok(closeMatch('f000000000000000','0000000000000000'))
 assert.ok(!closeMatch('ffffffffffffffff','0000000000000000'))
 await writeFile(path.join(dir,'artwork',id+'.png'),'identical artwork')
 await writeFile(path.join(dir,'library','old.png'),'identical artwork')
 assert.equal((await service.get()).rejected[0].code,'HISTORY')
 assert.equal(batch.snapshot.rows[0].audit,undefined)
})
test('没有历史库不能伪造已查重，历史销量冲突保留待核',async()=>{
 const product={url,title:'Full'}
 const service=createResearch({get:async()=>batch},{product:async()=>product},{open(){throw Error('readonly')},clock:()=>now})
 const result=await service.get()
 assert.match(result.warning,/历史库/)
 assert.ok(result.pending[0].missing.includes('历史查重'))
 const conflict=select({...data,rows:[{...row,audit:{history:{previous:[10,99,10,10,20,20,null]}}}]},now)
 assert.match(conflict.pending[0].issue,/冲突/)
})
