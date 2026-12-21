// Band-internal avatars; only small, app-encoded JPEG data URLs are accepted.
export const PHOTO_LIMIT=60000;
export function validProfilePhoto(value){return typeof value==='string'&&value.length<=PHOTO_LIMIT&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)}
export function avatar(person={},size=32){
 const p=person||{},wrap=document.createElement('span');
 wrap.className='violet-avatar';wrap.setAttribute('aria-hidden','true');
 wrap.style.cssText='display:inline-grid;place-items:center;position:relative;overflow:hidden;flex:0 0 auto;vertical-align:middle;border:1px solid #d5b331;border-radius:50%;background:#351639;color:#d5b331;font-weight:800;line-height:1;width:'+size+'px;height:'+size+'px;font-size:'+Math.round(size*.4)+'px';
 const initials=document.createElement('span');initials.textContent=String(p.alias||p.name||'V').trim().split(/\s+/).slice(0,2).map(x=>Array.from(x)[0]||'').join('').toUpperCase()||'V';wrap.append(initials);
 if(validProfilePhoto(p.profilePhoto)){const img=document.createElement('img');img.alt='';img.decoding='async';img.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block';img.onerror=()=>img.remove();img.src=p.profilePhoto;wrap.append(img)}return wrap;
}
export function avatarLine(parent,person,text,size=28,tag='span'){
 const line=document.createElement(tag);line.style.cssText='display:flex;align-items:center;gap:7px;min-width:0;overflow-wrap:anywhere';
 line.append(avatar(person,size));const label=document.createElement('span');label.textContent=text;label.style.cssText='min-width:0;overflow-wrap:anywhere';line.append(label);parent.append(line);return line;
}
export async function encodeProfilePhoto(file){
 if(!file||(!/^image\//i.test(file.type)&&!((!file.type||file.type==='application/octet-stream')&&/\.(jpe?g|jfif|png|webp|gif|bmp|heic|heif|avif|tiff?|svg|ico|dng|raw|jxl|psd|apng|j2k|jp2)$/i.test(file.name))))throw Error('Bitte eine Bilddatei auswählen.');
 if(file.size>15*1024*1024)throw Error('Das Bild darf höchstens 15 MB groß sein.');
 const url=URL.createObjectURL(file);let image;
 try{
  image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Das Bildformat kann auf diesem Gerät nicht gelesen werden. Bitte als JPG oder PNG exportieren.'));image.src=url});
  const w=image.naturalWidth,h=image.naturalHeight;if(!w||!h||w*h>40000000)throw Error('Das Bild ist zu groß. Bitte zuerst verkleinern.');
  const crop=Math.min(w,h),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error('Bildbearbeitung nicht verfügbar.');
  for(const size of [256,192,128]){canvas.width=canvas.height=size;ctx.fillStyle='#351639';ctx.fillRect(0,0,size,size);ctx.drawImage(image,(w-crop)/2,(h-crop)/2,crop,crop,0,0,size,size);
   for(const quality of [.86,.74,.62,.48,.35]){const data=canvas.toDataURL('image/jpeg',quality);if(validProfilePhoto(data))return data}}
  throw Error('Das Foto konnte nicht ausreichend komprimiert werden.');
 }finally{URL.revokeObjectURL(url)}
}
