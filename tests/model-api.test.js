const test=require('node:test'),assert=require('node:assert/strict')
const {createModelApi}=require('../model-api')
const keys={LLM_API_KEY:'planning-key',EDIT_API_KEY:'editing-key'}
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const image='data:image/png;base64,'+png
test('规划只调用一次文本接口，返回方案和指令，不触发编辑',async()=>{
 const calls=[],plan={summary:'调整曝光',prompt:'略微提亮背景'}
 const api=createModelApi({...keys,LLM_BASE_URL:'https://example.org/v1/',LLM_MODEL:'planner'},async(...args)=>{
  calls.push(args)
  return Response.json({choices:[{message:{content:JSON.stringify(plan)}}]})
 })
 assert.deepEqual(await api.plan({brief:'增加亮度'}),plan)
 assert.equal(calls.length,1)
 const [[url,req]]=calls,body=JSON.parse(req.body)
 assert.equal(url,'https://example.org/v1/chat/completions')
 assert.equal(req.headers.Authorization,'Bearer planning-key')
 assert.equal(body.model,'planner')
 assert.equal(body.messages[1].content,'增加亮度')
 assert.equal(body.response_format.type,'json_object')
 assert.doesNotMatch(JSON.stringify(api.status),/-key/)
})
test('单次视觉分析同时返回类型、描述与提取重点',async()=>{
 const calls=[]
 const info={kind:'文字图案',description:'蓝色字母和花朵',extraction:'保留蓝色字母，移除衣身'}
 const api=createModelApi(keys,async(url,req)=>{calls.push({url,body:JSON.parse(req.body)});return Response.json({choices:[{message:{content:JSON.stringify(info)}}]})})
 assert.deepEqual(await api.analyzePattern(image,{name:'花卉 T 恤',sales:100}),info)
 assert.equal(calls.length,1)
 assert.equal(calls[0].body.messages[1].content[1].type,'image_url')
 assert.match(calls[0].body.messages[1].content[0].text,/花卉 T 恤/)
})
test('API易图片编辑按顺序发送多张参考图并读取 PNG',async()=>{
 let call
 const api=createModelApi(keys,async(url,req)=>{
  call={url,req}
  return Response.json({data:[{b64_json:png}]})
 })
 const out=await api.edit({prompt:'调整背景',images:[image,image]})
 const {url,req}=call
 assert.equal(url,'https://api.apiyi.com/v1/images/edits')
 assert.equal(req.headers.Authorization,'Bearer editing-key')
 assert.equal(req.redirect,'error')
 assert.equal(req.body.get('model'),'gpt-image-2.6-sunburst')
 assert.equal(req.body.get('prompt'),'调整背景')
 assert.equal(req.body.get('output_format'),'png')
 assert.equal(req.body.has('response_format'),false)
 assert.deepEqual(req.body.getAll('image[]').map(f=>f.name),['ref-1.png','ref-2.png'])
 assert.equal(out.toString('base64'),png)
})
test('不借用旧密钥，不接收远程图或非法参数',async()=>{
 let calls=0
 const api=createModelApi({AI_KEY:'legacy',LLM_API_KEY:'planner'},async()=>{calls++})
 assert.equal(api.status.edit.configured,false)
 await assert.rejects(api.edit({images:[image],prompt:'编辑'}),/EDIT_API_KEY/)
 await assert.rejects(api.edit({images:['https://example.org'],prompt:'编辑'}),/参考图/)
 await assert.rejects(api.edit({images:[image],prompt:'编辑',size:'bad'}),/尺寸/)
 assert.equal(calls,0)
})
test('上游错误不泄露原始响应，规划结果缺字段时拒绝',async()=>{
 const api=createModelApi(keys,async()=>new Response('secret',{status:401}))
 await assert.rejects(api.plan({brief:'测试'}),e=>e.message.includes('401')&&!e.message.includes('secret'))
 await assert.rejects(createModelApi(keys,async()=>Response.json({})).plan({brief:'测试'}),/摘要/)
})
test('切换服务商不会转发已存密钥，原样展示新型号且不添加本地候选',async()=>{
 const {configure}=require('../model-api')
 const env={...keys,LLM_BASE_URL:'https://api.deepseek.com'}
 const fake=async()=>Response.json({data:[{id:'gpt-image-2'},{id:'deepseek-v4-pro'},{id:'新模型/2027 @beta'},{id:'gpt-image-2'}]})
 await assert.rejects(configure(env,{role:'llm',provider:'apiyi'},fake),/Key/)
 const req={role:'edit',provider:'apiyi'}
 const list=await configure(env,req,fake)
 assert.deepEqual(list.ids,['gpt-image-2','deepseek-v4-pro','新模型/2027 @beta'])
 assert.equal(list.alternatives,undefined)
 for(const role of ['edit','llm']){
  const model='新模型/2027 @beta',input={...req,role,key:'test-model-token'}
  assert.deepEqual((await configure(env,input,fake)).ids,list.ids)
  assert.equal((await configure(env,{...input,model},fake)).values[role==='edit'?'EDIT_MODEL':'LLM_MODEL'],model)
  await assert.rejects(configure(env,{...input,model:'unlisted',unlisted:true},fake),/不在服务商列表/)
 }
})
test('Nano Banana 使用原生 Gemini 图文接口',async()=>{
 let call,withText=false
 const api=createModelApi({...keys,EDIT_MODEL:'gemini-3-pro-image'},async(url,req)=>{
  call={url,body:JSON.parse(req.body)}
  return Response.json({candidates:[{content:{parts:[...(withText?[{text:'{"kind":"插画","description":"蓝色花朵"}'}]:[]),{inlineData:{data:png,mimeType:'image/png'}}]}}]})
 })
 assert.equal((await api.edit({images:[image],prompt:'编辑'})).toString('base64'),png)
 assert.equal(call.url,'https://api.apiyi.com/v1beta/models/gemini-3-pro-image:generateContent')
 assert.equal(call.body.contents[0].parts[0].inlineData.data,png)
 assert.equal(call.body.model,undefined)
 withText=true
 const bytes=await api.edit({images:[image],prompt:'提取',includeText:true})
 assert.equal(bytes.analysis,'{"kind":"插画","description":"蓝色花朵"}')
 assert.deepEqual(call.body.generationConfig.responseModalities,['TEXT','IMAGE'])
})
test('只授权 Nano Banana 3 的令牌可以发现、保存并使用原生协议',async()=>{
 const {configure}=require('../model-api'),model='gemini-nano-banana-3'
 const req={role:'edit',provider:'apiyi',key:'test-model-token'}
 const list=async()=>Response.json({data:[{id:model}]})
 assert.deepEqual((await configure({},req,list)).ids,[model])
 const {values}=await configure({},{...req,model},list)
 let endpoint
 const api=createModelApi(values,async url=>{
  endpoint=url
  return Response.json({candidates:[{content:{parts:[{inlineData:{data:png}}]}}]})
 })
 await api.edit({images:[image],prompt:'编辑'})
 assert.equal(endpoint,'https://api.apiyi.com/v1beta/models/'+model+':generateContent')
})
test('DeepSeek Pro 使用同一账户的 Flash 读图，Pro 仅接收文本',async()=>{
 const calls=[]
 const api=createModelApi({...keys,LLM_BASE_URL:'https://api.deepseek.com',LLM_MODEL:'deepseek-v4-pro'},async(url,opts)=>{
  calls.push(JSON.parse(opts.body))
  return Response.json({choices:[{message:{content:calls.length===1?'图案':'{"summary":"ok"}'}}]})
 })
 const seen=await api.inspect(image)
 assert.equal((await api.direct('SOP',seen)).summary,'ok')
 assert.deepEqual(calls.map(c=>c.model),['deepseek-flash','deepseek-v4-pro'])
 assert.equal(calls[0].messages[0].content[1].image_url.url,image)
 assert.ok(!JSON.stringify(calls[1]).includes(png))
})
test('DeepSeek 兼容保活行、推理片段和分段 JSON 方案',async()=>{
 const lines=[': keep-alive',...['```json\n{"summary":','"ok"}\n```'].map(content=>'data: '+JSON.stringify({choices:[{delta:{content}}]})),'data: [DONE]']
 const api=createModelApi({...keys,LLM_BASE_URL:'https://api.deepseek.com'},async()=>new Response(lines.join('\r\n\r\n')))
 assert.deepEqual(await api.direct('规则','商品'),{summary:'ok'})
})
test('模型空响应、网页和超时分别诊断，不暴露原文',async()=>{
 for(const [body,error] of [['',/空内容/],['<html>secret',/网页/],['{',/不完整/]]){
  const api=createModelApi(keys,async()=>new Response(body))
  await assert.rejects(api.inspect(image),e=>error.test(e.message)&&!e.message.includes('secret'))
 }
 const api=createModelApi(keys,async()=>({ok:true,arrayBuffer:async()=>{throw new DOMException('abort','TimeoutError')}}))
 await assert.rejects(api.inspect(image),/超时/)
})
test('图片接口直接返回 PNG 时也可读取',async()=>{
 const api=createModelApi({...keys,EDIT_MODEL:'gemini-nano-banana-3'},async()=>new Response(Buffer.from(png,'base64')))
 assert.equal((await api.edit({prompt:'调整',images:[image]})).toString('base64'),png)
})
test('生图 429 遵守 Retry-After，不重复调用，不泄露服务商原文',async()=>{
 let calls=0
 const api=createModelApi(keys,async()=>{
  calls++
  return new Response('rate limit secret',{status:429,headers:{'Retry-After':'25'}})
 })
 for(let i=0;i<2;i++)await assert.rejects(api.edit({prompt:'编辑',images:[image]}),e=>e.status===429&&e.retryAfter===25&&!e.message.includes('secret'))
 assert.equal(calls,1)
})
test('明确的余额不足不提示等待',async()=>{
 const api=createModelApi(keys,async()=>Response.json({error:{code:'insufficient_quota'}},{status:429}))
 await assert.rejects(api.edit({prompt:'编辑',images:[image]}),e=>e.status===429&&!e.retryAfter&&e.message.includes('余额'))
})
