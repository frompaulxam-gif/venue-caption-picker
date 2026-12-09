'use strict';
let posts=[],index=0,busy=false;
const current=()=>posts[index];
const draftKey=r=>'venue-full-caption:'+r.id+':'+r.full_caption.revision;
function savedDraft(r){try{return localStorage.getItem(draftKey(r));}catch{return null;}}
function clearDraft(r){try{localStorage.removeItem(draftKey(r));}catch{}}
function content(r){return r.full_caption.approved_text ?? r.full_caption.proposal;}
function render(){
  const r=current(), f=r.full_caption;
  const draft=savedDraft(r);
  slide=0;showMedia(r);$('identity').textContent=r.brand+' · '+r.post.format;$('title').textContent=r.title;
  $('jump').value=r.id;$('mediaType').textContent=r.post.context;$('ref').href=r.post.reference;
  $('label').textContent=f.approved_text===null?'Proposed caption':'Your approved caption';
  $('text').replaceChildren(...content(r).split(/\n\s*\n/).map(t=>make('p',t)));
  $('edit').value=draft ?? content(r);$('edit').hidden=draft===null;$('text').hidden=draft!==null;
  $('toggle').textContent=draft===null?'Edit wording':'Discard edit';
  $('clear').hidden=f.approved_text===null;$('approve').hidden=f.approved_text!==null && draft===null;
  $('status').textContent=draft===null?'':'Unapproved edit saved on this device';
  const picks=[['Opener',r.approved_caption,r.choice,r.notes],...r.lines.map(l=>['Section '+l.line_no,l.picked_text,l.choice,l.notes])];
  $('picks').replaceChildren(...picks.map(([label,wording,choice,note])=>make('p',label+' · '+(wording || (choice===0?'None of these':'Unanswered'))+(note?' — Your note: '+note:''))));
  $('back').disabled=index===0;$('next').disabled=index===posts.length-1;
}
function move(i){if(busy||!posts[i])return;index=i;history.replaceState(null,'','?post='+current().id);render();window.scrollTo(0,0);}
async function save(clear){
  if(busy)return;
  const r=current(), f=r.full_caption;
  const text=clear?null:($('edit').hidden?content(r):$('edit').value.trim());
  if(text!==null && !text){warn('Enter the wording to approve.');return;}
  busy=true;for(const el of document.querySelectorAll('button,textarea,select'))el.disabled=true;
  try{
    const result=await api('/api/full-caption',{id:r.id,revision:f.revision,text});
    clearDraft(r);f.revision=result.revision;f.approved_text=text;warn('');
    render();$('status').textContent=clear?'Approval cleared':'Approved wording saved';
  }catch(err){warn(err.message);}
  finally{busy=false;for(const el of document.querySelectorAll('button,textarea,select'))el.disabled=false;$('back').disabled=index===0;$('next').disabled=index===posts.length-1;}
}
async function start(){
  const data=await api('/api/batch?batch=venue-plain');
  posts=data.rounds.filter(r=>r.full_caption);
  if(!posts.length)throw Error('Full captions are unavailable.');
  for(const r of posts)$('jump').append(new Option(r.brand+' · '+r.title,r.id));
  const requested=Number(new URLSearchParams(location.search).get('post'));
  index=Math.max(0,posts.findIndex(r=>r.id===requested));
  $('jump').onchange=()=>move(posts.findIndex(r=>r.id===Number($('jump').value)));
  $('back').onclick=()=>move(index-1);$('next').onclick=()=>move(index+1);
  $('toggle').onclick=()=>{const r=current();if(!$('edit').hidden){clearDraft(r);render();return;}
    $('text').hidden=true;$('edit').hidden=false;$('approve').hidden=false;$('edit').focus();$('toggle').textContent='Discard edit';};
  $('edit').oninput=()=>{try{localStorage.setItem(draftKey(current()),$('edit').value);$('status').textContent='Unapproved edit saved on this device';}catch{$('status').textContent='Edit open on this page';}};
  $('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('edit').hidden?content(current()):$('edit').value);$('status').textContent='Caption copied';}catch{warn('Select the wording and copy it from the page.');}};
  $('approve').onclick=()=>save(false);$('clear').onclick=()=>save(true);
  render();$('workspace').hidden=false;
}
start().catch(err=>warn(err.message));
