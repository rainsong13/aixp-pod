const {select}=require('./web/selection')
const {colorFlags}=require('./shop')
const {createHistory}=require('./history')

function createResearch(source,cover,{open=createHistory,clock=Date.now}={}){
 let db,pending
 async function collect(batch,online){
  if(!batch)return null
  const data={...batch.snapshot,rows:batch.snapshot.rows.map(row=>({...row}))}
  let library
  const warnings=new Set(batch.warning?[batch.warning]:[])
  try{
   db??=open()
   db.record(batch)
   library=await db.library()
  }catch{warnings.add('历史库暂不可用，未完成历史查重')}
  const todo=batch.pending.filter(x=>x.id&&x.type)
  async function worker(){
   while(todo.length){
    const x=todo.shift(),row=data.rows[x.index]
    const listing=await (online?cover.product(x.id):cover.peek(x.id))
    const details=listing?.details||{}
    let history
    if(library){
     try{history=await db.inspect(x.id,batch,listing,library,online)}
     catch{warnings.add('部分商品未能保存历史记录')}
    }
    const fields={fullTitle:listing?.title||undefined,image:listing?.url||undefined,leaf:details.leaf,
     shop:details.shop,listed:details.listed,official:details.official,...colorFlags(details,x.type)}
    row.audit={fields,path:details.path,colors:details.colors,observedAt:listing?.observedAt,history}
   }
  }
  await Promise.all(Array.from({length:4},worker))
  const result=select(data,clock())
  return {...result,cached:batch.cached,fetchedAt:batch.fetchedAt,warning:[...warnings].join(' · ')}
 }
 return {raw:source,cached:async()=>collect(await source.cached(),false),
  get:()=>pending??=source.get().then(batch=>collect(batch,true)).finally(()=>{pending=null})}
}
module.exports={createResearch}
