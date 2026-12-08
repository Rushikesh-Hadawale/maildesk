import {categories,classify,header,plain,body,samples,replyMessage} from './mail.js';
import {planReply,summarize} from './replies.js';
import {MailCache,freshState,nextBatch,retryDelay} from './sync.js';
import {Gmail} from './gmail.js';
const $=id=>document.getElementById(id);
const model=await (await fetch('model.json')).json();
let api=null, rows=new Map(), category='All messages', page=0, selected='', busy=false, complete=false, mode='Offline', revision=0, request=0;
let cache=null,checkpoint=null,timer=null,releaseLock=null;
const btn=(text,fn)=>{const b=document.createElement('button');b.textContent=text;b.onclick=fn;return b;};
function topOfList(){ $('rows').scrollTop=0; }
const status=t=>{$('status').className='';$('status').textContent=t;};
function list(){
  const q=$('search').value.trim().toLowerCase(), items=[], counts={};
  for(const m of rows.values()){
    counts[m.category]=(counts[m.category]||0)+1;
    if((category==='All messages'||category===m.category)&&(!q||m.search.includes(q)))items.push(m);
  }
  $('filters').replaceChildren(...['All messages',...categories].map(c=>{
    const b=btn(c+'  '+(c==='All messages'?rows.size:counts[c]||0),()=>{category=c;page=0;$('workspace').classList.remove('reading');list();topOfList();});
    b.classList.toggle('active',category===c);return b;
  }));
  items.sort((a,b)=>b.date-a.date);
  $('heading').textContent=category;
  page=Math.min(page,Math.max(0,Math.ceil(items.length/30)-1));
  $('rows').replaceChildren(...items.slice(page*30,page*30+30).map(m=>{
    const b=btn('',()=>openMail(m));b.dataset.id=m.id;b.classList.toggle('selected',selected===m.id);
    for(const [tag,t] of [['small',m.from],['b',m.subject],['span',m.category],['small',m.preview]]){
      const e=document.createElement(tag);e.textContent=t;if(tag==='span')e.className='tag';b.append(e);
    }return b;
  }));
  if(!items.length&&rows.size)$('rows').textContent='No matching messages.';
  const prev=btn('Previous',()=>{page--;list();topOfList();}),next=btn('Next',()=>{page++;list();topOfList();});
  prev.disabled=!page; next.disabled=(page+1)*30>=items.length;
  $('pages').replaceChildren(...(items.length?[prev,document.createTextNode((page*30+1)+'–'+Math.min((page+1)*30,items.length)+' of '+items.length),next]:[]));
}
function controls(){
  $('account').textContent=mode;
  $('connect').hidden=!!api;$('demo').hidden=!!api;$('disconnect').hidden=!api;
  $('labels').hidden=!api;
  $('labels').disabled=busy||!complete||!rows.size;
}
function reset(){
  revision++;request++;clearTimeout(timer);timer=null;cache?.db.close();cache=null;checkpoint=null;releaseLock?.();releaseLock=null;$('choices').replaceChildren();$('workspace').classList.remove('reading');api?.abort.abort();api=null;busy=false;complete=false;rows.clear();mode='Offline';category='All messages';page=0;selected='';$('search').value='';
  for(const id of ['inputSubject','inputBody'])$(id).value='';
  $('prediction').textContent='';$('exampleReply').textContent='';
  $('detail').hidden=true;$('detail').querySelectorAll('pre,h2,p,span').forEach(e=>e.textContent='');
  $('recipient').value='';setDraft('');$('empty').hidden=false;controls();list();
}
function toRow(m){
    const subject=header(m,'subject')||'(No subject)',from=header(m,'from')||'(Unknown sender)',preview=plain(m.snippet||'');
    return {date:Number(m.internalDate),id:m.id,subject,from,preview,search:(subject+' '+from+' '+preview).toLowerCase(),category:classify(model,subject,preview,m.labelIds),labels:m.labelIds||[]};
}
function schedule(ms){
  clearTimeout(timer);
  timer=setTimeout(updateMailbox,Math.max(0,ms));
}
async function updateMailbox(){
  if(!api||!checkpoint)return;
  if(busy){schedule(2000);return;}
  if(checkpoint.retryAt>Date.now()){schedule(checkpoint.retryAt-Date.now());return;}
  const version=revision;
  busy=true;controls();
  try{
    const batch=await nextBatch(api,checkpoint,rows);
    if(version!==revision)return;
    const entries=batch.messages.map(toRow);
    await cache.commit(batch.state,entries,batch.removed,batch.clear);
    if(version!==revision)return;
    checkpoint=batch.state;
    if(batch.clear)rows.clear();
    for(const id of batch.removed)rows.delete(id);
    for(const row of entries)rows.set(row.id,row);
    complete=checkpoint.archiveDone&&!checkpoint.archiveIds.length;
    if(entries.length||batch.removed.length||batch.clear)list();
    status(complete?'Live · '+rows.size+' messages':'Live · loading older mail ('+rows.size+')');
    const idle=complete&&!checkpoint.changeIds.length&&!checkpoint.changePage;
    schedule(idle?Math.max(1500,checkpoint.pollAt-Date.now()):4100);
  }catch(e){
    if(version!==revision)return;
    if(e.status===401){reset();status('Google sign-in expired. Select Connect Gmail.');return;}
    if(e.status===403&&!e.quota){status('Google denied Gmail access. Check account permissions and reconnect.');return;}
    const delay=retryDelay(e,checkpoint.failures||0);
    checkpoint={...checkpoint,failures:(checkpoint.failures||0)+1,retryAt:Date.now()+delay};
    try{await cache.commit(checkpoint);}catch{}
    if(version!==revision)return;
    status((e.quota?'Gmail rate limit':'Update paused')+' · retrying in '+Math.ceil(delay/1000)+'s');
    schedule(delay);
  }finally{if(version===revision){busy=false;controls();}}
}
async function mailboxLock(email){
  if(!navigator.locks)return ()=>{};
  return new Promise((resolve,reject)=>{
    navigator.locks.request('maildesk:'+email,{ifAvailable:true},lock=>{
      if(!lock){reject(Error('This inbox is already open in another MailDesk tab.'));return;}
      return new Promise(release=>resolve(release));
    }).catch(reject);
  });
}
async function firstProfile(client,version){
  let failures=0;
  while(version===revision){
    try{return await client.api('profile');}
    catch(e){
      if(!e.quota && !(e.status>=500) && !(e instanceof TypeError))throw e;
      const ms=retryDelay(e,failures++);
      status('Gmail temporarily unavailable · retrying in '+Math.ceil(ms/1000)+'s');
      await new Promise((resolve,reject)=>{
        const signal=client.abort.signal;
        signal.throwIfAborted();
        const done=()=>{signal.removeEventListener('abort',cancel);resolve();};
        const t=setTimeout(done,ms);
        function cancel(){clearTimeout(t);reject(signal.reason);}
        signal.addEventListener('abort',cancel,{once:true});
      });
    }
  }
  throw Error('Connection cancelled.');
}
async function connect(interactive,hint=''){
  reset();const version=revision,client=new Gmail();api=client;busy=true;mode='Connecting';controls();
  status(interactive?'Waiting for Google sign-in…':'Restoring your inbox…');
  try{
    if(!(await browser.storage.local.get('clientId')).clientId){
      if(version===revision&&interactive)location.assign(browser.runtime.getURL('setup.html'));
      return;
    }
    await client.login(interactive,hint);
    const profile=await firstProfile(client,version);
    if(version!==revision)return;
    if(!interactive&&profile.emailAddress.toLowerCase()!==hint.toLowerCase())throw Error('Choose your Google account.');
    const unlock=await mailboxLock(profile.emailAddress);
    if(version!==revision){unlock();return;}
    releaseLock=unlock;
    const db=await MailCache.open(profile.emailAddress);
    if(version!==revision){db.db.close();return;}
    cache=db;const saved=await cache.load();
    if(version!==revision)return;
    checkpoint=saved.state||{...freshState(profile.historyId),pollAt:Date.now()+15000};
    for(const row of saved.entries)rows.set(row.id,row);
    mode=profile.emailAddress;client.account=mode;
    complete=checkpoint.archiveDone&&!checkpoint.archiveIds.length;
    await browser.storage.local.set({lastMailbox:mode});
    if(version!==revision)return;
    busy=false;controls();list();
    status(checkpoint.retryAt>Date.now()?'Gmail rate limit · retry scheduled':'Checking for new mail…');
    await updateMailbox();
  }catch(e){if(version===revision){reset();status(interactive?'Could not connect. '+(e.message||e):'Select Connect Gmail to resume your inbox.');}}
}
$('connect').onclick=event=>{event.preventDefault();return connect(true);};
$('disconnect').onclick=async()=>{
  const database=cache?.db.name;
  reset();
  if(database)indexedDB.deleteDatabase(database);
  await browser.storage.local.remove('lastMailbox');
  status('Disconnected.');
};
$('demo').onclick=()=>{reset();mode='Sample inbox';for(const m of samples)rows.set(m.id,toRow(m));controls();list();status('Six sample messages');};
$('labels').onclick=async()=>{
  const eligible=[...rows.values()].filter(r=>!r.labels.includes('DRAFT'));
  if(!eligible.length){status('Gmail drafts cannot carry category labels.');return;}
  if(!confirm('Apply MailDesk category labels to '+eligible.length+' Gmail messages? Existing MailDesk category labels will be updated.'))return;
  const v=revision;busy=true;controls();
  try{await api.applyLabels(eligible,n=>{if(v===revision)status('Labeled '+n+' messages…');});if(v===revision)status('Gmail labels applied.');}
  catch(e){if(v===revision)status('Label update interrupted. Reapplying labels is safe. '+e.message);}
  finally{if(v===revision){busy=false;controls();}}
};
$('search').oninput=()=>{page=0;list();topOfList();};
// The hidden measuring element wraps exactly like the textarea, including the final empty line.
function syncDraftSize(){
  $('draftMeasure').textContent=$('draft').value+'\u200b';
}
function setDraft(text){
  $('draft').value=text;
  syncDraftSize();
}
$('draft').addEventListener('input',syncDraftSize);
async function openMail(row){
  const n=++request;selected=row.id;
  for(const b of $('rows').children)b.classList.toggle('selected',b.dataset.id===row.id);
  $('workspace').classList.add('reading');$('reader').scrollTop=0;
  $('choices').replaceChildren();$('summary').textContent='Reading message…';$('message').classList.add('collapsed');
  $('toggleBody').hidden=true;$('toggleBody').textContent='Show more';$('toggleBody').setAttribute('aria-expanded','false');
  $('recipientLabel').hidden=true;$('draftEditor').hidden=true;$('save').hidden=true;
  $('empty').hidden=true;$('detail').hidden=false;
  $('tag').textContent=row.category;$('subject').textContent=row.subject;$('sender').textContent=row.from;$('subject').focus({preventScroll:true});
  $('message').textContent='Opening message…';setDraft('');$('save').disabled=true;$('feedback').textContent='';$('recipient').value='';$('note').textContent='';
  try{
    const m=api?await api.api('messages/'+row.id+'?format=full'):samples.find(m=>m.id===row.id);
    if(n!==request)return;
    const content=body(m),to=header(m,'reply-to')||header(m,'from');
    $('message').textContent=content;$('summary').textContent=summarize(row.subject,content);measureBody();
    const match=to.match(/<([^<>\s]+@[^<>\s]+)>/)||to.match(/^\s*([^\s,;<>]+@[^\s,;<>]+)\s*$/);
    $('recipient').value=match?.[1]||'';
    const plan=planReply({subject:row.subject,content,category:row.category,from:row.from,
      replyTo:header(m,'reply-to'),automated:header(m,'auto-submitted'),labels:row.labels});
    const blocked=!match||!plan.text;
    $('note').textContent=plan.reason||(!match?'No reply address is available.':'');
    for(const id of ['recipientLabel','draftEditor','save'])$(id).hidden=blocked;
    if(blocked)return;
    setDraft(plan.text);$('save').disabled=false;
    for(const [label,text] of plan.choices){
      $('choices').append(btn(label,()=>{setDraft(text);$('feedback').textContent='';}));
    }
    $('save').onclick=async()=>{
      const text=$('draft').value.trim();if(!text){$('feedback').textContent='Enter a reply first.';return;}
      $('save').disabled=true;
      try{
        if(api)await api.api('drafts','POST',{message:replyMessage(m,match[1],text)});
        if(n===request)$('feedback').textContent=api?'Approved draft saved in Gmail. Open Gmail Drafts to send it.':'Practice draft approved. No email was sent.';
      }catch(e){if(n===request){$('feedback').textContent='Check Gmail Drafts before retrying. '+e.message;$('save').disabled=false;}}
    };
  }catch(e){if(n===request){$('summary').textContent='Summary unavailable.';$('message').textContent='Could not open this message. '+e.message;}}
}
reset();

function measureBody(){
  const el=$('message');
  if(el.classList.contains('collapsed'))$('toggleBody').hidden=el.scrollHeight<=el.clientHeight+1;
}
$('toggleBody').onclick=()=>{
  const expanded=$('message').classList.toggle('collapsed')===false;
  $('toggleBody').setAttribute('aria-expanded',String(expanded));
  $('toggleBody').textContent=expanded?'Show less':'Show more';
  if(!expanded)$('toggleBody').scrollIntoView({block:'nearest'});
};
new ResizeObserver(measureBody).observe($('message'));
function wake(){if(api&&checkpoint&&!busy&&document.visibilityState==='visible')schedule(0);}
document.addEventListener('visibilitychange',wake);
window.addEventListener('online',wake);
if(typeof browser!=='undefined'){
  const startRevision=revision;
  browser.storage.local.get('lastMailbox').then(({lastMailbox})=>{
    if(lastMailbox&&startRevision===revision)connect(false,lastMailbox);
  }).catch(()=>{});
}
$('back').onclick=()=>{
  $('workspace').classList.remove('reading');
  const selectedButton=Array.from($('rows').children).find(b=>b.dataset.id===selected);
  (selectedButton||$('rows')).focus({preventScroll:true});
};
$('paste').onclick=()=>$('compose').showModal();
$('closeCompose').onclick=()=>$('compose').close();
$('classifyForm').onsubmit=event=>{
  event.preventDefault();
  const subject=$('inputSubject').value,content=$('inputBody').value;
  const label=classify(model,subject,content);
  $('prediction').textContent='Predicted category · '+label;
  const plan=planReply({subject,content,category:label});
  $('exampleReply').textContent=plan.text||plan.reason;
};
