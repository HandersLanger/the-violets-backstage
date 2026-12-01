import {showCalendar,closeCalendar} from "./calendar.js";
import {showAdmin} from "./admin.js";
import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,onAuthStateChanged,GoogleAuthProvider,signInWithPopup,signInWithEmailAndPassword,sendPasswordResetEmail,createUserWithEmailAndPassword,updateProfile,sendEmailVerification,reload,getIdToken,signOut,setPersistence,browserLocalPersistence} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getFirestore,collection,doc,onSnapshot,setDoc,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
const firebase=initializeApp({apiKey:"AIzaSyCyHqmIhZc6sGNsj1dxPxyCd-SCQ5Dlb_0",authDomain:"the-violets-backstage.firebaseapp.com",projectId:"the-violets-backstage",storageBucket:"the-violets-backstage.firebasestorage.app",messagingSenderId:"867011817372",appId:"1:867011817372:web:648731db6dccb9fc27e259"});
const auth=getAuth(firebase),db=getFirestore(firebase);
const gate=document.querySelector('#gate'), shell=document.querySelector('#shell'), status=document.querySelector('#auth-status'), form=document.querySelector('#login-form'), pending=document.querySelector('#pending'), account=document.querySelector('#account'), email=document.querySelector('#email');
const reg=document.querySelector('#register-form'),verify=document.querySelector('#verify-actions');let registering=false;
let unsubscribe=()=>{},generation=0,session=null;
async function requestAccess(user,current){if(!user.emailVerified)return;try{await setDoc(doc(db,'accessRequests',user.uid),{name:(user.displayName||'').slice(0,120),email:user.email||'',createdAt:serverTimestamp()});if(current===generation&&!session)message('Deine Anmeldeanfrage wurde gesendet. Bitte warte auf die Freigabe.');}catch(e){if(current===generation&&!session)message('Dein Konto ist noch nicht freigegeben. Bitte wende dich an den Administrator.');}}
let dashboardStop=()=>{},dashboardTimer=null;
window.closeDashboard=()=>{dashboardStop();dashboardStop=()=>{};clearInterval(dashboardTimer);dashboardTimer=null};
window.renderDashboard=()=>{
 window.closeDashboard();const root=document.querySelector('#dashboard');if(!session||!root)return;
 let events=[];const el=(tag,txt,parent=root)=>{const n=document.createElement(tag);n.textContent=txt;parent.append(n);return n};
 const key=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 const types={gig:'Konzert',rehearsal:'Probe',studio:'Studio',other:'Sonstiges'};
 const title=e=>{const t=types[e.type]||'Termin',x=String(e.extra??e.title??'').trim();return t+(x&&x.toLowerCase()!==t.toLowerCase()?' – '+x:'')};
 const details=e=>e.date.split('-').reverse().join('.')+(e.allDay?' · Ganztägig':e.start?' · '+e.start+' Uhr':'')+(e.location?' · '+e.location:'');
 const draw=()=>{if(!root.isConnected||!session)return;root.replaceChildren();const now=new Date(),today=key(now),clock=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');const upcoming=events.filter(e=>e.date&&((e.endDate||e.date)>today||((e.endDate||e.date)===today&&(e.allDay||!e.end||e.end>=clock)))).sort((a,b)=>(a.date+(a.start||'')).localeCompare(b.date+(b.start||'')));
 const panel=(label,e)=>{const p=el('section','');p.className='panel';el('h3',label,p);if(e){el('strong',title(e),p);el('p',details(e),p)}else el('p','Noch kein Termin geplant.',p);return p};
 const gig=upcoming.find(e=>e.type==='gig'),p=panel('Next Gig',gig);if(gig){const days=Math.max(0,Math.round((Date.parse(gig.date)-Date.parse(today))/86400000));const count=el('strong',days===0?'HEUTE':days+' '+(days===1?'Tag':'Tage')+' bis zum Konzert',p);count.style.cssText='display:block;color:#e0bb32;font-size:1.4rem'}
 panel('Next Rehearsal',upcoming.find(e=>e.type==='rehearsal'));const list=el('section','');list.className='panel';el('h3','Anstehende Termine',list);for(const e of upcoming.slice(0,3)){el('strong',title(e),list);el('p',details(e),list)}if(!upcoming.length)el('p','Keine anstehenden Termine.',list);const b=el('button','Zum Bandkalender →',list);b.onclick=()=>go('calendar');
 };
 root.textContent='Termine werden geladen …';dashboardStop=onSnapshot(collection(db,'calendar'),snap=>{events=snap.docs.map(d=>d.data());draw()},()=>{if(root.isConnected)root.textContent='Kalenderdaten konnten nicht geladen werden.'});dashboardTimer=setInterval(draw,60000);
};
window.closeBandCalendar=closeCalendar;
window.renderBandCalendar=()=>{if(session)showCalendar(document.querySelector('#app'),db,session.user)};
window.renderMemberProfile=()=>{if(session)showAdmin(document.querySelector('#app'),db,session.user,session.profile);};
function lock(){window.closeDashboard();closeCalendar();session=null; if(typeof go==='function')go('home');shell.hidden=true;gate.hidden=false;form.hidden=true;reg.hidden=true;verify.hidden=true;pending.hidden=true;account.textContent='';}
function message(s){status.textContent=s;}
function error(e){message(({ 'auth/invalid-credential':'E-Mail oder Passwort stimmt nicht.','auth/popup-closed-by-user':'Anmeldung abgebrochen.','auth/unauthorized-domain':'Diese Domain ist noch nicht autorisiert.','auth/account-exists-with-different-credential':'Bitte mit der bisherigen Anmeldemethode anmelden.','auth/too-many-requests':'Bitte später erneut versuchen.'})[e.code]||'Anmeldung oder Anfrage fehlgeschlagen. Bitte erneut versuchen.');}
async function run(fn){try{message('');await fn()}catch(e){error(e)}}
form.addEventListener('submit',e=>{e.preventDefault();run(()=>signInWithEmailAndPassword(auth,email.value.trim(),document.querySelector('#password').value));});
document.querySelector('#register-open').onclick=()=>{form.hidden=true;reg.hidden=false;message('')};
document.querySelector('#register-back').onclick=()=>{reg.hidden=true;form.hidden=false;message('')};
reg.onsubmit=e=>{e.preventDefault();const name=document.querySelector('#reg-name').value.trim(),address=document.querySelector('#reg-email').value.trim(),pass=document.querySelector('#reg-pass').value;if(!name||pass.length<8||pass!==document.querySelector('#reg-repeat').value){message('Bitte Name und übereinstimmende Passwörter mit mindestens 8 Zeichen eingeben.');return}if(registering)return;registering=true;run(async()=>{try{const result=await createUserWithEmailAndPassword(auth,address,pass);await updateProfile(result.user,{displayName:name});reg.reset();await sendEmailVerification(result.user);message('Bestätigungslink gesendet. Bitte prüfe dein Postfach.')}finally{registering=false;if(auth.currentUser)checkUser(auth.currentUser)}})};
document.querySelector('#verify-check').onclick=()=>run(async()=>{const u=auth.currentUser;if(!u)return;await reload(u);await getIdToken(u,true);checkUser(u)});
document.querySelector('#verify-resend').onclick=()=>run(async()=>{if(auth.currentUser){await sendEmailVerification(auth.currentUser);message('Bestätigungslink erneut gesendet.')}});
document.querySelector('#google').onclick=()=>run(()=>signInWithPopup(auth,new GoogleAuthProvider()));
document.querySelector('#reset').onclick=()=>run(async()=>{if(!email.value.trim()){message('Bitte zuerst deine E-Mail-Adresse eingeben.');return}await sendPasswordResetEmail(auth,email.value.trim());message('Falls ein passendes Konto existiert, wurde eine E-Mail angefordert.');});
for(const b of document.querySelectorAll('[data-logout]'))b.onclick=()=>run(()=>signOut(auth));
try{await setPersistence(auth,browserLocalPersistence)}catch(e){message('Dauerhafte Anmeldung nicht verfügbar.');}
function checkUser(user){const current=++generation;unsubscribe();lock();if(!user){form.hidden=false;message('');return}document.querySelector('#password').value='';pending.hidden=false;if(!user.emailVerified){verify.hidden=false;message('Bitte bestätige zuerst deine E-Mail-Adresse.');return}message('Mitgliederfreigabe wird geprüft …');unsubscribe=onSnapshot(doc(db,'users',user.uid),snap=>{if(current!==generation)return;const profile=snap.data();if(!snap.exists()||profile.active!==true||!['admin','finance','rent','member'].includes(profile.role)){lock();pending.hidden=false;message('Dein Konto ist noch nicht freigegeben. Bitte wende dich an den Administrator.');if(!snap.exists())requestAccess(user,current);return}session={user,profile};gate.hidden=true;shell.hidden=false;if(typeof screen!=='undefined'&&screen==='home')window.renderDashboard();if(typeof screen!=='undefined'&&screen==='profile')window.renderMemberProfile();account.textContent=(profile.name||user.displayName||user.email||'Mitglied')+' · '+({admin:'Administrator',finance:'Money Talks',rent:'Rent Check',member:'Bandmitglied'}[profile.role]);message('');},()=>{if(current!==generation)return;lock();pending.hidden=false;message('Mitgliederfreigabe konnte nicht geprüft werden.');});}
onAuthStateChanged(auth,user=>{if(!registering)checkUser(user)},()=>{lock();form.hidden=false;message('Firebase-Anmeldung nicht verfügbar.');});
