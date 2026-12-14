/** Verified release cache. Earlier caches, journals and patient archives are never deleted. */
const STATIC_CACHE_NAME = 'zscore-release-' + RELEASE.id + '-' + self.registration.scope;
const STATIC_ASSETS = Object.keys(RELEASE.assets);
const assetURLs = STATIC_ASSETS.map(asset => new URL(asset, self.registration.scope).href);
const hashes = new Map(STATIC_ASSETS.map((asset,i)=>[assetURLs[i],RELEASE.assets[asset]]));
// The corresponding source archives remain verified downloads. A slow download must not block the calculator's offline install.
const sourceArchives = ['data/zscore-sources.zip','data/who-data-sources.zip'];
const precacheURLs = assetURLs.filter((_,index)=>!sourceArchives.includes(STATIC_ASSETS[index]));
// Progress contains only counts of verified application assets, never user data.
let releaseProgress=null,lastProgressAt=0;
async function broadcastReleaseProgress(phase,done,force=false){
    releaseProgress={type:'RELEASE_INSTALL_PROGRESS',revision:RELEASE.revision,phase,done,total:precacheURLs.length};
    const now=Date.now();if(!force&&now-lastProgressAt<150)return;lastProgressAt=now;
    try{const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const client of clients){try{client.postMessage(releaseProgress);}catch(_){}}}catch(_){}
}
async function verifiedResponse(url) {
    const fetchURL=url===self.registration.scope&&hashes.get(url)===hashes.get(new URL('index.html',self.registration.scope).href)?new URL('index.html',self.registration.scope).href:url;
    const response = await fetch(new Request(fetchURL,{cache:'reload',credentials:'same-origin'}));
    return verifyResponse(url,response);
}
async function verifyResponse(url,response) {
    if (!response.ok) throw new Error('Release resource unavailable: '+url);
    const digest = await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer());
    const actual = Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
    if (actual !== hashes.get(url)) throw new Error('Release resource mismatch: '+url);
    return response;
}
self.addEventListener('install', event => {
    event.waitUntil((async()=>{
        // Validate the entire set before writing. A rejected install leaves the active release alone.
        const responses = new Array(precacheURLs.length);let cursor=0,completed=0;
        await broadcastReleaseProgress('downloading',0,true);
        async function download(){while(cursor<precacheURLs.length){const i=cursor++;responses[i]=await verifiedResponse(precacheURLs[i]);completed++;await broadcastReleaseProgress('downloading',completed,completed===precacheURLs.length);}}
        // Avoid dozens of concurrent transfers on weak mobile connections.
        try{await Promise.all(Array.from({length:Math.min(3,precacheURLs.length)},download));}
        catch(error){
            // Report only the failing application resource, never URLs with user data or contents.
            try{const clients=await self.clients?.matchAll({type:'window',includeUncontrolled:true})||[];
                const message=String(error?.message||'');const asset=assetURLs.find(url=>message.endsWith(url));
                const path=asset?new URL(asset).pathname.split('/').filter(Boolean).join('/'):'';
                for(const client of clients)client.postMessage({type:'RELEASE_INSTALL_FAILED',asset:path});
            }catch(_){}
            throw error;
        }
        await broadcastReleaseProgress('committing',completed,true);
        const cache = await caches.open(STATIC_CACHE_NAME);
        await Promise.all(precacheURLs.map((url,i)=>cache.put(url,responses[i])));
        // No automatic skipWaiting: open work stays on its current release.
    })());
});
self.addEventListener('activate', event => {
    // Do not claim uncontrolled documents or erase historical caches/data.
    event.waitUntil(Promise.resolve());
});
self.addEventListener('fetch', event => {
    const request=event.request,url=new URL(request.url);
    if(request.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
    event.respondWith((async()=>{
        const cache=await caches.open(STATIC_CACHE_NAME),canonical=url.origin+url.pathname;
        // A pinned document (legal pages, notices) keeps its own content, also offline.
        const target=request.mode==='navigate'&&!hashes.has(canonical)?new URL('index.html',self.registration.scope).href:canonical;
        if(hashes.has(target)){
            const cached=await cache.match(target);
            if(cached){try{return await verifyResponse(target,cached);}catch(_){/* Repair only this application resource online; never clear user storage. */}}
            try{const response=await verifiedResponse(target);await cache.put(target,response.clone());return response;}
            catch(_){return new Response('Ressource indisponible hors ligne',{status:503});}
        }
        try{return await fetch(request);}catch(_){return new Response('Ressource indisponible hors ligne',{status:503});}
    })());
});
self.addEventListener('message',event=>{
    if(event.data?.type==='RELEASE_PROGRESS_REQUEST'){
        if(releaseProgress&&event.source?.id&&event.source.url?.startsWith(self.registration.scope))try{event.source.postMessage(releaseProgress);}catch(_){}
        return;
    }
    if(event.data?.type!=='ACTIVATE_UPDATE'||!event.ports?.[0])return;
    event.waitUntil((async()=>{
        const port=event.ports[0],source=event.source;
        if(!source?.id||!source.url.startsWith(self.registration.scope)){port.postMessage({error:'updateFailed'});return;}
        const clients=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(c=>c.url.startsWith(self.registration.scope));
        // Never force a reload over another tab's uncommitted work.
        if(clients.some(c=>c.id!==source.id)){port.postMessage({error:'updateOtherTabs'});return;}
        await self.skipWaiting();port.postMessage({status:'activating'});
    })().catch(()=>event.ports[0].postMessage({error:'updateFailed'})));
});
