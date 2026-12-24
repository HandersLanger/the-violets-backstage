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
const root=new Mock('main'), state={};
const mockDocument={createElement:tag=>new Mock(tag)};
const el=(tag,text,parent=root)=>{let n=new Mock(tag,parent);n.textContent=text;parent.append(n);return n};
const btn=(text,parent,fn)=>{const n=el('button',text,parent);n.onclick=fn;return n};
const mockFetch=async (url,opts)=>{fetches.push([url,opts]);opts.signal.addEventListener('abort',()=>aborted.push(url),{once:true});return new Response(new Uint8Array([1,2,3]))};
const mockURL={createObjectURL(blob){const url='blob:'+Math.random();objectURLs.add(url);return url},revokeObjectURL(url){objectURLs.delete(url)}};
class Observer{constructor(cb){this.cb=cb;this.targets=[];observer=this}observe(t){this.targets.push(t)}unobserve(t){this.targets=this.targets.filter(x=>x!==t)}disconnect(){this.targets=[]}intersect(t){this.cb([{isIntersecting:true,target:t}])}}
const {mediaGallery,mediaCard,mediaBlob,fileKind}=new Function('root','state','alive','el','btn','vaultIcon','size','user','API','fetch','URL','document','Image','IntersectionObserver',kind+'\n'+functions+'\nreturn {mediaGallery,mediaCard,mediaBlob,fileKind}')(
 root,state,()=>active,el,btn,(parent,k)=>el('span',k,parent),n=>String(n),{getIdToken:async()=>'token'},'https://private.test',mockFetch,mockURL,mockDocument,class extends Mock{constructor(){super('img')}},Observer);
const f=(id,name,type,size=3)=>({id,filename:name,content_type:type,size_bytes:size});
const one=f('a / b','first.png','image/png'),two=f('two','second.jpg','image/jpeg'),video=f('v','clip.webm','video/webm'),audio=f('au','silent.wav','audio/wav'),big=f('big','big.mp4','video/mp4',300000000);
const gallery=mediaGallery([one,two]),container=el('div',''),c1=mediaCard(container,one,gallery),c2=mediaCard(container,two,gallery),cv=mediaCard(container,video,gallery),cb=mediaCard(container,big,gallery);
const settle=()=>new Promise(r=>setTimeout(r,15));
assert.equal(fetches.length,0); // lazy
observer.intersect(c1.row.children[0]);await settle();
assert.equal(fetches[0][0],'https://private.test/files/a%20%2F%20b');assert.equal(fetches[0][1].headers.Authorization,'Bearer token');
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
console.log('PASS lazy loading, authenticated encoded URL, thumbnails (mock media), fullscreen navigation/swipe, video controls, oversize guard, mini-player seek/stop, URL cleanup, scoping and ownership condition.');
