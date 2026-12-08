const base='https://gmail.googleapis.com/gmail/v1/users/me/';
export class Gmail {
  constructor(){this.abort=new AbortController();this.token=null;}
  async login(interactive){
    if(chrome.runtime.getManifest().oauth2.client_id.startsWith('REPLACE'))throw Error('Complete Google setup first. Open the setup guide on this page.');
    const {token}=await chrome.identity.getAuthToken({interactive});
    if(!token)throw Error('Google sign-in did not return access. Check the setup guide.');
    this.token=token;
  }
  async api(path,method='GET',payload){
    for(let i=0;i<6;i++){
      this.abort.signal.throwIfAborted();
      const r=await fetch(base+path,{method,signal:this.abort.signal,headers:{Authorization:'Bearer '+this.token,'Content-Type':'application/json'},body:payload===undefined?undefined:JSON.stringify(payload)});
      if(r.ok)return r.status===204?{}:r.json();
      const err=await r.json().catch(()=>({}));
      if(r.status===401 && i===0){
        await chrome.identity.removeCachedAuthToken({token:this.token});await this.login(false);continue;
      }
      const reason=err.error?.errors?.[0]?.reason;
      if(method==='GET' && i<5 && (r.status===429 || r.status>=500 || /rateLimitExceeded|userRateLimitExceeded/.test(reason))){
        await new Promise(resolve=>setTimeout(resolve,Math.max(2**i,Number(r.headers.get('Retry-After'))||0)*1000));continue;
      }
      throw Object.assign(Error(err.error?.message||'Gmail request failed ('+r.status+')'),{status:r.status});
    }
  }
  async summary(id){
    return this.api('messages/'+id+'?format=full&fields=id,threadId,labelIds,internalDate,snippet,payload(headers)');
  }
  async changes(since,onUpdate,onDelete){
    let page='', latest=since;
    do {
      const q=new URLSearchParams({startHistoryId:since,...(page?{pageToken:page}:{})});
      const result=await this.api('history?'+q);
      const ids=new Set((result.history||[]).flatMap(h=>(h.messages||[]).map(m=>m.id)));
      for(const id of ids){
        try{onUpdate([await this.summary(id)]);}
        catch(e){if(e.status===404)onDelete(id);else throw e;}
      }
      page=result.nextPageToken;latest=result.historyId||latest;
    }while(page);
    return latest;
  }
  async scan(onBatch){
    let page='';
    do{
      const q=new URLSearchParams({maxResults:'100',includeSpamTrash:'true',...(page?{pageToken:page}:{})});
      const list=await this.api('messages?'+q);
      const ids=list.messages||[];
      for(let i=0;i<ids.length;i+=5){
        const group=await Promise.all(ids.slice(i,i+5).map(async ({id})=>{
          try{return await this.summary(id);}
          catch(e){if(e.status===404)return null;throw e;}
        }));
        onBatch(group.filter(Boolean));
      }
      page=list.nextPageToken;
    }while(page);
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
