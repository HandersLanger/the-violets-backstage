import {collection,onSnapshot} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
let stops=[];
export function closeGuest(){stops.forEach(s=>s());stops=[]}
export function showGuest(root,db,screen,profile){
 closeGuest();root.replaceChildren();const el=(tag,t,p=root)=>{const n=document.createElement(tag);n.textContent=t;p.append(n);return n};
 const names={home:'Dashboard',calendar:'Kalender',rehearsal:'Proberaum',mission:'Mission Control',board:'Blackboard',wiki:'Violetpedia',songbook:'Songbook',vault:'The Vault',money:'Finanzen',rent:'Rent Check',profile:'Profil'};
 el('h2',names[screen]||'Backstage');el('p','👀 GAST · Nur anschauen, nicht mitmischen.');
 const body=el('div','');const panel=(title,lines)=>{const p=el('section','',body);p.className='panel';el('h3',title,p);for(const line of lines.filter(Boolean))el('p',String(line),p);return p};
 const listen=(name,draw)=>{stops.push(onSnapshot(collection(db,name),snap=>{body.replaceChildren();const rows=snap.docs.map(d=>({...d.data(),id:d.id}));draw(rows);if(!body.children.length)el('p','Hier ist noch nichts los.',body)},()=>{body.replaceChildren();el('p','Ansicht derzeit nicht verfügbar.',body)}))};
 const sortDate=(a,b)=>String(a.date||'').localeCompare(String(b.date||''));
 if(screen==='home'||screen==='calendar'){listen('calendar',rows=>{const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});const list=rows.sort(sortDate);for(const e of (screen==='home'?list.filter(e=>e.date>=today).slice(0,5):list))panel(e.extra||e.title||e.type||'Termin',[e.date,e.start,e.location,e.notes])});return}
 if(screen==='rehearsal'){listen('availability',rows=>{for(const r of rows.sort(sortDate))panel(r.date||'Termin',[r.status==='yes'?'Zeit':r.status==='maybe'?'Vielleicht':'Keine Zeit',(r.slots||[]).map(s=>({morning:'Vormittag',afternoon:'Nachmittag',evening:'Abend',all:'Ganzer Tag'}[s]||s)).join(', ')])});return}
 if(screen==='mission'){listen('tasks',rows=>{for(const t of rows)panel((t.done?'✓ ':'')+(t.title||'Aufgabe'),[t.description,t.due?'Frist: '+t.due:''])});return}
 if(screen==='board'){listen('blackboard',rows=>{for(const n of rows)panel(n.title||'Blackboard',[n.body||n.text||n.content,(n.options||[]).filter(x=>typeof x==='string').join(' · ')])});return}
 if(screen==='wiki'||screen==='songbook'){listen('wikiArticles',rows=>{for(const a of rows.filter(a=>screen==='songbook'?a.kind==='song'&&!a.songbookHidden:a.kind!=='song')){const p=panel(a.title||'Artikel',[]);const d=el('details','',p);el('summary','Ansehen',d);for(const k of (screen==='songbook'?['version','status','bpm','key','duration','structure','lyrics']:['body','date','location','memories']))if(typeof a[k]==='string'||typeof a[k]==='number')el('p',String(a[k]),d)}});return}
 if(screen==='vault'){panel('Studio · Media · Dokumente',['Dateizugriff ist für Gäste gesperrt.']);return}
 if(screen==='money'||screen==='rent'){panel('Rent Check · Money Talks',['Finanzdaten sind nur für berechtigte Bandmitglieder sichtbar.']);return}
 panel(profile.name||'Gast',['Gastzugang · Keine Bearbeitungsrechte']);
}
