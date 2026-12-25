// Single reusable, lazy worker: HEIC decoding must not block other gallery work.
export const isHeicType=type=>/^image\/(?:heic|heif)(?:-sequence)?(?:;|$)/i.test(type||"");
let worker=null,running=null,queue=[],nextId=0;
function resetWorker(){worker?.terminate();worker=null}
function finish(job,error,value,reset=false){
  if(running!==job)return;
  clearTimeout(job.timer);job.signal?.removeEventListener("abort",job.abort);
  running=null;if(reset)resetWorker();
  if(error)job.reject(error);else job.resolve(value);
  pump();
}
function pump(){
  if(running)return;
  while(queue.length){
    const job=queue.shift();
    if(job.signal?.aborted){job.signal.removeEventListener("abort",job.abort);job.reject(new Error("Abgebrochen"));continue}
    running=job;
    try{
      if(!worker){
        worker=new Worker(new URL("./heic-preview-worker.js?v=1.5.0.7",import.meta.url),{type:"module"});
        worker.onmessage=({data})=>{
          const current=running;
          if(!current||data.id!==current.id)return;
          if(data.blob instanceof Blob&&data.blob.size&&/^image\/(webp|jpeg|png)$/.test(data.blob.type))finish(current,null,data.blob);
          else finish(current,new Error(data.error||"HEIC-Bild konnte nicht dekodiert werden"));
        };
        worker.onerror=()=>{if(running)finish(running,new Error("HEIC-Decoder nicht verfügbar"),null,true);else resetWorker()};
      }
      job.timer=setTimeout(()=>finish(job,new Error("HEIC-Konvertierung dauert zu lange"),null,true),45000);
      worker.postMessage({id:job.id,blob:job.blob,thumbnail:job.thumbnail});
    }catch(e){finish(job,e,null,true)}
    return;
  }
}
export function heicPreview(blob,signal,{thumbnail=false}={}){
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(new Error("Abgebrochen"));return}
    const job={id:++nextId,blob,signal,thumbnail,resolve,reject,abort:null,timer:null};
    job.abort=()=>{
      if(running===job)finish(job,new Error("Abgebrochen"),null,true);
      else{queue=queue.filter(x=>x!==job);signal?.removeEventListener("abort",job.abort);reject(new Error("Abgebrochen"))}
    };
    signal?.addEventListener("abort",job.abort,{once:true});
    // A fullscreen picture gets priority over queued thumbnail conversions.
    if(thumbnail)queue.push(job);else queue.unshift(job);
    pump();
  });
}
