import {collection,onSnapshot,addDoc,updateDoc,deleteDoc,doc,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
let stop=()=>{}, month=new Date(), selected='', events=[], view='month', alive=0;
const types={rehearsal:'Probe',gig:'Konzert',studio:'Studio',other:'Sonstiges'};
const dateKey=(y,m,d)=>[y,String(m+1).padStart(2,'0'),String(d).padStart(2,'0')].join('-');
const eventTitle=e=>{const category=types[e.type]||'Termin';const extra=String(e.extra??e.title??'').trim();return category+(extra&&extra.toLowerCase()!==category.toLowerCase()?' – '+extra:'')};
const colors={rehearsal:'#e0bb32',gig:'#ef839e',studio:'#86c8f2',other:'#c5a5db'};
const key=d=>dateKey(d.getFullYear(),d.getMonth(),d.getDate());
const plus=(k,n)=>{const d=new Date(k+'T12:00:00');d.setDate(d.getDate()+n);return key(d)};
const covers=(e,k)=>e.date<=k&&(e.endDate||e.date)>=k;
export function closeCalendar(){alive++;stop();stop=()=>{}}
export function showCalendar(root,db,user){
 closeCalendar();const token=alive;events=[];
 const el=(tag,txt,parent=root)=>{const n=document.createElement(tag);n.textContent=txt;parent.append(n);return n};
 function render(){window.backWithin=null;
 if(token!==alive)return;root.replaceChildren();el('h2','Bandkalender');const tabs=el('div','');tabs.className='actions';for(const [v,label] of [['month','Monat'],['week','Woche'],['list','Liste']]){const b=el('button',label,tabs);b.setAttribute('aria-pressed',String(view===v));if(view===v)b.style.borderColor='#e0bb32';b.onclick=()=>{view=v;selected='';render()}}const today=el('button','Heute',tabs);today.onclick=()=>{month=new Date();selected=key(month);render()};
 const bar=el('div','');bar.className='month';
 const prev=el('button','‹',bar);prev.onclick=()=>{month=view==='week'?new Date(plus(key(month),-7)+'T12:00:00'):new Date(month.getFullYear(),month.getMonth()-1,1);selected='';render()};
 const first= view==='week'?plus(key(month),-((month.getDay()+6)%7)):dateKey(month.getFullYear(),month.getMonth(),1),last=view==='week'?plus(first,6):dateKey(month.getFullYear(),month.getMonth(),new Date(month.getFullYear(),month.getMonth()+1,0).getDate());el('h3',view==='week'?first.split('-').reverse().join('.')+' – '+last.split('-').reverse().join('.'):month.toLocaleDateString('de-DE',{month:'long',year:'numeric'}),bar);
 const next=el('button','›',bar);next.onclick=()=>{month=view==='week'?new Date(plus(key(month),7)+'T12:00:00'):new Date(month.getFullYear(),month.getMonth()+1,1);selected='';render()};
 if(view!=='list'){const grid=el('div','');grid.className='days';for(const d of ['Mo','Di','Mi','Do','Fr','Sa','So'])el('span',d,grid);
 const y=month.getFullYear(),m=month.getMonth();for(let i=0;i<(view==='week'?0:(new Date(y,m,1).getDay()+6)%7);i++)el('span','',grid);
 for(let k=first;k<=last;k=plus(k,1)){const matches=events.filter(e=>covers(e,k));const b=el('button',String(Number(k.slice(-2))),grid);for(const t of new Set(matches.map(e=>e.type))){const dot=el('span',' •',b);dot.style.color=colors[t]||colors.other;}if(k===selected)b.className='selected';b.onclick=()=>{selected=selected===k?'':k;render()}}}
 const add=el('button','+ Termin erstellen');add.onclick=()=>editor();
 el('h3',selected?'Termine am '+selected.split('-').reverse().join('.'):view==='week'?'Termine der Woche':'Termine im Monat');
 const visible=events.filter(e=>selected?covers(e,selected):e.date<=last&&(e.endDate||e.date)>=first).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
 const exportButton=el('button','ICS exportieren');exportButton.onclick=()=>exportICS(visible);exportButton.disabled=!visible.length;
 if(!visible.length)el('p','Keine Termine vorhanden.');
 for(const e of visible){const card=el('section','');card.className='panel';el('h3',eventTitle(e),card).style.color=colors[e.type]||colors.other;el('p',(types[e.type]||'Termin')+' · '+e.date.split('-').reverse().join('.')+(e.endDate&&e.endDate!==e.date?' – '+e.endDate.split('-').reverse().join('.'):'')+' · '+(e.allDay?'Ganztägig':e.start+(e.end?' – '+e.end:'')),card);if(e.location)el('p',e.location,card);if(e.notes)el('p',e.notes,card);const edit=el('button','Bearbeiten',card);edit.onclick=()=>editor(e);const del=el('button','Löschen',card);del.onclick=async()=>{if(confirm('Termin wirklich löschen?'))try{await deleteDoc(doc(db,'calendar',e.id))}catch(err){alert('Löschen fehlgeschlagen: '+err.code)}}}
 }
 function editor(e={}){window.backWithin=()=>{if(confirm('Terminbearbeitung verlassen? Nicht gespeicherte Änderungen gehen verloren.'))render()};
 root.replaceChildren();el('h2',e.id?'Termin bearbeiten':'Neuer Termin');const f=el('form','');f.className='panel';
 const field=(label,key,type='text',required=false)=>{const l=el('label',label,f);const n=el('input','',l);n.style.cssText='display:block;width:95%;margin:6px 0 14px';n.type=type;n.required=required;n.value=e[key]||'';return n};
 
 const label=el('label','Kategorie',f),type=el('select','',label);for(const [k,v] of Object.entries(types)){const o=el('option',v,type);o.value=k}type.value=e.type||'rehearsal';
 const extra=field('Veranstaltung / Zusatz (optional)','extra');extra.maxLength=120;extra.value=e.extra??(e.title===types[e.type]?'':e.title||'');extra.placeholder='z. B. Festival, Club oder Aufnahmeprojekt';
 const datePicker=(label,value,optional=false)=>{
 const wrap=el('div','',f);el('p',label,wrap);const state={value};let cursor=new Date((value||key(new Date()))+'T12:00:00');const trigger=el('button','',wrap);trigger.type='button';const panel=el('div','',wrap);panel.hidden=true;
 const draw=()=>{trigger.textContent=state.value?state.value.split('-').reverse().join('.'):'Datum auswählen';panel.replaceChildren();const bar=el('div','',panel);bar.className='month';const move=n=>{cursor=new Date(cursor.getFullYear(),cursor.getMonth()+n,1);draw()};const prev=el('button','‹',bar);prev.type='button';prev.onclick=()=>move(-1);el('span',cursor.toLocaleDateString('de-DE',{month:'long',year:'numeric'}),bar);const next=el('button','›',bar);next.type='button';next.onclick=()=>move(1);const grid=el('div','',panel);grid.className='days';for(const d of ['Mo','Di','Mi','Do','Fr','Sa','So'])el('span',d,grid);const y=cursor.getFullYear(),m=cursor.getMonth();for(let i=0;i<(new Date(y,m,1).getDay()+6)%7;i++)el('span','',grid);for(let d=1;d<=new Date(y,m+1,0).getDate();d++){const k=dateKey(y,m,d),b=el('button',String(d),grid);b.type='button';if(k===state.value)b.className='selected';b.onclick=()=>{state.value=k;panel.hidden=true;draw()}}if(optional){const clear=el('button','Kein Enddatum',panel);clear.type='button';clear.onclick=()=>{state.value='';panel.hidden=true;draw()}}};trigger.onclick=()=>{panel.hidden=!panel.hidden};draw();return state;
 };
 const timePicker=(label,value,isEnd=false)=>{
 const wrap=el('fieldset','',f);el('legend',label,wrap);const state={value};const enabled=isEnd?el('input','',wrap):null;if(enabled){enabled.type='checkbox';enabled.checked=!!value;enabled.setAttribute('aria-label','Endzeit angeben');el('span',' Endzeit angeben',wrap)}
 const output=el('p','',wrap);output.style.cssText='font-size:1.6rem;font-weight:bold;color:#e0bb32';
 const range=(label,max,step,v)=>{const l=el('label',label,wrap),n=el('input','',l);n.type='range';n.min=0;n.max=max;n.step=step;n.value=v;n.style.cssText='display:block;width:95%;accent-color:#b6a62e';return n};
 const parts=(value|| (isEnd?'21:00':'18:00')).split(':').map(Number);const h=range('Stunden (0–'+(isEnd?24:23)+')',isEnd?24:23,1,parts[0]),m=range('Minuten (5-Minuten-Schritte)',55,5,Math.min(55,Math.round(parts[1]/5)*5));
 const sync=(changed=false)=>{const on=!enabled||enabled.checked;h.disabled=!on;m.disabled=!on||h.value==='24';if(h.value==='24')m.value=0;if(changed||!state.value)state.value=on?String(h.value).padStart(2,'0')+':'+String(m.value).padStart(2,'0'):'';output.textContent=state.value||'Keine Endzeit';};h.oninput=m.oninput=()=>sync(true);if(enabled)enabled.onchange=()=>sync(true);Object.defineProperty(state,'disabled',{set:v=>{wrap.disabled=v;wrap.hidden=v}});sync();return state;
 };
 const date=datePicker('Datum',e.date||selected||key(new Date()));
 const endDate=datePicker('Enddatum (optional)',e.endDate||'',true);const allDay=field('Ganztägig','allDay','checkbox');allDay.checked=!!e.allDay;const start=timePicker('Beginn',e.start||'18:00'),end=timePicker('Ende (optional)',e.end||'',true),location=field('Ort','location'),notes=field('Notizen','notes');location.maxLength=250;notes.maxLength=1000;const toggle=()=>{start.disabled=end.disabled=allDay.checked;start.required=!allDay.checked};allDay.onchange=toggle;toggle();
 const save=el('button','Speichern',f);save.type='submit';const cancel=el('button','Abbrechen',f);cancel.type='button';cancel.onclick=()=>window.backWithin();const status=el('p','',f);
 f.onsubmit=async ev=>{ev.preventDefault();if(endDate.value&&endDate.value<date.value||!allDay.checked&&end.value&&(!endDate.value||endDate.value===date.value)&&end.value<=start.value){status.textContent='Ende muss nach Beginn liegen.';return}save.disabled=true;try{const data={title:eventTitle({type:type.value,extra:extra.value}),extra:extra.value.trim(),type:type.value,date:date.value,endDate:endDate.value||date.value,allDay:allDay.checked,start:allDay.checked?'':start.value,end:allDay.checked?'':end.value,location:location.value,notes:notes.value,updatedAt:serverTimestamp()};if(e.id)await updateDoc(doc(db,'calendar',e.id),data);else await addDoc(collection(db,'calendar'),{...data,createdBy:user.uid,createdAt:serverTimestamp()});if(token!==alive)return;selected=date.value;month=new Date(Number(selected.slice(0,4)),Number(selected.slice(5,7))-1,1);render()}catch(err){status.textContent='Speichern fehlgeschlagen: '+err.code}finally{save.disabled=false}};
 }
 render();stop=onSnapshot(collection(db,'calendar'),snap=>{if(token!==alive)return;events=snap.docs.map(d=>({...d.data(),id:d.id}));if(!root.querySelector('form'))render()},err=>{if(token!==alive)return;el('p','Kalender nicht verfügbar: '+err.code)});
}

function exportICS(items){
 const esc=v=>String(v||'').replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
 const day=v=>v.replace(/-/g,'');
 const stamp=(d,t)=>{const parts=d.split('-').map(Number),time=t.split(':').map(Number);const x=new Date(Date.UTC(parts[0],parts[1]-1,parts[2],time[0],time[1]));return x.toISOString().replace(/[-:]/g,'').slice(0,15)};
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//The Violets//Backstage//DE','CALSCALE:GREGORIAN'];
 for(const e of items){lines.push('BEGIN:VEVENT','UID:'+e.id+'@violets-backstage','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,''),'SUMMARY:'+esc(eventTitle(e)),'LOCATION:'+esc(e.location),'DESCRIPTION:'+esc(e.notes),'CATEGORIES:'+esc(types[e.type]));if(e.allDay){lines.push('DTSTART;VALUE=DATE:'+day(e.date),'DTEND;VALUE=DATE:'+day(plus(e.endDate||e.date,1)))}else{lines.push('DTSTART:'+stamp(e.date,e.start));if(e.end)lines.push('DTEND:'+stamp(e.endDate||e.date,e.end))}lines.push('END:VEVENT')}
 lines.push('END:VCALENDAR');const fold=line=>{let out='',n=0;for(const c of line){const size=new TextEncoder().encode(c).length;if(n+size>75){out+='\r\n ';n=1}out+=c;n+=size}return out};const url=URL.createObjectURL(new Blob([lines.map(fold).join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='violets-backstage.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
