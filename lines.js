'use strict';
const params=new URLSearchParams(location.search);
const batch=params.get('batch') || 'venue-plain';
const query='?batch='+encodeURIComponent(batch);
const pending=new Map();
let rows=[],steps=[],index=0,moving=false,timer,queue=Promise.resolve();
const current=()=>rows[index];
const key=({row,line})=>[batch,row.id,line.line_no].join(':');
const picked=line=>line.alternatives.find(a=>a.number===line.choice)?.caption;
const reviewed=row=>row.lines.filter(l=>l.choice!==null).length;
const complete=row=>row.lines.every(l=>l.choice>0);
const wording=line=>picked(line) || (line.choice===0?'None of these':'Awaiting a pick');
function storeDraft(step,draft){
  pending.set(key(step),draft);
  try{localStorage.setItem('body-draft:'+key(step),JSON.stringify(draft));}catch{}
}
function forget(step){
  pending.delete(key(step));
  try{localStorage.removeItem('body-draft:'+key(step));}catch{}
}
function flush(){
  clearTimeout(timer);
  queue=queue.catch(()=>{}).then(async()=>{
    for(const step of steps){
      while(pending.has(key(step))){
        const draft=pending.get(key(step));
        try{
          const res=await api('/api/line-vote',{id:step.row.id,line_no:step.line.line_no,...draft});
          step.line.revision=res.revision;
          if(draft===pending.get(key(step)))forget(step);
          else storeDraft(step,{...pending.get(key(step)),revision:res.revision});
          if(step.row===current())$('save').textContent=steps.some(s=>s.row===current() && pending.has(key(s)))?'Saving…':'Saved';
          $('retry').hidden=true;warn('');
        }catch(err){$('save').textContent='Unsaved';$('retry').hidden=false;warn(err.message);throw err;}
      }
    }
  });
  return queue;
}
function dirty(step,immediate){
  const l=step.line;
  storeDraft(step,{revision:l.revision,choice:l.choice,notes:l.notes});
  $('save').textContent='Saving…';clearTimeout(timer);
  if(immediate)flush().catch(()=>{});else timer=setTimeout(()=>flush().catch(()=>{}),220);
}
function setChoice(step,n){
  if(moving || step.line.choice===n)return;
  step.line.choice=n;paint();dirty(step,true);
}
function postLabel(r){return (complete(r)?'✓ ':'')+r.brand+' · '+r.title;}
function sectionCard(step,isLast){
  const {line}=step;
  const card=make('fieldset',undefined,'sectionCard');card.dataset.line=line.line_no;
  card.append(make('legend',isLast?'Closing line':'Section '+line.line_no));
  if(line.previous_review){
    const history=line.previous_review;
    const before=history.ballot;
    const details=make('details',undefined,'previousBallot');
    const summary=history.carried?'Previous pick saved':before.notes?'Your wording correction':before.choice===0?'Previously marked None of these':'Previously unanswered';
    details.append(make('summary',summary));
    if(before.notes)card.append(make('p','Your note · '+before.notes,'priorNote'));
    for(const a of before.alternatives){
      details.append(make('p',(a.number===before.choice?'✓ ':'')+'ABCD'[a.number-1]+'. '+a.caption));
    }
    card.append(details);
  }
  const options=make('div',undefined,'sectionOptions');
  for(const a of line.alternatives){
    const b=make('button',undefined,'option');b.value=a.number;b.type='button';
    b.append(make('span','ABCD'[a.number-1],'letter'),make('span',a.caption));
    b.onclick=()=>setChoice(step,a.number);options.append(b);
  }
  const controls=make('div',undefined,'sectionControls');
  const none=make('button','None of these','reject');none.onclick=()=>setChoice(step,0);
  const clear=make('button','Clear pick','textbtn clear');clear.onclick=()=>setChoice(step,null);
  controls.append(none,clear);
  const note=make('details',undefined,'sectionNote');note.open=Boolean(line.notes);
  note.append(make('summary','Note for this line'));
  const input=make('textarea');input.rows=2;input.maxLength=16000;
  input.setAttribute('aria-label','Note for section '+line.line_no);input.value=line.notes;
  input.oninput=()=>{line.notes=input.value;dirty(step,false);};
  input.onblur=()=>{if(pending.size)flush().catch(()=>{});};
  note.append(input);card.append(options,controls,note);return card;
}
function paint(){
  const row=current();
  for(const [i,card] of Array.from($('sections').children).entries()){
    const l=row.lines[i];
    for(const b of card.querySelectorAll('.option'))b.setAttribute('aria-pressed',String(Number(b.value)===l.choice));
    card.querySelector('.reject').setAttribute('aria-pressed',String(l.choice===0));
    card.querySelector('.clear').hidden=l.choice===null;
  }
  const done=steps.filter(s=>s.line.choice!==null).length;
  $('progress').textContent=done+' / '+steps.length+' lines reviewed';$('bar').max=steps.length;$('bar').value=done;
  $('jump').selectedOptions[0].textContent=postLabel(row);
  $('assemblyLabel').textContent=complete(row)?'Your complete caption':'Caption so far';
  $('assemblyText').replaceChildren(make('p',row.approved_caption));
  for(const l of row.lines){
    const text=picked(l);
    $('assemblyText').append(make('p',text || ('Section '+l.line_no+' · '+wording(l)),text?'':'unpicked'));
  }
  $('copy').hidden=!complete(row);
  if(row.lines[0].previous_review){
    const open=steps.length-done;
    $('passInfo').textContent=open ? open+' sections left to review' : 'All sections reviewed';
    $('findOpen').hidden=!rows.some((r,i)=>i!==index && r.lines.some(l=>l.choice===null));
  }
}
function render(){
  const row=current();slide=0;showMedia(row);
  $('title').textContent=row.title;$('identity').textContent=row.brand+' · '+row.post.format;
  $('venue').textContent=row.brand;$('format').textContent=row.post.format;$('jump').value=row.id;
  const ref=make('a',row.post.context==='Archived post media'?'Original Instagram post ↗':'Published reference ↗');
  ref.href=row.post.reference;ref.target='_blank';ref.rel='noopener';
  $('context').replaceChildren(make('span',row.post.context+' · '),ref);
  $('earlier').replaceChildren(make('p',row.approved_caption));
  if(row.notes)$('earlier').append(make('small','Your opener note · '+row.notes));
  const cards=steps.filter(s=>s.row===row).map((s,i)=>sectionCard(s,i===row.lines.length-1));
  $('sections').replaceChildren(...cards);
  $('save').textContent=steps.some(s=>s.row===row && pending.has(key(s)))?'Unsaved':row.lines.some(l=>l.updated_at)?'Saved':'';
  $('back').disabled=index===0;$('next').textContent=index===rows.length-1?'View library →':'Next post →';
  paint();
}
async function move(to){
  if(moving || !rows[to])return;
  moving=true;
  try{
    await flush();const row=rows[to];
    await api('/api/line-cursor',{batch,id:row.id,line_no:row.lines[0].line_no});
    index=to;render();window.scrollTo(0,0);
  }catch(err){warn(err.message);$('jump').value=current().id;}
  finally{moving=false;}
}
async function start(){
  const data=await api('/api/batch'+query);
  rows=data.rounds.filter(r=>r.approved_caption && r.lines?.length);
  if(batch==='venue-plain' || batch==='venue-posts'){
    const revised=batch==='venue-plain';
    $('passNav').hidden=false;
    $('passInfo').textContent=revised?'':'Original ballot';
    $('passLink').textContent=revised?'View original ballot':'Open plainer captions →';
    $('passLink').href='/venue-caption-picker/lines.html?batch='+(revised?'venue-posts':'venue-plain');
    if(revised){
      const needsReview=r=>r.lines.some(l=>l.previous_review && !l.previous_review.carried);
      rows.sort((a,b)=>Number(needsReview(b))-Number(needsReview(a)) || a.position-b.position);
      $('findOpen').onclick=()=>{
        for(let offset=1;offset<rows.length;offset++){
          const target=(index+offset)%rows.length;
          if(rows[target].lines.some(l=>l.choice===null)){move(target);break;}
        }
      };
    }
  }
  steps=rows.flatMap(row=>row.lines.map(line=>({row,line})));
  const library='/venue-caption-picker/'+query+'#library';
  $('libraryLink').href=library;$('openers').href='/venue-caption-picker/'+query+'#review';$('lineNav').href='/venue-caption-picker/lines.html'+query;
  if(!steps.length){warn('Choose an opener in the opener review to start its next lines.');return;}
  for(const s of steps){
    let draft;try{draft=JSON.parse(localStorage.getItem('body-draft:'+key(s)));}catch{}
    if(draft && s.line.choice===draft.choice && s.line.notes===draft.notes)forget(s);
    else if(draft && draft.revision===s.line.revision){storeDraft(s,draft);s.line.choice=draft.choice;s.line.notes=draft.notes;}
    else if(draft)warn('There is a newer saved version of a line. Check it before making another edit.');
  }
  const forPost=Number(params.get('post'));
  let target=rows.findIndex(r=>r.id===forPost);
  if(target<0)target=rows.findIndex(r=>r.id===data.line_cursor?.round_id);
  if(target<0)target=rows.findIndex(r=>reviewed(r)<r.lines.length);
  index=Math.max(target,0);
  if(current().id!==data.line_cursor?.round_id || forPost===current().id){
    await api('/api/line-cursor',{batch,id:current().id,line_no:current().lines[0].line_no});
    history.replaceState(null,'','/venue-caption-picker/lines.html'+query);
  }
  for(const r of rows)$('jump').append(new Option(postLabel(r),r.id));
  $('jump').onchange=()=>move(rows.findIndex(r=>r.id===Number($('jump').value)));
  $('retry').onclick=()=>flush().catch(()=>{});$('back').onclick=()=>move(index-1);
  $('next').onclick=()=>index===rows.length-1?flush().then(()=>location.assign(library)).catch(()=>{}):move(index+1);
  $('copy').onclick=async()=>{try{await flush();await navigator.clipboard.writeText([current().approved_caption,...current().lines.map(picked)].join('\n\n'));$('save').textContent='Caption copied';}catch(err){warn(err.message);}};
  const held=data.rounds.filter(r=>r.lines?.length && !r.approved_caption).length;
  if(held){const a=make('a','Review their opening lines');a.href='/venue-caption-picker/'+query+'#library';$('held').append(held+' posts are waiting for an opening line. ',a);}
  $('workspace').hidden=false;render();if(pending.size)flush().catch(()=>{});
}
start().catch(err=>warn('Could not load the line picker. '+err.message));
