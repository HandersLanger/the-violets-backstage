import {collection,doc,setDoc,serverTimestamp,onSnapshot,query,orderBy,limit,addDoc} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
let cleanup=()=>{};
export function closeTalk(){cleanup();cleanup=()=>{}}
export function showTalk(db,user,profile){
 closeTalk();const guest=profile.role==='guest',shell=document.querySelector('#shell');const host=document.createElement('aside');host.id='backstage-talk';shell.append(host);
 const el=(tag,t,p=host)=>{const n=document.createElement(tag);n.textContent=t;p.append(n);return n};
 const online=el('div','Who’s making noise? …');online.className='talk-online';document.querySelector('#account-bar').after(online);online.setAttribute('aria-live','polite');
 const toggle=el('button','💬 Backstage Talk');toggle.type='button';toggle.className='talk-toggle';toggle.setAttribute('aria-expanded','false');
 const panel=el('section','');panel.className='talk-panel';panel.hidden=true;
 const heading=el('h3','BACKSTAGE TALK',panel);const close=el('button','✕',heading);close.setAttribute('aria-label','Chat schließen');close.type='button';
 const messages=el('div','',panel);messages.className='talk-messages';messages.setAttribute('role','log');
 const status=el('p','',panel);status.setAttribute('role','status');
 let form,input,send;if(!guest){form=el('form','',panel);input=el('textarea','',form);input.placeholder='Lass hören …';input.maxLength=1000;input.required=true;input.setAttribute('aria-label','Nachricht');send=el('button','Senden 🤘',form);send.type='submit';form.onsubmit=async e=>{e.preventDefault();const body=input.value.trim();if(!body||send.disabled)return;send.disabled=true;try{await addDoc(collection(db,'chatMessages'),{uid:user.uid,body,createdAt:serverTimestamp()});input.value='';status.textContent=''}catch{status.textContent='Nachricht konnte nicht gesendet werden.'}finally{send.disabled=false}}}else el('p','Gastmodus: Mitlesen, nicht mitmischen.',panel);
 let rows=[],people=new Map(),presence=[],unread=0,seen=new Set(),initial=true,alive=true;
 const draw=()=>{messages.replaceChildren();for(const m of rows){const p=el('article','',messages);const person=people.get(m.uid);const h=el('strong',person?.alias||person?.name||'Bandmitglied',p);if(/^#[0-9a-f]{6}$/i.test(person?.boardColor||''))h.style.color=person.boardColor;const date=m.createdAt?.toDate?.();if(date)el('small',' · '+date.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}),p);el('p',m.body,p)}messages.scrollTop=messages.scrollHeight};
 const drawOnline=()=>{const now=Date.now();const active=presence.filter(p=>p.lastSeen?.toMillis?.()>now-120000&&people.get(p.id)?.active===true);online.textContent=active.length?'🟢 Who’s making noise? '+active.map(p=>people.get(p.id)?.alias||people.get(p.id)?.name||'Rockstar').join(' · '):'🤫 Gerade Ruhe im Backstage.'};
 const label=()=>{toggle.textContent='💬 Backstage Talk'+(unread?' ('+unread+')':'')};
 const open=v=>{panel.hidden=!v;toggle.setAttribute('aria-expanded',String(v));if(v){unread=0;label();draw()}};toggle.onclick=()=>open(panel.hidden);close.onclick=()=>open(false);
 const stops=[onSnapshot(collection(db,'users'),s=>{people=new Map(s.docs.map(d=>[d.id,d.data()]));drawOnline();draw()},()=>{online.textContent='Online-Anzeige nicht verfügbar.'}),onSnapshot(collection(db,'presence'),s=>{presence=s.docs.map(d=>({...d.data(),id:d.id}));drawOnline()},()=>{online.textContent='Online-Anzeige nicht verfügbar.'}),onSnapshot(query(collection(db,'chatMessages'),orderBy('createdAt','desc'),limit(100)),s=>{rows=s.docs.map(d=>({...d.data(),id:d.id})).reverse();if(!initial&&panel.hidden)unread+=rows.filter(m=>!seen.has(m.id)&&m.uid!==user.uid).length;seen=new Set(rows.map(m=>m.id));initial=false;label();draw()},()=>{status.textContent='Chat noch nicht verfügbar – Firebase-Regeln prüfen.'})];
 const beat=()=>{if(alive&&document.visibilityState==='visible')setDoc(doc(db,'presence',user.uid),{lastSeen:serverTimestamp()}).catch(()=>{})};beat();const timer=setInterval(()=>{beat();drawOnline()},45000);document.addEventListener('visibilitychange',beat);
 cleanup=()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',beat);stops.forEach(s=>s());online.remove();host.remove()};
}
