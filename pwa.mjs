import {icons} from './icons.mjs';
export const manifest={id:'/',name:'LifeControl++',short_name:'LifeControl',start_url:'/',scope:'/',display:'standalone',background_color:'#f6f7f3',theme_color:'#173b31',lang:'pl',icons:[{src:'/icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},{src:'/icon-512.png',sizes:'512x512',type:'image/png',purpose:'any maskable'}]};
export const iconBytes=path=>Uint8Array.from(atob(icons[path]),c=>c.charCodeAt(0));
// Only cache the public, unauthenticated application shell.
export const serviceWorker=String.raw`
const CACHE='lifecontrol-shell-040',PUBLIC=['/','/app.js','/style.css','/manifest.json','/icon-192.png','/icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(PUBLIC)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('lifecontrol-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||!PUBLIC.includes(url.pathname)||url.search||event.request.headers.has('Authorization'))return;
 event.respondWith(fetch(event.request).then(async response=>{if(response.ok){const cache=await caches.open(CACHE);await cache.put(event.request,response.clone());}return response;}).catch(async()=>await caches.match(event.request)||new Response('Offline',{status:503})));});
`;
