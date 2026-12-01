import {collection,onSnapshot,addDoc,updateDoc,deleteDoc,doc,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
let stop=()=>{}, month=new Date(), selected='', events=[];
const types={rehearsal:'Probe',gig:'Konzert',studio:'Studio',other:'Sonstiges'};
const dateKey=(y,m,d)=>[y,String(m+1).padStart(2,'0'),String(d).padStart(2,'0')].join('-');
export function closeCalendar(){stop();stop=()=>{}}
export function showCalendar(root,db,user){
 closeCalendar();events=[];
 const el=(tag,txt,parent=root)=>{const n=document.createElement(tag);n.textContent=txt;parent.append(n);return n};
 function render(){window.backWithin=null;
 root.replaceChildren();el('h2','Bandkalender');
 const bar=el('div','');bar.className='month';
 const prev=el('button','‹',bar);prev.onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);render()};
 el('h3',month.toLocaleDateString('de-DE',{month:'long',year:'numeric'}),bar);
 const next=el('button','›',bar);next.onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);render()};
 const grid=el('div','');grid.className='days';for(const d of ['Mo','Di','Mi','Do','Fr','Sa','So'])el('span',d,grid);
 const y=month.getFullYear(),m=month.getMonth();for(let i=0;i<(new Date(y,m,1).getDay()+6)%7;i++)el('span','',grid);
 for(let d=1;d<=new Date(y,m+1,0).getDate();d++){const k=dateKey(y,m,d),count=events.filter(e=>e.date===k).length;const b=el('button',String(d)+(count?' •'+count:''),grid);if(k===selected)b.className='selected';b.onclick=()=>{selected=k;render()}}
 const add=el('button','+ Termin erstellen');add.onclick=()=>editor();
 el('h3',selected?'Termine am '+selected.split('-').reverse().join('.'):'Termine im Monat');
 const visible=events.filter(e=>selected?e.date===selected:e.date?.startsWith(dateKey(y,m,1).slice(0,7))).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
 if(!visible.length)el('p','Keine Termine vorhanden.');
 for(const e of visible){const card=el('section','');card.className='panel';el('h3',e.title,card);el('p',(types[e.type]||'Termin')+' · '+e.date.split('-').reverse().join('.')+' · '+e.start+(e.end?' – '+e.end:''),card);if(e.location)el('p',e.location,card);if(e.notes)el('p',e.notes,card);const edit=el('button','Bearbeiten',card);edit.onclick=()=>editor(e);const del=el('button','Löschen',card);del.onclick=async()=>{if(confirm('Termin wirklich löschen?'))try{await deleteDoc(doc(db,'calendar',e.id))}catch(err){alert('Löschen fehlgeschlagen: '+err.code)}}}
 }
 function editor(e={}){window.backWithin=()=>{if(confirm('Terminbearbeitung verlassen? Nicht gespeicherte Änderungen gehen verloren.'))render()};
 root.replaceChildren();el('h2',e.id?'Termin bearbeiten':'Neuer Termin');const f=el('form','');f.className='panel';
 const field=(label,key,type='text',required=false)=>{const l=el('label',label,f);const n=el('input','',l);n.style.cssText='display:block;width:95%;margin:6px 0 14px';n.type=type;n.required=required;n.value=e[key]||'';return n};
 const title=field('Titel','title','text',true);title.maxLength=120;
 const label=el('label','Kategorie',f),type=el('select','',label);for(const [k,v] of Object.entries(types)){const o=el('option',v,type);o.value=k}type.value=e.type||'rehearsal';
 const date=field('Datum','date','date',true);date.value=e.date||selected||dateKey(month.getFullYear(),month.getMonth(),1);
 const start=field('Beginn','start','time',true),end=field('Ende (optional)','end','time'),location=field('Ort','location'),notes=field('Notizen','notes');location.maxLength=250;notes.maxLength=1000;
 const save=el('button','Speichern',f);save.type='submit';const cancel=el('button','Abbrechen',f);cancel.type='button';cancel.onclick=render;const status=el('p','',f);
 f.onsubmit=async ev=>{ev.preventDefault();if(!title.value.trim()){status.textContent='Bitte Titel eingeben.';return}save.disabled=true;try{const data={title:title.value.trim(),type:type.value,date:date.value,start:start.value,end:end.value,location:location.value,notes:notes.value,updatedAt:serverTimestamp()};if(e.id)await updateDoc(doc(db,'calendar',e.id),data);else await addDoc(collection(db,'calendar'),{...data,createdBy:user.uid,createdAt:serverTimestamp()});selected=date.value;month=new Date(Number(selected.slice(0,4)),Number(selected.slice(5,7))-1,1);render()}catch(err){status.textContent='Speichern fehlgeschlagen: '+err.code}finally{save.disabled=false}};
 }
 render();stop=onSnapshot(collection(db,'calendar'),snap=>{events=snap.docs.map(d=>({...d.data(),id:d.id}));if(!root.querySelector('form'))render()},err=>{el('p','Kalender nicht verfügbar: '+err.code)});
}
