// Local-only HEIC decoding. No original file is sent to any external service.
const VERSION = "1.6.7";
const SHA256 = "923713573d972152d741cb9a4e6a37ad8c8fb813c86e0c8f9bc5d68a0a57a849";
let library;
async function getDecoder(){
  if(!library){
    library=(async()=>{
      const parts=await Promise.all([1,2,3].map(async n=>{
        const url=new URL("./vendor/heic-to/decoder-"+n+".txt?v="+VERSION,import.meta.url);
        const r=await fetch(url);if(!r.ok)throw Error("HEIC-Decoder konnte nicht geladen werden");
        return r.text();
      }));
      const bytes=Uint8Array.from(atob(parts.join("")),c=>c.charCodeAt(0));
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      const js=await new Response(stream).arrayBuffer();
      const sum=[...new Uint8Array(await crypto.subtle.digest("SHA-256",js))].map(x=>x.toString(16).padStart(2,"0")).join("");
      if(sum!==SHA256)throw Error("HEIC-Decoder Integritätsprüfung fehlgeschlagen");
      const url=URL.createObjectURL(new Blob([js],{type:"text/javascript"}));
      try{return await import(url)}finally{URL.revokeObjectURL(url)}
    })().catch(e=>{library=null;throw e});
  }
  return library;
}
self.onmessage=async({data:{id,blob,thumbnail}})=>{
  let bitmap;
  try{
    if(!(blob instanceof Blob)||blob.size>200000000)throw Error("HEIC-Datei zu groß");
    const {heicTo}=await getDecoder();
    bitmap=await heicTo({blob,type:"bitmap"});
    if(!bitmap.width||!bitmap.height)throw Error("HEIC-Bild ist leer");
    const dimensions=thumbnail?[480,360,256,180]:[3200];
    for(const max of dimensions){
      const ratio=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
      const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*ratio)),Math.max(1,Math.round(bitmap.height*ratio)));
      try{
        const ctx=canvas.getContext("2d");if(!ctx)throw Error("Keine Bildkonvertierung");
        ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
        const converted=await canvas.convertToBlob({type:thumbnail?"image/webp":"image/jpeg",quality:thumbnail?.72:.90});
        if(converted.size>0&&(!thumbnail||converted.size<=64*1024)){
          self.postMessage({id,blob:converted});return;
        }
      }finally{canvas.width=1;canvas.height=1}
    }
    throw Error("Keine kompakte HEIC-Vorschau möglich");
  }catch(e){self.postMessage({id,error:"HEIC-Bild konnte nicht dekodiert werden"})}
  finally{bitmap?.close()}
};
