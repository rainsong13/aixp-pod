// Read only the current product in the public document. Never evaluate page scripts.
const paths={
 '601152/842248/601302':'女士短袖','601152/842248/601295':'女士卫衣',
 '824328/839944/601226':'男士T恤','603014/834568/835720/1071632':'运动外套＆卫衣',
 '603014/834568/835720/1070864':'运动T恤'
}
function category(chain){
 if(!Array.isArray(chain)||chain.length<3)return {}
 const path=chain.map(c=>c?.category_name).filter(s=>typeof s==='string').slice(0,6)
 const ids=chain.map(c=>c?.category_id).join('/')
 const target=Object.keys(paths).find(p=>ids===p||ids.startsWith(p+'/'))
 let leaf=paths[target]
 if(!leaf&&/^Kids' Fashion$/i.test(path[0]))leaf=path.slice(0,3).join(' / ')
 // A general sports top is ambiguous until we see the specific child category.
 if(!leaf&&path[0]==='Menswear & Underwear'&&path[1]==="Men's Tops"&&path[2]==='Hoodies & Sweatshirts')leaf='男士卫衣'
 if(!leaf&&/^(Men|Women)'s Tops$/.test(path[1])&&path[2]==='Knitwear & Sweaters')leaf=path[1].startsWith('Men')?'男士毛衣与针织衫':'女士毛衣与针织衫'
 return {path,leaf}
}
function skuColors(product){
 const color=p=>/^colou?r$/i.test(p?.prop_name?.trim())
 const axis=product.sale_props?.find(color)
 if(!axis||!Array.isArray(axis.sale_prop_values)||!Array.isArray(product.skus))return {}
 const names=new Set(product.skus.flatMap(s=>s.sku_sale_props?.filter(color).map(p=>p.prop_value?.trim())||[]))
 const options=axis.sale_prop_values.map(v=>v.prop_value?.trim()).filter(Boolean)
 const colors=options.filter(value=>names.has(value))
 if(!colors.length)return {}
 return {colors,completeColors:colors.length===options.length&&names.size===colors.length}
}
function colorFlags(details,type){
 const labels=details?.colors||[]
 const matching=labels.filter(label=>{
  if(/hoodie/i.test(label))return type==='HOOD'
  if(/sweatshirt/i.test(label))return type==='CREW'
  if(/t[ _-]?shirt|tee\b/i.test(label))return type==='TEE'
  return true
 })
 const explicit=details?.completeColors&&matching.length&&matching.every(s=>/^(?:black|gray|grey|white|navy|red|blue|green|yellow|pink|purple|khaki|brown|orange|beige)['’]?(?:\s*\d+)?$/i.test(s))
 const has=re=>matching.some(s=>re.test(s.replaceAll('_',' ')))?true:explicit?false:undefined
 return {black:has(/\bblack\d*\b/i),gray:has(/\bgr[ae]y\d*\b/i)}
}
function readListing(html,id){
 const json=html.match(/<script\b[^>]*\bid=["']__MODERN_ROUTER_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)?.[1]
 if(!json)return null
 try{
  const pages=Object.values(JSON.parse(json).loaderData)
  for(const page of pages){
   for(const component of Object.values(page?.page_config?.components_map||{})){
    const data=component?.component_data,product=data?.product_info
    if(!product||product.product_id!==id)continue
    const shop=data.shop_info?.seller_id===product.seller_id?data.shop_info:null
    const fullTitle=typeof product.title==='string'?product.title.trim():''
    const details={...category(data.categories),...skuColors(product)}
    if(typeof shop?.shop_name==='string')details.shop=shop.shop_name
    if(/^\d+$/.test(product.sold_count)&&Number.isSafeInteger(Number(product.sold_count)))details.counter=Number(product.sold_count)
    // Only explicit shop badges qualify. Presence of a creator ID or seller rating proves nothing.
    if(shop?.badges?.some(b=>/^Official Shop$/i.test(b?.name)))details.official=true
    if(/^\d{4}-\d{2}-\d{2}$/.test(product.listing_date))details.listed=product.listing_date
    return {fullTitle,first:product.images?.[0]?.url_list?.[0],details}
   }
  }
 }catch{}
 return null
}
module.exports={readListing,colorFlags}
