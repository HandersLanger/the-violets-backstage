export const proposalKey=(q,members)=>q.date+'_'+q.start.replace(':','')+'_'+q.end.replace(':','')+'_'+members.map(m=>m.id).sort().join('_');
export function nextRehearsal({upcoming,proposals,members,responses,proposalVotes,attendanceReady,proposalReady,eligible=()=>true}){
 const calendar=attendanceReady&&members.length?upcoming.filter(e=>e.type==='rehearsal').map(event=>{
   const votes=Object.fromEntries(members.map(m=>[m.id,responses.find(r=>r.eventId===event.id&&r.uid===m.id)?.status||'']));
   return {event,votes,source:'calendar',confirmed:members.every(m=>votes[m.id]==='yes')};
 }):[];
 const possible=proposalReady&&members.length===4?proposals.map(event=>{const key=proposalKey(event,members),votes=proposalVotes.find(v=>v.id===key)?.votes||{};return {event,votes,key,source:'proposal',confirmed:false}}):[];
 const viable=[...calendar.filter(c=>c.confirmed||eligible(c.event)),...possible].filter(c=>c.confirmed||members.every(m=>c.votes[m.id]!=='no'));
 viable.sort((a,b)=>(a.event.date+(a.event.start||'')).localeCompare(b.event.date+(b.event.start||''))||Number(b.confirmed)-Number(a.confirmed));
 return {next:viable[0]||null,confirmed:calendar.find(c=>c.confirmed)?.event||null};
}
