// Dos medios en memoria para el cambio de clase. Las pestañas nunca comparten entradas.
self.addEventListener('install', e=>e.waitUntil(self.skipWaiting()))
self.addEventListener('activate', e=>e.waitUntil(self.clients.claim()))
const recent=new Map()
function obtain(id,name){
  const k=id+'|'+name
  const p=recent.get(k)||openMedia(id,name).catch(err=>{
    if(recent.get(k)===p)recent.delete(k)
    throw err
  })
  recent.delete(k)
  recent.set(k,p)
  if(recent.size>2)recent.delete(recent.keys().next().value)
  return p
}
self.addEventListener('message',e=>{
  if(e.data?.type==='precargar34' && e.source?.id && e.source.url?.startsWith(self.registration.scope) &&
     /^juego\/(?:videos|cat37)\/(?:V(?:0[1-9]|[12][0-9]|3[0-2])|T(?:0[1-9]|1[0-4]))\.mp4$/.test(e.data.name)){
    e.waitUntil(obtain(e.source.id,e.data.name).catch(()=>{}))
  }
})
async function openMedia(clientId,name) {
  const page=await self.clients.get(clientId)
  if(!page || !page.url.startsWith(self.registration.scope))throw Error()
  const pair=new MessageChannel()
  const key=await new Promise((ok,fail)=>{
    const t=setTimeout(()=>{pair.port1.close();fail()},5000)
    pair.port1.onmessage=e=>{clearTimeout(t);pair.port1.close();ok(e.data)}
    page.postMessage('medio',[pair.port2])
  })
  const additionalData=new TextEncoder().encode(name)
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',additionalData))
  const file=Array.from(hash.slice(0,16),v=>v.toString(16).padStart(2,'0')).join('')+'.bin'
  for(let n=0;n<2;n++){
    const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),45000)
    try{
      const response=await fetch(new URL(file,self.registration.scope),{cache:n?'reload':'no-cache',signal:ctrl.signal})
      if(!response.ok)throw Error()
      const data=new Uint8Array(await response.arrayBuffer())
      return await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData},key,data.slice(12))
    }catch(error){
      if(n)throw error
      await new Promise(resolve=>setTimeout(resolve,700))
    }finally{clearTimeout(timer)}
  }
}
async function media(e,name) {
  const id=e.clientId
  if(!id)return new Response(null,{status:403})
  let bytes
  try{bytes=await obtain(id,name)}catch{return new Response(null,{status:503})}
  const size=bytes.byteLength, headers={'Content-Type':name.endsWith('.mp4')?'video/mp4':'audio/mpeg','Accept-Ranges':'bytes','Cache-Control':'no-store'}
  let start=0,end=size-1,status=200
  const range=e.request.headers.get('Range')?.match(/^bytes=(\d*)-(\d*)$/i)
  if(range){
    if(range[1]){start=+range[1];if(range[2])end=Math.min(end,+range[2])}
    else start=Math.max(0,size-Number(range[2]))
    if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
    headers['Content-Range']='bytes '+start+'-'+end+'/'+size;status=206
  }
  headers['Content-Length']=String(end-start+1)
  return new Response(e.request.method==='HEAD'?null:new Uint8Array(bytes,start,end-start+1),{status,headers})
}
self.addEventListener('fetch',e=>{
  if(!e.request.url.startsWith(self.registration.scope))return
  const name=e.request.url.slice(self.registration.scope.length).split('?')[0]
  if(/^[\w.\/-]+\.(mp4|mp3)$/.test(name))e.respondWith(media(e,name))
})
