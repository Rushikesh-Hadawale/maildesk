// Compose a complete draft from the latest message and any facts the sender provided.
const noReply = reason => ({text:'', reason, choices:[]});
const letter = text => 'Hello,\n\n'+text+'\n\nBest regards';
const draft = (text, choices=[]) => ({text:letter(text), choices, reason:''});

function latestText(content){
  return content.replace(/\r/g,'').split(/^(?:On .{1,350}wrote:|\s*-{2,}\s*(?:Original Message|Forwarded message)\s*-{2,}|From:\s.+\nSent:|-- $)/im)[0]
    .split('\n').filter(line=>!/^\s*>/.test(line)).join('\n').trim();
}
function shortSubject(subject){
  return subject.replace(/^(?:(?:re|fw|fwd):\s*)+/i,'').replace(/\s+/g,' ').trim().slice(0,130);
}
function when(text){
  const days='Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|today|tomorrow';
  const month='Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
  const date='(?:'+days+'|(?:'+month+')\\s+\\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:'+month+')|\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?)';
  const time='(?:\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)\\b|\\d{1,2}:\\d{2}\\b)';
  const match=text.match(new RegExp('\\b'+date+'(?:,?\\s+(?:at\\s+)?'+time+')?','i'));
  if(match)return match[0].replace(/\s+/g,' ');
  return text.match(new RegExp('\\b'+time,'i'))?.[0]||'';
}
function policyReply(topic,current){
  const content=current.replace(/\s+/g,' ');
  const notice=/\b(?:effective|with (?:immediate )?effect|please note|inform you|no longer|discontinued|new policy|revised|updated procedure|henceforth|from now on)\b/i;
  if(!notice.test(content))return null;
  const text=topic+' '+content;
  const area=[
    [/\bleave (?:application|request|form|policy)/i,'leave applications'],
    [/\battendance\b/i,'attendance'],
    [/\b(?:fees?|payment) (?:process|procedure|policy|deadline)/i,'fee payments'],
    [/\b(?:exam|viva|class) (?:schedule|timetable)/i,'the timetable'],
    [/\b(?:assignment|project) submission/i,'submissions']
  ].find(([pattern])=>pattern.test(text))?.[1];
  if(!area&&!/\b(?:policy|procedure|guidelines|rules)\b/i.test(text))return null;
  if(/\?/.test(content)&&!/(?:please note|inform you|henceforth|with immediate effect)/i.test(content))return null;
  const change=area?'the change to '+area:topic?'the update about “'+topic+'”':'the updated guidelines';
  const effective=content.match(/\b(?:effective|with effect from|starting|beginning)\s+(today|tomorrow|immediately|(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})\b/i)?.[1];
  let response='Thank you for letting me know about '+change+'.';
  if(effective)response+=' I understand it takes effect '+(/^(?:today|tomorrow|immediately)$/i.test(effective)?'':'on ')+effective+'.';
  const instruction=content.match(/\b(?:please|kindly|must|should|are required to)\s+(submit|upload|send)\s+(?:all |any |your |future |new )*(?:leave (?:applications?|requests?|forms?)|requests?)\s+(?:only\s+)?(via|through|on|using|to)\s+([^.;!?\n]{1,65})(?=[.;!?]|$)/i);
  if(area==='leave applications'&&instruction){
    response+=' I’ll '+instruction[1].toLowerCase()+' future requests '+instruction[2].toLowerCase()+' '+instruction[3].trim()+'.';
  }
  return draft(response);
}
export function planReply({subject='',content='',category='',from='',replyTo='',labels=[],automated=''}) {
  const current=latestText(content);
  const topic=shortSubject(subject);
  const text=(topic+'\n'+current).slice(0,20000);
  const fragment=current.split(/(?<=[?!.])\s+|\n+/).map(s=>s.trim()).filter(s=>s && s.length<=260);
  const asks=fragment.filter(s=>s.endsWith('?')||/^(?:please|kindly|could you|can you|would you|let me know|confirm whether)\b/i.test(s)).slice(0,4);
  const code=/\b(?:otp|one[- ]time (?:pass(?:word|code)|code|pin)|(?:verification|login|sign[- ]in|security|authentication) (?:code|pin))\b/i;
  const codeValue=/\b\d{4,8}\b/;
  if(codeValue.test(text) && (code.test(text)||/\b(?:your|use|is)\b[^\n]{0,75}\bcode\b/i.test(text)))return noReply('This is a verification code. No reply is needed.');
  if(labels.includes('SPAM'))return noReply('Gmail marked this message as spam.');
  if(labels.some(l=>['DRAFT','TRASH','SENT'].includes(l)))return noReply('Reply suggestions are available for received messages.');
  const addr=replyTo||from;
  if(/(?:^|[<\s])(?:do[-_.]?not[-_.]?reply|no[-_.]?reply|unmonitored)(?:[+.\w-]*)@/i.test(addr)||
    /(?:do not|don.t) reply to this (?:email|message)|(?:unmonitored|unattended) (?:mailbox|inbox)/i.test(current))
    return noReply('This sender uses an unmonitored mailbox. No reply is needed.');
  if(/^(auto-generated|auto-replied)$/i.test(automated.trim())&&!replyTo)return noReply('This is an automatic notification.');
  if(/\b(?:newsletter|unsubscribe)\b/i.test(text)&&!replyTo)return noReply('This looks like a mailing-list update. No reply is needed.');
  if(/\b(?:password (?:was |has been )?(?:changed|updated)|new sign[- ]in|security alert)\b/i.test(text)&&!asks.length)return noReply('This is an account notification.');
  if(/\b(?:receipt|order confirmation|payment successful|payment received|successfully delivered)\b/i.test(topic)&&!asks.length)return noReply('This looks like a receipt or confirmation. No reply is needed.');
  if(category==='Spam' && /\b(?:prize|lottery|jackpot|lucky winner|claim your reward)\b/i.test(text))return noReply('This looks like spam. No reply is suggested.');

  const notice=policyReply(topic,current);
  if(notice)return notice;
  const moment=when(current)||when(topic);
  const meeting=text.match(/\b(interview|viva|meeting|workshop|webinar|demo session|presentation|call)\b/i)?.[0].toLowerCase();
  if(meeting && /\b(attend|join|available|availability|invite|invitation|rsvp|schedule|reschedule|confirm your presence)\b/i.test(text)){
    const event='the '+meeting+(moment?' ('+moment+')':'');
    const yes='Thank you for the invitation. I can attend '+event+'.';
    const reschedule='Thank you for inviting me to '+event+'. Would another day or time work for you?';
    const no='Thank you for inviting me to '+event+'. I’m unable to attend.';
    return draft('Thank you for inviting me to '+event+'. When do you need my attendance confirmed?', [
      ['I can attend',letter(yes)],['Suggest another time',letter(reschedule)],['I cannot attend',letter(no)]
    ]);
  }
  const docs=[...new Set((text.match(/\b(?:cancelled cheque|canceled check|PAN card|Aadhaar(?: card)?|résumé|resume|CV|assignment(?:\s+\d+)?|project report|presentation slides|portfolio|transcript|invoice copy|signed form|application form)\b/gi)||[]).map(s=>s.trim()))];
  if(docs.length && /\b(send|share|submit|provide|upload|attach|forward|need)\b/i.test(current)){
    const names=docs.join(', ');
    const due=current.match(/\b(?:by|before)\s+([^.;!?\n]{1,45})/i)?.[0];
    const channel=current.match(/\b(?:by email|via email|on Moodle|through (?:the )?portal|on (?:Google )?Classroom)\b/i)?.[0];
    const detail=due?' I’ve noted the deadline ('+due+').':'';
    return draft('Thank you for letting me know which documents you need: '+names+'.'+detail+
      (channel?' I’ve noted the submission method ('+channel+').':' Should I send them in this thread or upload them to a portal?'));
  }
  if(/charg(?:ed|e) (?:me )?twice|double[- ]charg|duplicate (?:charge|payment)/i.test(text))return draft('I’m sorry about the duplicate charge. Could you share the transaction reference and the amount so I can check the two entries?');
  if(/\b(refund|reimburse)/i.test(text))return draft('I understand you’re requesting a refund. Could you confirm the order or payment reference so I can check the request?');
  if(/\b(parcel|delivery|shipment|order)\b/i.test(text)&&/\b(late|delay\w*|missing|never|not (?:yet )?(?:arrived|delivered)|hasn.t arrived|where is)\b/i.test(text)){
    const ref=text.match(/\b(?:order|tracking)\s*(?:id|number|no\.?|#)\s*[:#-]?\s*([A-Z\d-]*\d[A-Z\d-]*)\b/i)?.[1];
    return draft(ref?'I’m sorry your delivery is delayed. I can check the shipment using order reference '+ref+'. Has the tracking page given you a revised delivery date?':'I’m sorry your delivery hasn’t arrived. Could you share the order reference so I can check its status?');
  }
  if(/(?:can.t|cannot|unable to|failed to|help me|forgot|locked out|problem).{0,55}(?:sign in|log.?in|password|account)|(?:sign.in|login).{0,20}(?:error|fail)|reset my password/i.test(text))return draft('I can help you regain access. Have you tried the password-reset option, and what message do you see when you try to sign in? Please leave out passwords and verification codes.');
  if(/\b(how much|fees?|price|pricing|cost)\b/i.test(text)&&asks.length){
    const registration=/\b(?:registration|enrol\w*|admission)\b/i.test(text);
    return draft(registration?'Thanks for asking about the fees and registration. Which course and intake are you considering? That will help me check the correct fee and dates.':'Thanks for asking about the price. Let me check the applicable rate before I quote you a figure.');
  }
  if(/\b(?:status|progress|update)\b/i.test(text)&&asks.length)
    return draft('Thanks for checking in'+(topic?' about “'+topic+'”':'')+'. I’ll confirm the latest progress before giving you an update.');
  if(asks.length && /\b(?:where|which room|what room|venue|location)\b/i.test(current) && meeting)
    return draft('I’ll check the room for the '+meeting+' and let you know.');
  if(asks.length && /\b(?:when|what time)\b/i.test(current) && meeting)
    return draft('I’ll confirm the time of the '+meeting+' and get back to you.');
  if(asks.length && /\b(?:link|url)\b/i.test(current) && /\b(?:share|send|provide)\b/i.test(current))
    return draft('I’ll check that I have the correct link'+(topic?' for “'+topic+'”':'')+' before I send it.');
  if(/\b(?:review|feedback|proofread|look over)\b/i.test(current) && /\b(?:please|could you|can you|would you|request)\b/i.test(current)){
    const item=current.match(/(?:review|proofread|look over) (?:the |my |our )?([^?.!\n]{3,70})/i)?.[1]?.trim();
    return draft('Thank you for asking me to review '+(item||topic||'the material')+'. Is there a particular part you’d like me to focus on?');
  }
  if(asks.length && /\b(?:confirm|acknowledge) (?:the )?(?:receipt|that you (?:have )?received)\b/i.test(current))
    return draft('Confirming that I received '+(topic?'your email about “'+topic+'”.':'your email.')+' Thank you for sending it.');
  if(asks.length){
    const about=topic && !/^(hi|hello|question|quick question|request|update|\(no subject\))$/i.test(topic)?' about “'+topic+'”':'';
    if(asks.some(q=>q.endsWith('?')))return draft('Thank you for your question'+about+'. I’ll check the details before giving you an answer.');
    return draft('Thank you for the request'+about+'. Is there a deadline I should plan around?');
  }
  if(/\b(?:meeting minutes|minutes (?:from|of) (?:the |our )?meeting|meeting notes)\b/i.test(text))return draft('Thank you for sharing the meeting notes. I’ll use them to check which action items need my attention.');
  if(/\b(?:attached|enclosed)\b/i.test(current))return draft('Thank you for sending '+(topic?'the material for “'+topic+'”':'the attachment')+'. I’ll take a look and follow up if I have any questions.');
  if(/\b(?:congratulations|congratulate)\b/i.test(text))return draft('Thank you for the congratulations'+(topic?' on “'+topic+'”':'')+'. I appreciate your message.');
  if(category==='Spam')return noReply('This message was classified as spam.');
  if(topic && topic!=='(No subject)')return draft('Thank you for the update on “'+topic+'”. I appreciate you keeping me informed.');
  return draft('Thank you for keeping me informed. I appreciate the update.');
}

export function summarize(subject,content){
  const text=latestText(content).replace(/https?:\/\/\S+/gi,'').replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi,'').trim();
  if(/\b\d{4,8}\b/.test(subject+' '+text)&&/\b(?:otp|verification code|your .{0,35}code|one.time passcode)\b/i.test(subject+' '+text)){
    const expiry=text.match(/(?:expires? in|valid for)\s+(\d+\s+(?:minutes?|hours?))/i);
    return 'A verification code was sent'+(expiry?' and is valid for '+expiry[1]:'')+'.';
  }
  const lines=text.slice(0,30000).split(/\n+|(?<=[.!?])\s+/)
    .map(s=>s.trim().replace(/^(?:hi|hello|dear)\s+[^,]{1,35},\s*/i,''))
    .filter(s=>s.length>=12&&!/^(?:dear |hi |hello |best regards|unsubscribe|view (?:this|in)|privacy policy|all rights reserved|sent from my|click here to unsubscribe)/i.test(s));
  const ranked=lines.map((line,i)=>({i,line,score:(i===0?3:0)+
    (/\b(please|requested|could you|deadline|due|submit|approved|declined|scheduled|sign.in|delayed|confirmed)\b/i.test(line)?5:0)+
    (/\b(?:by|before|on) (?:\d|mon|tue|wed|thu|fri)|\?|\d{1,2}:\d{2}/i.test(line)?3:0)}))
    .sort((a,b)=>b.score-a.score||a.i-b.i);
  const best=[];
  for(const item of ranked){
    if(!best.some(s=>s.line.toLowerCase()===item.line.toLowerCase()))best.push(item);
    if(best.length===2)break;
  }
  const summary=best.sort((a,b)=>a.i-b.i).map(s=>s.line).join(' ')||text||subject||'No readable message text.';
  return summary.length<=238?summary:summary.slice(0,235).replace(/\s+\S*$/,'')+'…';
}
