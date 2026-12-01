import {collection,doc,getDoc,getDocs,setDoc,updateDoc,writeBatch} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
const roles={admin:"Administrator",finance:"Money Talks",rent:"Rent Check",member:"Bandmitglied"};
const presets=[["Jessy","Gesang","finance"],["Stefan","Gitarre","rent"],["Morske","Schlagzeug","member"]];
export async function showAdmin(root,db,user,profile){
 const overview=()=>{root.replaceChildren();const h=document.createElement("h2");h.textContent="Profil";root.append(h);const p=document.createElement("p");p.textContent=(profile.name||user.email)+" · "+roles[profile.role];root.append(p);if(profile.role==="admin"){const b=document.createElement("button");b.textContent="Backstage Administration öffnen";b.onclick=()=>open();root.append(b)}};
 const open=async(section="menu")=>{
 root.replaceChildren();
 const el=(tag,txt,parent=root)=>{const n=document.createElement(tag);if(txt)n.textContent=txt;parent.append(n);return n};
 el("h2","Profil");el("p",(profile.name||user.email)+" · "+roles[profile.role]);
 if(profile.role!=="admin")return;
 el("h3","Backstage Administration");const back=el("button","← Zurück zum Profil");back.onclick=section==="menu"?overview:()=>open();back.textContent=section==="menu"?"← Zurück zum Profil":"← Zurück zur Administration";
 if(section==="menu"){for(const [id,title,desc,symbol] of [["members","Mitgliederverwaltung","Profile und Berechtigungen bearbeiten","♟"],["requests","Anmeldeanfragen","Neue Mitglieder per UID freischalten","✓"],["settings","Systemeinstellungen","Globale App-Einstellungen","⚙"]]){const b=el("button","");b.className="panel";b.style.cssText="display:block;width:100%;text-align:left;padding:20px;margin:12px 0;background:linear-gradient(120deg,#51204f,#351639)";const t=el("strong",symbol+"  "+title+"  ›",b);t.style.color="#d5b331";t.style.fontSize="1.15rem";el("p",desc,b).style.margin="8px 0 0";b.onclick=()=>open(id)}return}
 if(section==="settings"){el("h3","Systemeinstellungen");el("p","Globale Einstellungen folgen mit den nächsten Modulen.").className="notice";return}
 el("h3",section==="members"?"Mitgliederverwaltung":"Anmeldeanfragen");
 const status=el("p","",root);status.setAttribute("role","status");
 const list=el("div","");const form=el("form","");form.className="panel";list.hidden=section!=="members";form.hidden=section!=="requests";
 el("h3","Mitglied freischalten",form);el("p","Wähle eine Anmeldeanfrage oder gib die UID manuell ein.",form).className="notice";
 const field=(label,tag="input")=>{const l=el("label",label,form);const n=el(tag,"",l);n.style.cssText="display:block;width:100%;padding:10px;margin:6px 0 12px;background:#231322;color:#f4ead8;border:1px solid #99518e;border-radius:8px";return n};
 const preset=field("Vorlage","select");for(const [i,p] of [["","Bitte wählen"],...presets.map((p,i)=>[String(i),p[0]])]){const o=el("option",p,preset);o.value=i}
 const uid=field("Firebase-Nutzer-UID");uid.required=true;const name=field("Name");name.required=true;const instrument=field("Instrument");instrument.required=true;const role=field("Rolle","select");
 for(const k of ["member","finance","rent"]){const o=el("option",roles[k],role);o.value=k}
 preset.onchange=()=>{if(preset.value!==""){const p=presets[Number(preset.value)];name.value=p[0];instrument.value=p[1];role.value=p[2]}};
 const requests=el("div","");root.insertBefore(requests,form);requests.hidden=section!=="requests";async function loadRequests(){requests.replaceChildren();try{const snaps=await getDocs(collection(db,"accessRequests"));if(snaps.empty)el("p","Keine offenen Anmeldeanfragen.",requests);for(const q of snaps.docs){const p=q.data();const card=el("section","",requests);card.className="panel";el("strong",p.name||"Unbekannt",card);el("p",p.email||"",card);const b=el("button","Anfrage auswählen",card);b.onclick=()=>{uid.value=q.id;name.value=p.name||"";form.scrollIntoView({block:"start"});preset.focus()}}}catch(e){el("p","Anfragen nicht verfügbar. Bitte Firestore-Regeln prüfen.",requests)}}
 const submit=el("button","Freischalten",form);submit.type="submit";
 el("p","Die UID muss aus Firebase Authentication stammen. Das Mitglied muss sich zuerst anmelden.",form).className="notice";
 async function refresh(){list.replaceChildren();const snaps=await getDocs(collection(db,"users"));for(const s of snaps.docs){const p=s.data(),card=el("section","",list);card.className="panel";el("h3",p.name||s.id,card);el("p",(p.instrument||(s.id===user.uid?"Bass":""))+" · "+(roles[p.role]||"Unbekannt")+" · "+(p.active?"Aktiv":"Gesperrt"),card);if(s.id===user.uid||p.role==="admin"){el("p","Administratorprofil geschützt",card);continue}const n=el("input","",card);n.value=p.name||"";n.setAttribute("aria-label","Name");const inst=el("input","",card);inst.value=p.instrument||"";inst.setAttribute("aria-label","Instrument");const r=el("select","",card);r.setAttribute("aria-label","Rolle");for(const k of ["member","finance","rent"]){const o=el("option",roles[k],r);o.value=k}r.value=p.role;const save=el("button","Profil speichern",card);save.onclick=()=>act(save,async()=>{if(!n.value.trim()||!inst.value.trim()||!r.value)throw Error("Bitte alle Felder ausfüllen.");await updateDoc(s.ref,{name:n.value.trim(),instrument:inst.value.trim(),role:r.value});});const toggle=el("button",p.active?"Zugriff sperren":"Zugriff freigeben",card);toggle.onclick=()=>{if(confirm("Zugriff wirklich ändern?"))act(toggle,()=>updateDoc(s.ref,{active:!p.active}))};}}
 async function act(button,fn){button.disabled=true;try{await fn();status.textContent="Änderung gespeichert.";await refresh()}catch(e){status.textContent="Fehler: "+(e.code||e.message)}finally{button.disabled=false}}
 form.onsubmit=e=>{e.preventDefault();act(submit,async()=>{const id=uid.value.trim();if(!id||id.includes("/")||!name.value.trim()||!instrument.value.trim())throw Error("Ungültige Eingabe.");const ref=doc(db,"users",id);if((await getDoc(ref)).exists())throw Error("Profil existiert bereits.");const batch=writeBatch(db);batch.set(ref,{name:name.value.trim(),instrument:instrument.value.trim(),role:role.value,active:true});batch.delete(doc(db,"accessRequests",id));await batch.commit();form.reset();await loadRequests()})};
 if(section==="requests")await loadRequests();
 if(section==="members")try{await refresh()}catch(e){status.textContent="Mitglieder konnten nicht geladen werden: "+(e.code||e.message)}
};
 overview();
}
