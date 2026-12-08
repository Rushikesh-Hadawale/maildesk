import {categories,classify,header,plain,body,suggest,samples,replyMessage} from './mail.js';
import {Gmail} from './gmail.js';
const $=id=>document.getElementById(id);
const model=await (await fetch('model.json')).json();
let api=null, rows=new Map(), category='All messages', page=0, selected='', busy=false, complete=false, mode='Offline', revision=0, request=0, scheduled=false;
let historyId='';
const btn=(text,fn)=>{const b=document.createElement('button');b.textContent=text;b.onclick=fn;return b;};
const status=t=>$('status').textContent=t;
function list(){
  const q=$('search').value.trim().toLowerCase(), items=[], counts={};
  for(const m of rows.values()){
    counts[m.category]=(counts[m.category]||0)+1;
    if((category==='All messages'||category===m.category)&&(!q||m.search.includes(q)))items.push(m);
  }
  $('filters').replaceChildren(...['All messages',...categories].map(c=>{
    const b=btn(c+'  '+(c==='All messages'?rows.size:counts[c]||0),()=>{category=c;page=0;list();});
    b.classList.toggle('active',category===c);return b;
  }));
  items.sort((a,b)=>b.date-a.date);
  $('heading').textContent=category;
  page=Math.min(page,Math.max(0,Math.ceil(items.length/30)-1));
  $('rows').replaceChildren(...items.slice(page*30,page*30+30).map(m=>{
    const b=btn('',()=>openMail(m));b.classList.toggle('selected',selected===m.id);
    for(const [tag,t] of [['small',m.from],['b',m.subject],['span',m.category],['small',m.preview]]){
      const e=document.createElement(tag);e.textContent=t;if(tag==='span')e.className='tag';b.append(e);
    }return b;
  }));
  if(!items.length&&rows.size)$('rows').textContent='No matching messages.';
  const prev=btn('Previous',()=>{page--;list();}),next=btn('Next',()=>{page++;list();});
  prev.disabled=!page; next.disabled=(page+1)*30>=items.length;
  $('pages').replaceChildren(...(items.length?[prev,document.createTextNode((page*30+1)+'–'+Math.min((page+1)*30,items.length)+' of '+items.length),next]:[]));
}
function controls(){
  $('account').textContent=mode;$('mode').textContent=api?'GMAIL':mode.toUpperCase();
  $('connect').hidden=!!api;$('demo').hidden=!!api;$('disconnect').hidden=!api;
  $('refresh').hidden=!api;$('labels').hidden=!api;
  $('refresh').disabled=busy;$('labels').disabled=busy||!complete||!rows.size;
}
function reset(){
  revision++;request++;historyId='';api?.abort.abort();api=null;busy=false;complete=false;rows.clear();mode='Offline';category='All messages';page=0;selected='';$('search').value='';
  for(const id of ['inputSubject','inputBody'])$(id).value='';
  $('prediction').textContent='';$('exampleReply').textContent='';
  $('detail').hidden=true;$('detail').querySelectorAll('pre,h2,p,span').forEach(e=>e.textContent='');
  $('recipient').value='';$('draft').value='';$('empty').hidden=false;controls();list();
}
function add(messages){
  for(const m of messages){
    const subject=header(m,'subject')||'(No subject)',from=header(m,'from')||'(Unknown sender)',preview=plain(m.snippet||'');
    rows.set(m.id,{date:Number(m.internalDate),id:m.id,subject,from,preview,search:(subject+' '+from+' '+preview).toLowerCase(),category:classify(model,subject,preview,m.labelIds),labels:m.labelIds||[]});
  }
}
async function sync(){
  const client=api,version=revision;if(busy||!client)return;busy=true;complete=false;controls();
  const seen=new Set();status('Reading your Gmail mailbox…');
  try{
    const checkpoint=(await client.api('profile')).historyId;
    await client.scan(group=>{
      if(version!==revision)return;
      group.forEach(m=>seen.add(m.id));add(group);status('Organizing Gmail · '+seen.size+' messages scanned…');
      if(!scheduled){scheduled=true;setTimeout(()=>{scheduled=false;list();},350);}
    });
    if(version!==revision)return;
    for(const id of rows.keys())if(!seen.has(id))rows.delete(id);
    historyId=checkpoint;complete=true;status('Sync complete · '+rows.size+' messages. Checking for new mail every minute.');
  }catch(e){if(version===revision)status('Sync interrupted. Select Sync Gmail to retry. '+e.message);}
  finally{if(version===revision){busy=false;controls();list();}}
}
$('connect').onclick=async()=>{
  reset();const version=revision,client=new Gmail();api=client;busy=true;mode='Connecting';controls();status('Waiting for Google sign-in…');
  try{await client.login(true);const profile=await client.api('profile');if(version!==revision)return;mode=profile.emailAddress;busy=false;await sync();}
  catch(e){if(version===revision){reset();status(e.message);}}
};
$('disconnect').onclick=async()=>{const token=api?.token;reset();status('Disconnected.');if(token)await chrome.identity.removeCachedAuthToken({token});};
$('demo').onclick=()=>{reset();mode='Sample inbox';add(samples);controls();list();status('Six sample messages · practice mode');};
$('refresh').onclick=sync;
$('labels').onclick=async()=>{
  const eligible=[...rows.values()].filter(r=>!r.labels.includes('DRAFT'));
  if(!eligible.length){status('Gmail drafts cannot carry category labels.');return;}
  if(!confirm('Apply MailDesk category labels to '+eligible.length+' Gmail messages? Existing MailDesk category labels will be updated.'))return;
  const v=revision;busy=true;controls();
  try{await api.applyLabels(eligible,n=>{if(v===revision)status('Labeled '+n+' messages…');});if(v===revision)status('Gmail labels applied.');}
  catch(e){if(v===revision)status('Label update interrupted. Reapplying labels is safe. '+e.message);}
  finally{if(v===revision){busy=false;controls();}}
};
$('search').oninput=()=>{page=0;list();};
async function openMail(row){
  const n=++request;selected=row.id;list();$('empty').hidden=true;$('detail').hidden=false;
  $('tag').textContent=row.category;$('subject').textContent=row.subject;$('sender').textContent=row.from;
  $('message').textContent='Opening message…';$('draft').value='';$('save').disabled=true;$('feedback').textContent='';$('recipient').value='';$('note').textContent='';
  try{
    const m=api?await api.api('messages/'+row.id+'?format=full'):samples.find(m=>m.id===row.id);
    if(n!==request)return;
    const content=body(m),to=header(m,'reply-to')||header(m,'from');
    $('message').textContent=content;
    const match=to.match(/<([^<>\s]+@[^<>\s]+)>/)||to.match(/^\s*([^\s,;<>]+@[^\s,;<>]+)\s*$/);
    $('recipient').value=match?.[1]||'';
    const blocked=row.category==='Spam'||row.labels.includes('DRAFT')||row.labels.includes('SENT')||row.labels.includes('TRASH')||!match;
    $('note').textContent=blocked?'Reply suggestions are available for incoming, non-spam messages with a recipient.':'Review the recipient and edit the suggestion before approving.';
    $('recipientLabel').hidden=blocked;$('draft').hidden=blocked;$('save').hidden=blocked;
    if(blocked)return;
    $('draft').value=suggest(row.category,row.subject,content);$('save').disabled=false;
    $('save').onclick=async()=>{
      const text=$('draft').value.trim();if(!text){$('feedback').textContent='Enter a reply first.';return;}
      $('save').disabled=true;
      try{
        if(api)await api.api('drafts','POST',{message:replyMessage(m,match[1],text)});
        if(n===request)$('feedback').textContent=api?'Approved draft saved in Gmail. Open Gmail Drafts to send it.':'Practice draft approved. No email was sent.';
      }catch(e){if(n===request){$('feedback').textContent='Check Gmail Drafts before retrying. '+e.message;$('save').disabled=false;}}
    };
  }catch(e){if(n===request)$('message').textContent='Could not open this message. '+e.message;}
}
reset();

setInterval(async()=>{
  if(!api||busy||!complete||!historyId)return;
  const version=revision,client=api;
  busy=true;controls();
  try{
    const next=await client.changes(historyId,g=>{if(version===revision)add(g);},id=>{if(version===revision)rows.delete(id);});
    if(version===revision){historyId=next;list();}
  }catch(e){
    if(version===revision){
      if(e.status===404){complete=false;status('Mailbox history expired. Select Sync Gmail to refresh.');}
      else status('Live update paused. Will retry in one minute. '+e.message);
    }
  }finally{if(version===revision){busy=false;controls();}}
},60000);

$('paste').onclick=()=>$('compose').showModal();
$('closeCompose').onclick=()=>$('compose').close();
$('classifyForm').onsubmit=event=>{
  event.preventDefault();
  const subject=$('inputSubject').value,content=$('inputBody').value;
  const label=classify(model,subject,content);
  $('prediction').textContent='Predicted category · '+label;
  $('exampleReply').textContent=suggest(label,subject,content)||'No reply suggested for spam.';
};
