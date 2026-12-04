import {collection,doc,onSnapshot,addDoc,updateDoc,deleteDoc,serverTimestamp,runTransaction} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
const el=(tag,t,p)=>{const n=document.createElement(tag);n.textContent=t;p.append(n);return n};
const button=(t,p,fn)=>{const b=el('button',t,p);b.type='button';b.onclick=fn;return b};
export function rehearsalActive(e,now=new Date()){
 const start=new Date(e.date+'T'+(e.allDay?'00:00':e.start||'00:00'));
 const end=new Date((e.endDate||e.date)+'T00:00');
 if(e.openEnd||e.allDay||!e.end||e.end==='24:00')end.setDate(end.getDate()+1);else{const [h,m]=e.end.split(':').map(Number);end.setHours(h,m)}
 return now>=start&&now<end;
}
export function agendaPanel(root,e,rows,db,user,members,open){
 if(!rows.length)return;
 const p=el('section','',root);p.className='panel';p.style.cssText='padding:18px;border:2px solid #e0bb32;margin:10px 0';
 const key='violets-agenda:'+user.uid+':'+e.id;let folded=false;try{folded=localStorage.getItem(key)==='1'}catch{}
 const draw=()=>{p.replaceChildren();el('small','● REHEARSAL IN PROGRESS',p).style.color='#e0bb32';el('h2',"LET’S TALK ABOUT …",p).style.color='#e0bb32';el('p',rows.filter(r=>r.done).length+' / '+rows.length+' erledigt',p);
 if(!folded)for(const r of rows){const l=el('label','',p);l.style.cssText='display:flex;align-items:center;gap:10px;padding:12px 0;border-bottom:1px solid #80517f';const c=el('input','',l);c.type='checkbox';c.checked=!!r.done;const t=el('span',r.body,l);t.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;'+(r.done?'text-decoration:line-through':'');c.onchange=async()=>{c.disabled=true;try{await updateDoc(doc(db,'rehearsalAgenda',r.id),{done:c.checked,updatedAt:serverTimestamp()})}catch(err){c.checked=!c.checked;alert('Speichern fehlgeschlagen: '+err.code)}finally{c.disabled=false}}}
 button(folded?'Agenda wieder öffnen':'🤘 Done!',p,()=>{folded=!folded;try{localStorage.setItem(key,folded?'1':'0')}catch{}draw()});if(!folded)button('Themen bearbeiten',p,open);
 };draw();
}
export function openAgenda(db,user,e){
 document.querySelector('#rehearsal-agenda-dialog')?.close();
 const d=document.createElement('dialog');d.id='rehearsal-agenda-dialog';d.style.cssText='width:min(90vw,620px);max-height:85vh;overflow:auto;background:#351639;color:#fff;border:2px solid #e0bb32;border-radius:12px;padding:16px';
 document.body.append(d);el('h2',"Let’s talk about …",d);el('p',e.date.split('-').reverse().join('.')+' · '+(e.start||'Ganztägig'),d);button('Schließen ✕',d,()=>d.close());
 const list=el('div','',d),status=el('p','',d),f=el('form','',d),input=el('textarea','',f);input.placeholder='Was steht bei der Probe an?';input.required=true;input.maxLength=1000;input.style.width='100%';const save=el('button','＋ Thema hinzufügen',f);save.type='submit';let editing=null;
 const cancel=button('Bearbeitung abbrechen',f,()=>{editing=null;input.value='';save.textContent='＋ Thema hinzufügen';cancel.hidden=true});cancel.hidden=true;
 const act=async fn=>{try{status.textContent='';await fn()}catch(err){status.textContent='Aktion fehlgeschlagen: '+(err.code||err.message)}};
 f.onsubmit=ev=>{ev.preventDefault();const body=input.value.trim();if(!body||save.disabled)return;save.disabled=true;act(async()=>{if(editing)await updateDoc(doc(db,'rehearsalAgenda',editing),{body,updatedAt:serverTimestamp()});else await addDoc(collection(db,'rehearsalAgenda'),{eventId:e.id,body,done:false,createdBy:user.uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});editing=null;input.value='';save.textContent='＋ Thema hinzufügen';cancel.hidden=true}).finally(()=>save.disabled=false)};
 const stop=onSnapshot(collection(db,'rehearsalAgenda'),s=>{list.replaceChildren();const rows=s.docs.map(x=>({...x.data(),id:x.id})).filter(x=>x.eventId===e.id).sort((a,b)=>(a.createdAt?.seconds||0)-(b.createdAt?.seconds||0));if(!rows.length)el('p','Noch keine Themen. Leg los!',list);for(const r of rows){const p=el('section','',list);p.className='panel';const l=el('label','',p),c=el('input','',l);c.type='checkbox';c.checked=!!r.done;el('span',r.body,l).style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;'+(r.done?'text-decoration:line-through':'');c.onchange=()=>act(()=>updateDoc(doc(db,'rehearsalAgenda',r.id),{done:c.checked,updatedAt:serverTimestamp()}));button('✎ Bearbeiten',p,()=>{editing=r.id;input.value=r.body;save.textContent='Änderungen speichern';cancel.hidden=false;input.focus()});button('🗑 Löschen',p,()=>{if(confirm('Thema löschen?'))act(()=>deleteDoc(doc(db,'rehearsalAgenda',r.id)))});if(!r.done)button('→ Mission Control',p,()=>{if(confirm('Aus diesem Thema ein Band-To-do erstellen?'))act(async()=>{await addDoc(collection(db,'tasks'),{title:r.body.slice(0,120),description:r.body,assignee:'band',due:'',priority:'medium',project:'',event:'',done:false,createdBy:user.uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});status.textContent='To-do erstellt.'})})}},err=>status.textContent='Agenda nicht verfügbar: '+err.code);
 d.addEventListener('close',()=>{stop();d.remove()},{once:true});d.showModal();
}

export async function carryAgenda(db,rows,events,target,now=new Date()){if(!target)return;for(const r of rows.filter(r=>!r.done&&!r.carriedTo&&r.eventId!==target.id&&events.some(e=>e.id===r.eventId&&e.type==='rehearsal'&&new Date((e.endDate||e.date)+'T00:00')<=now&&!rehearsalActive(e,now)&&new Date(e.date+'T'+(e.start||'00:00'))<now&&e.date<=target.date))){await runTransaction(db,async tx=>{const ref=doc(db,'rehearsalAgenda',r.id),snap=await tx.get(ref),dest=doc(collection(db,'rehearsalAgenda'));if(!snap.exists()||snap.data().done||snap.data().carriedTo)return;const x=snap.data();tx.set(dest,{eventId:target.id,body:x.body,done:false,createdBy:x.createdBy,carriedFrom:r.id,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});tx.update(ref,{carriedTo:target.id,updatedAt:serverTimestamp()})})}}
