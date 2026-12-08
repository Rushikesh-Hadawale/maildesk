import {authorize} from './auth.js';
const base='https://gmail.googleapis.com/gmail/v1/users/me/';
export class Gmail {
  constructor(){this.abort=new AbortController();this.token=null;}
  async login(interactive,hint=''){
    this.token=await authorize(interactive,hint);
    this.account=hint;
  }
  async api(path,method='GET',payload){
    const send=()=>fetch(base+path,{method,signal:this.abort.signal,headers:{Authorization:'Bearer '+this.token,'Content-Type':'application/json'},body:payload===undefined?undefined:JSON.stringify(payload)});
    const initial=this.token;
    let r=await send();
    if(r.status===401 && this.account){
      if(initial===this.token){
        this.renewing ||= authorize(false,this.account).then(async t=>{
          const check=await fetch(base+'profile',{signal:this.abort.signal,headers:{Authorization:'Bearer '+t}});
          if(!check.ok || (await check.json()).emailAddress.toLowerCase()!==this.account.toLowerCase())throw Error('Choose the connected account again.');
          this.token=t;
        }).finally(()=>{this.renewing=null;});
        try{await this.renewing;}catch{throw Object.assign(Error('Google sign-in required.'),{status:401});}
      }
      r=await send();
    }
    if(r.ok)return r.status===204?{}:r.json();
    const err=await r.json().catch(()=>({}));
    const reason=[err.error?.status,err.error?.message,...(err.error?.errors||[]).map(e=>e.reason)].join(' ');
    const quota=r.status===429||(r.status===403&&/quota|rate.?limit|resource.exhausted/i.test(reason));
    const retry=r.headers.get('Retry-After');
    const retryMs=retry?(isNaN(Number(retry))?Math.max(0,Date.parse(retry)-Date.now()):Number(retry)*1000):0;
    throw Object.assign(Error(quota?'Gmail is limiting requests.':err.error?.message||'Gmail request failed.'),{status:r.status,quota,retryMs});
  }
  async summary(id){
    const fields='&fields=id,threadId,labelIds,internalDate,snippet,payload(headers)';
    const path='messages/'+id+'?format=';
    if(this.needFullPreview)return this.api(path+'full'+fields);
    const row=await this.api(path+'metadata&metadataHeaders=From&metadataHeaders=Subject'+fields);
    if(typeof row.snippet==='string')return row;
    this.needFullPreview=true;
    return this.api(path+'full'+fields);
  }
  async applyLabels(rows,onProgress){
    const {labels}=await this.api('labels');
    let done=0;
    for(const category of new Set(rows.map(x=>x.category))){
      const name='MailDesk/'+category;
      let label=labels.find(l=>l.name===name);
      if(!label){label=await this.api('labels','POST',{name});labels.push(label);}
      const remove=labels.filter(l=>['Complaint','Support','Inquiry','Spam','General'].some(c=>l.name==='MailDesk/'+c)&&l.id!==label.id).map(l=>l.id);
      const group=rows.filter(x=>x.category===category);
      for(let i=0;i<group.length;i+=500){
        const ids=group.slice(i,i+500).map(x=>x.id);
        await this.api('messages/batchModify','POST',{ids,addLabelIds:[label.id],removeLabelIds:remove});
        done+=ids.length;onProgress(done);
      }
    }
  }
}
