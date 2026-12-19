const version='60-20-v2'

const prefix='radar-pilot:'+self.registration.scope+':', cache=prefix+version
const assets=['index.html','rp-60-v1-manifest.webmanifest','rp-60-v1-radar-192.png','rp-60-v1-radar-512.png'].map(n=>new URL(n,self.registration.scope).href)
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(assets))))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cache).map(k=>caches.delete(k))))))
self.addEventListener('fetch',event=>{
 const req=event.request
 const address=new URL(req.url)
 address.hash=''
 const url=address.href===self.registration.scope?assets[0]:address.href
 if(req.method!=='GET'||!assets.includes(url))return
 event.respondWith((async()=>{
   const store=await caches.open(cache)
   if(url!==assets[0])return (await store.match(url))||fetch(req)
   try{
     const fresh=await fetch(req,{cache:'no-cache'})
     if(fresh.ok&&!fresh.redirected&&fresh.headers.get('content-type')?.includes('text/html')){
       try{await store.put(url,fresh.clone())}catch{}
     }
     return fresh
   }catch(error){
     const saved=await store.match(url)
     if(saved)return saved
     throw error
   }
 })())
})
