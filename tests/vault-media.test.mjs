import fs from 'node:fs';
import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../vault.js',import.meta.url),'utf8');
const read=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const functions=read(' // Media previews use',' function folderIcon');
const kind=read(' function fileKind',' async function previewFile');
let fetches=[], aborted=[], objectURLs=new Set(), active=true, observer;
class Mock extends EventTarget {
 constructor(tag,parent=null){super();this.tagName=tag.toUpperCase();this.parentElement=parent;this.children=[];this.isConnected=true;this.attributes={};this.dataset={};this.hidden=false;this.paused=true;this.duration=20;this.currentTime=0;this.readyState=4;this.naturalWidth=800;this.naturalHeight=600;this.videoWidth=160;this.videoHeight=100;this.open=false;this.style={};}
 append(n){this.children.push(n);n.parentElement=this}
 replaceChildren(){this.children=[]}
 setAttribute(k,v){this.attributes[k]=v}
 removeAttribute(k){delete this.attributes[k];if(k==='src')this._src=''}
 getAttribute(k){return this.attributes[k]}
 set src(v){this.attributes.src=v;this._src=v;queueMicrotask(()=>{this.dispatchEvent(new Event('load'));this.dispatchEvent(new Event('loadeddata'));this.dispatchEvent(new Event('loadedmetadata'))})}
 get src(){return this._src}
 set currentTime(t){this._time=t;queueMicrotask(()=>this.dispatchEvent(new Event('seeked')))}
 get currentTime(){return this._time}
 pause(){this.paused=true;this.dispatchEvent(new Event('pause'))}
 async play(){this.paused=false;this.dispatchEvent(new Event('play'))}
 load(){this.dispatchEvent(new Event('emptied'))}
 remove(){this.isConnected=false;if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(x=>x!==this)}
 showModal(){this.open=true}
 close(){this.open=false;this.dispatchEvent(new Event('close'))}
 click(){return this.onclick?.()}
 getContext(){return {drawImage(){}}}
 toBlob(cb){cb(new Blob(['thumb'],{type:'image/webp'}))}
}
const root=new Mock('main'), state={requests:new Set()};
const mockDocument=Object.assign(new EventTarget(),{createElement:tag=>new Mock(tag),hidden:false});
const el=(tag,text,parent=root)=>{let n=new Mock(tag,parent);n.textContent=text;parent.append(n);return n};
const btn=(text,parent,fn)=>{const n=el('button',text,parent);n.onclick=fn;return n};
let enabled=false; const missing=new Set(), saved=new Set(); const currentProfile={role:"admin"};
const mockFetch=async (url,opts)=>{fetches.push([url,opts]);opts.signal.addEventListener('abort',()=>aborted.push(url),{once:true});
 if(url==='https://private.test/')return Response.json({features:{mediaThumbnails:enabled}});
 if(url.endsWith('/thumbnail')){if(opts.method==='PUT'){saved.add(url);return Response.json({success:true},{status:201})}if(missing.has(url)&&!saved.has(url))return new Response('',{status:404});return new Response(new Blob(['thumb'],{type:'image/webp'}));}
 return new Response(new Uint8Array([1,2,3]));
};
const mockURL={createObjectURL(blob){const url='blob:'+Math.random();objectURLs.add(url);return url},revokeObjectURL(url){objectURLs.delete(url)}};
class Observer{constructor(cb){this.cb=cb;this.targets=[];observer=this}observe(t){this.targets.push(t)}unobserve(t){this.targets=this.targets.filter(x=>x!==t)}disconnect(){this.targets=[]}intersect(t){this.cb([{isIntersecting:true,target:t}])}}
const heicCalls=[];
const {mediaGallery,mediaCard,mediaBlob,fileKind,thumbnailAfterUpload,cachedThumbnail}=new Function('root','state','alive','el','btn','vaultIcon','size','user','profile','API','fetch','URL','document','Image','IntersectionObserver','isHeicType','heicPreview',kind+'\n'+functions+'\nreturn {mediaGallery,mediaCard,mediaBlob,fileKind,thumbnailAfterUpload,cachedThumbnail}')(
 root,state,()=>active,el,btn,(parent,k)=>el('span',k,parent),n=>String(n),{uid:'me',getIdToken:async()=>'token'},currentProfile,'https://private.test',mockFetch,mockURL,mockDocument,class extends Mock{constructor(){super('img')}},Observer,type=>/^image\/(heic|heif)/i.test(type||''),async(raw,signal,options)=>{heicCalls.push({type:raw.type,thumbnail:!!options?.thumbnail});return new Blob(['thumb'],{type:options?.thumbnail?'image/webp':'image/jpeg'})});
const f=(id,name,type,size=3)=>({id,filename:name,content_type:type,size_bytes:size});
const one=f('a / b','first.png','image/png'),two=f('two','second.jpg','image/jpeg'),video=f('v','clip.webm','video/webm'),audio=f('au','silent.wav','audio/wav'),big=f('big','big.mp4','video/mp4',300000000);
const gallery=mediaGallery([one,two]),container=el('div',''),c1=mediaCard(container,one,gallery),c2=mediaCard(container,two,gallery),cv=mediaCard(container,video,gallery),cb=mediaCard(container,big,gallery);
const settle=()=>new Promise(r=>setTimeout(r,15));
assert.equal(fetches.length,0); // lazy
observer.intersect(c1.row.children[0]);await settle();
assert.equal(fetches[0][0],'https://private.test/');assert.equal(fetches[1][0],'https://private.test/files/a%20%2F%20b');assert.equal(fetches[1][1].headers.Authorization,'Bearer token');
assert.equal(c1.row.children[0].children[1].hidden,false);assert.equal(c2.row.children[0].children[1].hidden,true);
observer.intersect(cv.row.children[0]);await settle();assert.equal(cv.row.children[0].children[1].hidden,false);
let count=fetches.length;observer.intersect(cb.row.children[0]);await settle();assert.equal(fetches.length,count);
gallery.show(one);await settle();
let d=root.children.find(x=>x.tagName==='DIALOG');assert.equal(d.open,true);assert.equal(d.children[0].children[0].children[0].textContent,'first.png');
d.children[2].children[1].click();await settle();assert.equal(d.children[0].children[0].children[0].textContent,'second.jpg');
function touch(type,x){const e=new Event(type);Object.defineProperty(e,type==='touchstart'?'touches':'changedTouches',{value:[{clientX:x,clientY:100}]});d.children[1].dispatchEvent(e)}
touch('touchstart',50);touch('touchend',150);await settle();assert.equal(d.children[0].children[0].children[0].textContent,'first.png');
d.close();assert.equal(d.isConnected,false);
gallery.show(video);await settle();d=root.children.find(x=>x.tagName==='DIALOG');assert.equal(d.children[1].children[1].controls,true);d.close();
gallery.show(big);await settle();d=root.children.find(x=>x.tagName==='DIALOG');assert.match(d.children[1].children[0].textContent,/zu groß/);d.close();
const ar=el('div','');gallery.addAudio(audio,ar);const bar=ar.children[0],controls=bar.children[0],node=bar.children[1];
await controls.children[1].click();assert.equal(node.paused,false);
controls.children[3].click();assert.equal(node.currentTime,5);controls.children[0].click();assert.equal(node.currentTime,0);controls.children[2].click();assert.equal(node.paused,true);assert.equal(node.getAttribute('src'),undefined);
await controls.children[1].click();state.galleryCleanup();assert.equal(node.paused,true);assert.equal(objectURLs.size,0);assert.equal(observer.targets.length,0);
assert.match(source,/category==="media"\?rows.filter\(f=>\["camera","video"\]/);
assert.match(source,/profile.role==="admin"\|\|f.uploaded_by===user.uid/);
assert.match(source,/if\(category==="media"&&kind.k==="audio"\)/);
// The old Worker remains usable. Reopen without re-downloading a previously seen picture.
let oldCount=fetches.length;
let g2=mediaGallery([one,two]), c3=mediaCard(container,one,g2);
assert.equal(c3.row.children[0].children[1].hidden,false);assert.equal(fetches.length,oldCount);
state.galleryCleanup();
// Stored-thumbnail path and upload-time generation with the new Worker.
enabled=true;state.thumbnailSupport=null;
const fresh=f('fresh','fresh.png','image/png'),later=f('later','later.png','image/png'),laterVideo=f('later-video','later.webm','video/webm');
let g3=mediaGallery([fresh,later]);let c4=mediaCard(container,fresh,g3),c5=mediaCard(container,later,g3),c6=mediaCard(container,laterVideo,g3);
observer.intersect(c4.row.children[0]);await settle();
assert(fetches.some(([u])=>u.endsWith('/fresh/thumbnail')));
assert(!fetches.some(([u])=>u.endsWith('/files/fresh')));
await new Promise(r=>setTimeout(r,370));
assert(fetches.some(([u])=>u.endsWith('/later/thumbnail')));
assert(!fetches.some(([u])=>u.endsWith('/files/later-video')));
assert(cachedThumbnail('later'));assert.equal(c5.row.children[0].children[1].hidden,true);
oldCount=fetches.length;observer.intersect(c5.row.children[0]);await settle();assert.equal(fetches.length,oldCount);assert.equal(c5.row.children[0].children[1].hidden,false);
state.galleryCleanup();
await thumbnailAfterUpload('media','uploaded',new File(['test image data'],'photo.png',{type:'image/png'}));
assert(cachedThumbnail('uploaded'));const put=fetches.find(([u,o])=>u.endsWith('/uploaded/thumbnail')&&o.method==='PUT');assert(put);assert.equal(put[1].headers.Authorization,'Bearer token');assert(put[1].body.size<=256*1024);
oldCount=fetches.length;await thumbnailAfterUpload('studio','studio',new File(['test image data'],'photo.png',{type:'image/png'}));assert.equal(fetches.length,oldCount);
assert.equal(objectURLs.size,0);
console.log('PASS cache reuse, stored thumbnail, background image prefetch (no video), upload thumbnail, unchanged Studio.');
console.log('PASS lazy loading, authenticated encoded URL, thumbnails (mock media), fullscreen navigation/swipe, video controls, oversize guard, mini-player seek/stop, URL cleanup, scoping and ownership condition.');

// Legacy previews: one original download, write as the administrator, then load the stored preview after cache loss.
const old=f('old','old.jpg','image/jpeg',8000000);
const url='https://private.test/files/old/thumbnail';missing.add(url);
let g4=mediaGallery([old]);let card=mediaCard(container,old,g4);observer.intersect(card.row.children[0]);await settle();
assert(saved.has(url));assert.equal(card.row.children[0].children[1].hidden,false);assert(fetches.some(([u])=>u.endsWith('/files/old')));
state.galleryCleanup();state.thumbnailCache.clear();
let oldRequests=fetches.filter(([u])=>u.endsWith('/files/old')).length;
g4=mediaGallery([old]);card=mediaCard(container,old,g4);observer.intersect(card.row.children[0]);await settle();
assert.equal(fetches.filter(([u])=>u.endsWith('/files/old')).length,oldRequests);
state.galleryCleanup();
// A member must never write previews of another member's originals.
currentProfile.role='member';const other={...f('other','other.jpg','image/jpeg',8000000),uploaded_by:'someone-else'};
const otherURL='https://private.test/files/other/thumbnail';missing.add(otherURL);
g4=mediaGallery([other]);card=mediaCard(container,other,g4);observer.intersect(card.row.children[0]);await settle();
assert(!saved.has(otherURL));assert.equal(card.row.children[0].children[1].hidden,false);state.galleryCleanup();
// The uploader may upgrade their own pre-existing image.
const own={...f('own','own.jpg','image/jpeg',8000000),uploaded_by:'me'};
const ownURL='https://private.test/files/own/thumbnail';missing.add(ownURL);
g4=mediaGallery([own]);card=mediaCard(container,own,g4);observer.intersect(card.row.children[0]);await settle();
assert(saved.has(ownURL));state.galleryCleanup();
console.log('PASS legacy preview persisted, shared cache re-use, existing owner/admin authorization.');

// HEIC from a stored original (including generic binary content type) and on upload.
currentProfile.role='admin';
const oldHEIC=f('legacy-heic','IMG_0001.HEIC','application/octet-stream',8000000);
const heicURL='https://private.test/files/legacy-heic/thumbnail';missing.add(heicURL);
const heicGallery=mediaGallery([oldHEIC]),hc=mediaCard(container,oldHEIC,heicGallery);
observer.intersect(hc.row.children[0]);await settle();
assert(saved.has(heicURL));assert.equal(hc.row.children[0].children[1].hidden,false);
assert(heicCalls.some(x=>x.type==='image/heic'&&x.thumbnail));
heicGallery.show(oldHEIC);await settle();assert(heicCalls.some(x=>x.type==='image/heic'&&!x.thumbnail));
root.children.find(x=>x.tagName==='DIALOG').close();state.galleryCleanup();
await thumbnailAfterUpload('media','heic-upload',new File(['test image data'],'IMG_0002.HEIF',{type:'application/octet-stream'}));
assert(saved.has('https://private.test/files/heic-upload/thumbnail'));
assert(heicCalls.some(x=>x.type==='image/heif'&&x.thumbnail));
console.log('PASS HEIC legacy gallery, fullscreen and upload decoder routing.');
