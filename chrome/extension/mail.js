export const categories = ['Complaint','Support','Inquiry','Spam','General'];
export function classify(model, subject, body, labels=[]) {
  if (labels.includes('SPAM')) return 'Spam';
  const words=(subject+' '+body).toLowerCase().match(/[a-z0-9]+/g)||[];
  const ids=words.filter(w=>Object.hasOwn(model.vocab,w)).map(w=>model.vocab[w]);
  if (!ids.length) return 'General';
  const scores=model.weights.map(row=>ids.reduce((sum,i)=>sum+row[i],0));
  const max=Math.max(...scores);
  return scores.filter(x=>x===max).length===1?model.labels[scores.indexOf(max)]:'General';
}
export function header(msg,name) {
  return msg.payload?.headers?.find(h=>h.name.toLowerCase()===name.toLowerCase())?.value || '';
}
export function decode(data) {
  return new TextDecoder().decode(Uint8Array.from(atob(data.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)));
}
export function plain(html) {
  const t=document.createElement('template');
  t.innerHTML=html;
  t.content.querySelectorAll('style,script,head').forEach(e=>e.remove());
  t.content.querySelectorAll('br,p,div,tr,li').forEach(e=>e.append('\n'));
  return (t.content.textContent||'').trim();
}
export function body(msg) {
  const parts=[];
  function visit(p) {
    if(!p || p.filename || /^attachment/i.test((p.headers||[]).find(h=>h.name.toLowerCase()==='content-disposition')?.value||'')) return;
    if(p.body?.data) parts.push(p);
    (p.parts||[]).forEach(visit);
  }
  visit(msg.payload);
  for(const type of ['text/plain','text/html']){
    const text=parts.filter(p=>p.mimeType===type).map(p=>type==='text/html'?plain(decode(p.body.data)):decode(p.body.data)).join('\n').trim();
    if(text) return text;
  }
  return msg.snippet||'(No readable message text.)';
}
export function suggest(category,subject,content) {
  const context=(subject+' '+content).toLowerCase();
  const focus=subject.trim()? ' regarding “'+subject.trim().slice(0,100)+'”':'';
  switch(category) {
    case 'Spam': return '';
    case 'Complaint': return /deliver|shipment|parcel/.test(context)?
      'Hello,\n\nI’m sorry your delivery hasn’t arrived as expected. Could you share your order reference so I can check its status?\n\nThank you.':
      'Hello,\n\nThank you for letting me know'+focus+'. I’m sorry for the inconvenience. Could you share the reference number so I can look into what happened?\n\nThank you.';
    case 'Support': return /sign.in|log.?in|password|locked/.test(context)?
      'Hello,\n\nI can help with the sign-in problem. Could you tell me what error message you see when you try to access your account? Please leave out any passwords or codes.\n\nThank you.':
      'Hello,\n\nI can help'+focus+'. Could you describe the step where the issue occurs and the message you see?\n\nThank you.';
    case 'Inquiry': return 'Hello,\n\nThank you for your question'+focus+'. I’ll check the details and get back to you.\n\nBest regards';
    default: return 'Hello,\n\nThank you for your message'+focus+'. I’ve received it and will review the details.\n\nBest regards';
  }
}
const clean=s=>String(s||'').replace(/[\r\n\x00-\x1f]/g,' ').trim();
function b64(s) {
  const bytes=new TextEncoder().encode(s); let data='';
  for(let i=0;i<bytes.length;i+=4096)data+=String.fromCharCode(...bytes.subarray(i,i+4096));
  return btoa(data);
}
export function replyMessage(msg,to,text) {
  const subject=clean(header(msg,'subject')).replace(/^re:\s*/i,'');
  const id=clean(header(msg,'message-id')), refs=clean(header(msg,'references'));
  const headers=['To: '+clean(to),'Subject: =?UTF-8?B?'+b64('Re: '+subject)+'?=','MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64'];
  if(id)headers.push('In-Reply-To: '+id,'References: '+(refs?refs+' ':'')+id);
  return {threadId:msg.threadId,raw:b64(headers.concat('',b64(text).match(/.{1,76}/g).join('\r\n')).join('\r\n')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
}
export const samples=[
 ['Parcel still missing','I ordered last week but my parcel has not arrived. Please check my delivery.','Maya Shah'],
 ['Cannot access my account','I am locked out. Can you help me reset my password?','Ravi Patel'],
 ['Question about course fees','How much does the course cost and when does registration begin?','Anika Rao'],
 ['Claim your free prize','Congratulations lucky winner! Click to claim your free gift card.','Reward desk'],
 ['Weekly meeting notes','Attached are the minutes from our weekly team meeting.','Project team'],
 ['Incorrect invoice','I was charged twice for the same purchase. Please refund the duplicate payment.','Dev Joshi']
].map(([subject,text,from],i)=>({id:'demo'+i,threadId:'t'+i,internalDate:String(Date.now()-i*3600000),snippet:text,labelIds:['INBOX'],payload:{mimeType:'text/plain',headers:[{name:'From',value:from+' <sender'+i+'@example.invalid>'},{name:'Subject',value:subject}],body:{data:b64(text)}}}));
