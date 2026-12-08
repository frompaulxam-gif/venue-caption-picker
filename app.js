'use strict';
const batchId = new URLSearchParams(location.search).get('batch') || 'venue-plain';
const query = '?batch=' + encodeURIComponent(batchId);
const draftKey = id => 'caption-picker:' + batchId + ':' + id;
const drafts = new Map();
let rounds = [], index = 0, busy = false, pending = Promise.resolve(), timer;
const current = () => rounds[index];
const status = row => row.choice === null ? 'unanswered' : row.choice === 0 ? 'none' : 'selected';
const labels = { selected:'Picked by Paul', none:'None of these', unanswered:'Unanswered' };
const pad = n => String(n).padStart(2,'0');

function progress() {
  const done = rounds.filter(row => row.choice !== null).length;
  $('progress').textContent = done + ' / ' + rounds.length + ' reviewed';
  $('bar').max = rounds.length;
  $('bar').value = done;
}
function localDraft(row, draft) {
  drafts.set(row.id, draft);
  try { localStorage.setItem(draftKey(row.id), JSON.stringify(draft)); } catch {}
}
function dropDraft(row) {
  drafts.delete(row.id);
  try { localStorage.removeItem(draftKey(row.id)); } catch {}
}
function sync() {
  clearTimeout(timer);
  pending = pending.catch(() => {}).then(async () => {
    for (const row of rounds) {
      while (drafts.has(row.id)) {
        const draft = drafts.get(row.id);
        try {
          const result = await api('/api/review', { id:row.id, ...draft });
          row.revision = result.revision;
          if (draft === drafts.get(row.id)) dropDraft(row);
          else localDraft(row,{...drafts.get(row.id), revision:row.revision});
          if (row === current()) $('save').textContent = drafts.has(row.id) ? 'Saving…' : 'Saved';
          $('retry').hidden = true;
          warn('');
        } catch (err) {
          $('save').textContent = 'Unsaved';
          $('retry').hidden = false;
          warn(err.message);
          throw err;
        }
      }
    }
  });
  return pending;
}
function saveDraft(immediate) {
  const row = current();
  localDraft(row, {revision:row.revision, choice:row.choice, notes:row.notes});
  $('save').textContent = 'Saving…';
  clearTimeout(timer);
  if (immediate) sync().catch(()=>{});
  else timer = setTimeout(()=>sync().catch(()=>{}),220);
}
function paintChoices() {
  const row = current();
  for (const btn of $('choices').children)
    btn.setAttribute('aria-pressed', String(Number(btn.value) === row.choice));
  $('none').setAttribute('aria-pressed', String(row.choice === 0));
  $('clear').hidden = row.choice === null;
  $('jump').options[index].textContent = jumpLabel(row);
  progress();
  preview(row);
}
function choose(value) {
  if (busy || current().choice === value) return;
  current().choice = value;
  paintChoices();
  saveDraft(true);
}
function jumpLabel(row) {
  return (row.choice === null ? '' : '✓ ') + pad(row.position) + ' · ' + row.brand + ' · ' + row.title;
}

function preview(row){
  $('captionPreview').hidden=!row.post;
  if(!row.post)return;
  const chosen=row.alternatives.find(a=>a.number===row.choice);
  const first=make('p',chosen?.caption || (row.choice===0?'None of these openings':row.alternatives[0].caption),'previewOpening');
  $('previewLabel').textContent=chosen?'Your picked opening line with the draft body.':row.choice===0?'You rejected these openers. The body below is a draft.':'Preview with A. Pick an opener to read it in place.';
  const sections=row.post.body.map((text,i)=>{
    const l=row.lines?.[i];
    const p=make('p',l?.picked_text || (l?.status==='none'?'Line '+(i+2)+' · None of these':text));
    if(l?.revision>0 && l?.picked_text)p.title='Picked by Paul';
    return p;
  });
  $('previewText').replaceChildren(first,...sections);
  if(row.lines && chosen){
    const completed=row.lines.filter(l=>l.picked_text).length;
    $('previewLabel').textContent='Opening line picked · '+completed+' of '+row.lines.length+' following lines picked';
    const build=make('a','Choose the next lines →','textbtn');
    build.href='/venue-caption-picker/lines.html?batch='+encodeURIComponent(batchId)+'&post='+row.id;
    build.onclick=async e=>{e.preventDefault();try{await sync();location.assign(build.href);}catch{}};
    $('previewText').append(build);
  }

}

function renderRound() {
  const row = current();
  $('brand').textContent = row.post ? row.title : row.brand;
  $('round').textContent = 'Round ' + pad(row.position) + ' / ' + pad(rounds.length) + (row.post?'  ·  '+row.brand+'  ·  '+row.post.format:'');
  slide=0;showMedia(row);
  $('photoTitle').textContent=row.post ? row.brand : row.title;
  $('filename').textContent=row.post ? '' : row.source.split('/').pop();
  $('question').textContent=row.post?'Which opening line would you use?':'Which caption fits?';
  $('format').textContent=row.post?.format || 'Photo reference';
  $('context').replaceChildren();
  if(row.post){
    const link=make('a',row.post.context==='Archived post media'?'Original Instagram post ↗':'Similar published post ↗');link.href=row.post.reference;link.target='_blank';link.rel='noopener';
    const date=new Date(row.post.reference_date+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
    $('context').append(make('span',row.post.context+' · '),link,make('span',' · '+date));
    if(row.post.reference_opener){const ref=make('details');ref.append(make('summary','Opening from the published reference'),make('p',row.post.reference_opener));$('context').append(ref);}
    if(row.post.fact_source){const fact=make('a','Programme ↗');fact.href=row.post.fact_source;fact.target='_blank';fact.rel='noopener';$('context').append(' · ',fact);}
  }
  $('jump').value = row.photo;
  $('choices').replaceChildren(...row.alternatives.map(a => {
    const btn = make('button',undefined,'option');
    btn.value = a.number;
    btn.append(make('span','ABCD'[a.number-1],'letter'),make('span',a.caption),make('span','✓','check'));
    btn.lastChild.setAttribute('aria-hidden','true');
    btn.onclick = () => choose(a.number);
    return btn;
  }));
  $('notes').value = row.notes;
  $('save').textContent = drafts.has(row.id) ? 'Unsaved' : row.revision ? 'Saved' : '';
  $('back').disabled = index === 0;
  $('next').textContent = index === rounds.length-1 ? 'View library →' : 'Next post →';
  paintChoices();
}
async function move(to) {
  if (busy || !rounds[to]) return;
  busy = true;
  try {
    await sync();
    await api('/api/cursor',{batch:batchId, photo:rounds[to].photo});
    index = to;
    location.hash = 'review';
    renderRound();
    window.scrollTo(0,0);
  } catch (e) { warn(e.message); $('jump').value=current().photo; }
  finally { busy=false; }
}
function openNext() {
  if (index+1 < rounds.length) return move(index+1);
  sync().then(()=>location.hash='library').catch(()=>{});
}
function renderLibrary() {
  const search = $('search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = rounds.filter(row=>{
    const corpus=[row.brand,row.title,row.description,row.tags,row.notes,...(row.lines||[]).flatMap(l=>[l.notes,...l.alternatives.map(a=>a.caption)]),row.post?.format,...(row.post?.body||[]),...row.alternatives.map(a=>a.caption)].join(' ').toLowerCase();
    return (!$('brandFilter').value || row.brand === $('brandFilter').value) &&
      (!$('statusFilter').value || status(row) === $('statusFilter').value) && search.every(word=>corpus.includes(word));
  });
  $('count').textContent=rows.length+' of '+rounds.length+' rounds';
  $('results').replaceChildren(...rows.map(row=>{
    const card=make('article',undefined,'entry'), info=make('div',undefined,'entryinfo');
    const img=make('img'); img.src='/venue-caption-picker/'+row.preview; img.alt=row.description; img.loading='lazy';
    const link=make('a'); link.href='/venue-caption-picker/'+row.preview; link.target='_blank'; link.rel='noopener'; link.append(img);
    const line=make('div',undefined,'byline');
    line.append(make('span',row.brand,'eyebrow'),make('span',labels[status(row)],'state '+status(row)));
    info.append(line,make('h2',row.title),make('p',row.tags,'tags'));
    const chosen=row.alternatives.find(a=>a.number===row.choice);
    if(chosen) info.append(make('p',row.selection_scope==='original_photo_option' && row.approved_caption && row.revision===row.loadedRevision && row.choice===row.loadedChoice ? row.approved_caption : chosen.caption,'approved'));
    if(row.notes) info.append(make('p','Your note · '+row.notes,'libnote'));
    const details=make('details');
    details.append(make('summary',row.post?'Four openers and draft body':'Four generated captions'));
    row.alternatives.forEach(a=>details.append(make('p',('ABCD'[a.number-1])+'. '+a.caption+
      (a.number===row.choice?'  ✓ Picked by Paul':''))));
    if(row.post) { const body=make('div',undefined,'libraryBody');body.append(make('strong','Draft body'),...row.post.body.map(t=>make('p',t)));details.append(body); }
    if(row.lines && row.choice>0){
      const assembled=make('div',undefined,'libraryBody');
      for(const line of row.lines){
        const text=line.picked_text || (line.status==='none'?'None of these':'Awaiting a pick');
        assembled.append(make('p','Line '+line.line_no+' · '+text));
        if(line.notes) assembled.append(make('small',line.notes));
      }
      const editBody=make('a','Review the next lines →','textbtn');
      editBody.href='/venue-caption-picker/lines.html?batch='+encodeURIComponent(batchId)+'&post='+row.id;
      info.append(assembled,editBody);
    }
    const edit=make('button',row.choice===null?'Review round →':'Edit round →','textbtn');
    edit.onclick=()=>move(rounds.indexOf(row));
    info.append(details,edit);card.append(link,info);return card;
  }));
  if (!rows.length) $('results').append(make('p','No rounds match these filters.'));
}
function route() {
  const lib = location.hash==='#library';
  if(lib) $('mat').querySelector('video')?.pause();
  $('review').hidden=lib; $('library').hidden=!lib;
  $('reviewLink').setAttribute('aria-current',lib?'false':'page');
  $('libraryLink').setAttribute('aria-current',lib?'page':'false');
  if(lib){renderLibrary();sync().catch(()=>{});}
  window.scrollTo(0,0);
}
async function start() {
  const data=await api('/api/batch'+query);
  rounds=data.rounds;
  if(!rounds.length) throw Error('There are no rounds in this batch.');
  index=Math.max(0,rounds.findIndex(r=>r.photo===data.batch.cursor_id));
  for(const row of rounds){
    row.loadedRevision=row.revision;row.loadedChoice=row.choice;
    let d;
    try { d=JSON.parse(localStorage.getItem(draftKey(row.id))); } catch {}
    if(d && row.choice===d.choice && row.notes===d.notes) dropDraft(row);
    else if(d && d.revision===row.revision){localDraft(row,d);row.choice=d.choice;row.notes=d.notes;}
    else if(d){warn('Another tab saved a newer version. Your earlier draft is still on this browser.');}
    const option=make('option',jumpLabel(row));option.value=row.photo;$('jump').append(option);
  }
  for(const brand of new Set(rounds.map(r=>r.brand))) $('brandFilter').append(new Option(brand,brand));
  const other=make('a',batchId==='venue-01'?'Open the post opener review →':'See your original photo ballot →');
  other.href='/venue-caption-picker/?batch='+(batchId==='venue-01'?'venue-posts#review':'venue-01#library');
  if(rounds.some(r=>r.lines)){
    const link=make('a','Choose the next lines →','outline');
    link.href='/venue-caption-picker/lines.html?batch='+encodeURIComponent(batchId);
    $('batchNav').append(link,'　');
    $('lineLink').href=link.href;$('lineLink').hidden=false;
  }
  $('batchNav').append(other);
  if(['venue-plain','venue-posts','venue-01'].includes(batchId)){
    const link=make('a',batchId==='venue-plain'?'Earlier post ballot':'Plainer caption options');
    link.href='/venue-caption-picker/lines.html?batch='+(batchId==='venue-plain'?'venue-posts':'venue-plain');
    $('batchNav').append('　',link);
  }
  $('export').href='#library';
  $('export').onclick=async event=>{
    event.preventDefault();
    try{
      await sync();
      const data=await api('/api/export'+query);
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
      const a=make('a');a.href=url;a.download='venue-caption-library.json';
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch(err){warn(err.message);}
  };
  $('jump').onchange=()=>move(rounds.findIndex(r=>r.photo===$('jump').value));
  $('none').onclick=()=>choose(0); $('clear').onclick=()=>choose(null);
  $('notes').oninput=()=>{current().notes=$('notes').value;saveDraft(false);};
  $('notes').onblur=()=>{if(drafts.size)sync().catch(()=>{});};
  $('retry').onclick=()=>sync().catch(()=>{});
  $('next').onclick=openNext; $('back').onclick=()=>move(index-1);
  ['search','brandFilter','statusFilter'].forEach(id=>$(id).oninput=renderLibrary);
  document.addEventListener('keydown',e=>{
    if(location.hash==='#library'||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||
      e.target.closest('input,textarea,select,button,a'))return;
    if(/^[1-4]$/.test(e.key))choose(Number(e.key));
    else if(e.key==='0')choose(0);
    else if(e.key==='ArrowRight')openNext();
    else if(e.key==='ArrowLeft' && index)move(index-1);
    else return;
    e.preventDefault();
  });
  renderRound();route();window.addEventListener('hashchange',route);
  if(drafts.size)sync().catch(()=>{});
}
start().catch(e=>warn('Could not open the caption picker. '+e.message));
