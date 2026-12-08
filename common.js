'use strict';
const $ = id => document.getElementById(id);
const make = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
};
const hostedAPI="https://venue-caption-picker-9a3c.raspy-waterfall-454f.workers.dev";
const accessStorage='venue-caption-picker-v1:access';
const accessFragment=new URLSearchParams(location.hash.slice(1)).get('access');
if(accessFragment){
  sessionStorage.setItem(accessStorage,accessFragment);
  history.replaceState(null,'',location.pathname+location.search);
}
async function api(path,value){
  const access=sessionStorage.getItem(accessStorage);
  if(!access)throw Error('Open your personal voting link from the “Venue caption picker” note in Apple Notes.');
  const headers={Authorization:'Bearer '+access};
  if(value!==undefined)headers['Content-Type']='application/json';
  const res=await fetch(hostedAPI+path,{method:value===undefined?'GET':'POST',headers,body:value===undefined?undefined:JSON.stringify(value),cache:'no-store'});
  const data=await res.json();
  if(!res.ok)throw Error(data.error || 'Could not save. Try again.');
  return data;
}
function warn(msg) {
  $('feedback').textContent = msg;
  $('feedback').hidden = !msg;
}
let slide = 0;
function showMedia(row) {
  const items = row.post?.media || [{kind:'image',path:row.preview,poster:row.preview}];
  const item = items[slide];
  const mat = $('mat');
  if(item.kind==='video'){
    const video=make('video');
    video.controls=true; video.playsInline=true; video.preload='metadata';
    video.poster='/venue-caption-picker/'+item.poster; video.src='/venue-caption-picker/'+item.path;
    video.setAttribute('aria-label',row.title+' · video '+(slide+1));
    mat.replaceChildren(video);
  }else{
    const a=make('a');a.href='/venue-caption-picker/'+item.path;a.target='_blank';a.rel='noopener';
    const img=make('img');img.id='photo';img.alt=row.title+' · image '+(slide+1);img.src=a.href;
    a.append(img);mat.replaceChildren(a);
  }
  const slides=$('slides'); slides.hidden=items.length<2;
  if(items.length>1){
    slides.replaceChildren(...items.map((m,i)=>{
      const b=make('button');b.setAttribute('aria-label','Show '+m.kind+' '+(i+1)+' of '+items.length);
      b.setAttribute('aria-pressed',String(i===slide));
      const pic=make('img');pic.src='/venue-caption-picker/'+m.poster;pic.alt='';
      b.append(pic,make('span',(m.kind==='video'?'▶ ':'')+(i+1)));b.onclick=()=>{slide=i;showMedia(row);};return b;
    }));
  }
}
