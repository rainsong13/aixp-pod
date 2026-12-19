const sharp=require('sharp')

async function sourcePhoto(src){
 const match=typeof src==='string'&&src.length<=17*1024*1024&&/^data:image\/(?:png|jpe?g|webp|avif|gif|tiff);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(src)
 if(!match)throw Error('原商品图请使用 PNG、JPEG、WebP、AVIF、GIF 或 TIFF')
 const bytes=Buffer.from(match[1],'base64')
 if(bytes.length>12*1024*1024)throw Error('原商品图超过 12 MB')
 try{
  const image=sharp(bytes,{limitInputPixels:32000000})
  const {format}=await image.metadata()
  if(['png','jpeg','webp'].includes(format))return 'data:image/'+format+';base64,'+match[1]
  if(['heif','gif','tiff'].includes(format)){
   const photo=await image.rotate().resize(3072,3072,{fit:'inside',withoutEnlargement:true}).flatten({background:'white'}).jpeg({quality:95}).toBuffer()
   if(photo.length<=12*1024*1024)return 'data:image/jpeg;base64,'+photo.toString('base64')
  }
 }catch{}
 throw Error('原商品图无法解码，请检查格式和尺寸')
}

// Only clear a uniform matte connected to the perimeter. Preserve enclosed print colors.
function clearMatte(data,w,h){
 const edge=[]
 for(let x=0;x<w;x++)edge.push(x,(h-1)*w+x)
 for(let y=1;y<h-1;y++)edge.push(y*w,y*w+w-1)
 const bg=[0,1,2].map(c=>edge.map(i=>data[i*4+c]).sort((a,b)=>a-b)[edge.length>>1])
 const near=i=>Math.max(Math.abs(data[4*i]-bg[0]),Math.abs(data[4*i+1]-bg[1]),Math.abs(data[4*i+2]-bg[2]))<=24
 if(edge.filter(near).length<edge.length*.98)throw Error('生成图背景不均匀，无法安全去底')
 const queue=new Uint32Array(w*h)
 let end=0
 function visit(i){
  if(data[4*i+3]&&near(i)){data[4*i+3]=0;queue[end++]=i}
 }
 edge.forEach(visit)
 for(let n=0;n<end;n++){
  const i=queue[n]
  if(i%w)visit(i-1)
  if(i%w<w-1)visit(i+1)
  if(i>=w)visit(i-w)
  if(i<w*(h-1))visit(i+w)
 }
}
async function transparentPrint(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length>24*1024*1024)throw Error('生成图为空或超过 24 MB')
 const image=sharp(bytes,{limitInputPixels:4096**2})
 const {width,height,format}=await image.metadata()
 if(!['png','jpeg','webp','heif'].includes(format))throw Error('生成图格式无法解码')
 if(Math.min(width,height)<1024||Math.max(width,height)>4096)throw Error('生成图宽高需在 1024–4096 像素之间')
 const data=await image.toColourspace('srgb').ensureAlpha().raw().toBuffer()
 let opaque=true
 for(let i=3;i<data.length;i+=4)if(data[i]!==255){opaque=false;break}
 if(opaque)clearMatte(data,width,height)
 return sharp(data,{raw:{width,height,channels:4}}).png().toBuffer()
}
module.exports={sourcePhoto,transparentPrint}
