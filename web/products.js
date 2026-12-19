const productImage=id=>'/api/products/'+id+'/image'
async function productBoard(){
 main.innerHTML=`<section class="variant-heading line"><div><h1>商品池</h1><p>这里展示从图案资产生成的商品图。打开商品可追溯到来源图案。</p></div><button onclick="page(3)">去图案库</button></section><p id="productMessage" role="status">正在加载商品…</p><section class="grid" id="productGrid"></section>`
 try{
  const {rows}=await api('products')
  if(!$('#productGrid'))return
  $('#productMessage').textContent=rows.length+' 个关联商品'
  $('#productGrid').innerHTML=rows.map(x=>`<article class="card glass pattern-card"><button class="pattern-thumb product-thumb" onclick="productDetail('${x.id}')"><img loading="lazy" src="${productImage(x.id)}" alt="${esc(x.title)}"></button><div class="pattern-card-body"><h3>${esc(x.title)}</h3><small>${esc(types[x.garment]||x.garment)} · ${esc(x.color)} · ${esc(x.placement)}</small><button class="soft full" onclick="productDetail('${x.id}')">查看商品与来源</button></div></article>`).join('')||'<div class="glass empty"><h3>还没有关联商品</h3><p>到图案库选择图案，规划或手动生成商品图。</p><button onclick="page(3)">去图案库</button></div>'
 }catch(e){if($('#productMessage'))$('#productMessage').textContent=e.message}
}
async function productDetail(id){
 try{
  const {product:p,pattern}=await api('products/'+id)
  nav(1)
  main.innerHTML=`<section class="variant-heading line"><div><h1>商品详情</h1><p>从图案生成的商品图</p></div><button onclick="page(1)">返回商品池</button></section>
  <div class="work"><section class="panel glass"><img class="pattern-large product-large" src="${productImage(id)}" alt="${esc(p.title)}"><div class="group"><a class="btn soft" href="${productImage(id)}" download="${id}.${p.image_type==='jpeg'?'jpg':'png'}">下载商品图</a></div></section>
  <aside class="panel glass"><h2>${esc(p.title)}</h2><div class="product-facts"><p><b>商品 ID</b> ${esc(p.id)}</p><p><b>生成时间</b> ${esc(p.created_at)}</p><p><b>服装款式</b> ${esc(types[p.garment]||p.garment)}</p><p><b>衣身颜色</b> <span class="pattern-swatch" style="background:${p.color}"></span>${esc(p.color)}</p><p><b>印花位置</b> ${esc(p.placement)}</p></div><details open><summary>来源图案</summary><button class="pattern-source-link" onclick="patternDetail('${pattern.id}')"><img src="${patternImage(pattern.id)}" alt="${esc(pattern.description)}"><span>${esc(pattern.description)}<small>${esc(pattern.kind||'未分类')} · ${esc(pattern.id)}</small></span></button></details></aside></div>`
 }catch(e){toast(e.message)}
}
