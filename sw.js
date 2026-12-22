// Network-first app shell; never intercept Firebase or external APIs.
const PREFIX='violets-shell-',CACHE=PREFIX+'20';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith(PREFIX)&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url),scope=new URL(self.registration.scope);if(r.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;if(r.mode!=='navigate'&&!/\.(js|css|svg|webmanifest|json)$/.test(u.pathname)&&!u.pathname.endsWith('/violets-header.webp'))return;if(u.pathname.endsWith('/release.json')){e.respondWith(fetch(r,{cache:'no-store'}));return}e.respondWith((async()=>{try{const res=await fetch(r,{cache:'no-store'});if(res.ok&&res.type==='basic'){const c=await caches.open(CACHE);await c.put(r,res.clone()).catch(()=>{})}return res}catch(err){const cached=await caches.match(r);if(cached)return cached;throw err}})())});


// Firebase Messaging uses the existing registration; the app shell remains unchanged.
try {
 importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js','https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js');
 firebase.initializeApp({apiKey:'AIzaSyCyHqmIhZc6sGNsj1dxPxyCd-SCQ5Dlb_0',authDomain:'the-violets-backstage.firebaseapp.com',projectId:'the-violets-backstage',messagingSenderId:'867011817372',appId:'1:867011817372:web:648731db6dccb9fc27e259'});
 firebase.messaging();
} catch(e) { console.warn('Push initialization unavailable',e); }
