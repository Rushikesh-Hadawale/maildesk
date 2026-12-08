// Store list entries and their sync checkpoint in the same transaction.
export class MailCache {
  static async open(email) {
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('maildesk-index-'+email.toLowerCase(),1);
      req.onupgradeneeded=()=>{
        req.result.createObjectStore('mail',{keyPath:'id'});
        req.result.createObjectStore('sync');
      };
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    const cache=new MailCache();cache.db=db;return cache;
  }
  load() {
    return new Promise((resolve,reject)=>{
      const tx=this.db.transaction(['mail','sync']);
      const entries=tx.objectStore('mail').getAll(), state=tx.objectStore('sync').get('checkpoint');
      tx.oncomplete=()=>resolve({entries:entries.result,state:state.result});
      tx.onabort=()=>reject(tx.error);
    });
  }
  commit(state,entries=[],removed=[],clear=false) {
    return new Promise((resolve,reject)=>{
      const tx=this.db.transaction(['mail','sync'],'readwrite'),mail=tx.objectStore('mail');
      if(clear)mail.clear();
      for(const id of removed)mail.delete(id);
      for(const item of entries)mail.put(item);
      tx.objectStore('sync').put(state,'checkpoint');
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    });
  }
}
export function freshState(history){
  return {history,archivePage:'',archiveIds:[],archiveDone:false,changeIds:[],changePage:'',changeEnd:'',pollAt:0,retryAt:0,failures:0};
}
// Return a new checkpoint only after a successful step. Failed batches can be replayed.
export async function nextBatch(client,prior,known,now=Date.now()){
  const state={...prior};
  const result={state,messages:[],removed:[],clear:false};
  let changes=state.changeIds.length>0;
  if(!changes && (state.changePage||now>=state.pollAt)){
    const q=new URLSearchParams({startHistoryId:state.history,maxResults:'30'});
    if(state.changePage)q.set('pageToken',state.changePage);
    let delta;
    try{delta=await client.api('history?'+q);}
    catch(e){
      if(e.status!==404)throw e;
      const profile=await client.api('profile');
      return {...result,state:{...freshState(profile.historyId),pollAt:now+15000},clear:true};
    }
    const ids=new Set();
    for(const h of delta.history||[]){
      for(const m of h.messages||[])ids.add(m.id);
      for(const key of ['messagesAdded','messagesDeleted','labelsAdded','labelsRemoved']){
        for(const change of h[key]||[])if(change.message?.id)ids.add(change.message.id);
      }
    }
    state.changeIds=[...ids];state.changePage=delta.nextPageToken||'';
    state.changeEnd=delta.historyId||state.history;state.pollAt=now+15000;
    changes=state.changeIds.length>0;
    if(!changes&&!state.changePage)state.history=state.changeEnd;
  }
  if(!changes && !state.archiveDone && !state.archiveIds.length){
    const q=new URLSearchParams({maxResults:'100',includeSpamTrash:'true'});
    if(state.archivePage)q.set('pageToken',state.archivePage);
    let page;
    try{page=await client.api('messages?'+q);}
    catch(e){
      if(e.status===400&&state.archivePage){state.archivePage='';return result;}
      throw e;
    }
    state.archiveIds=(page.messages||[]).map(m=>m.id).filter(id=>!known.has(id));
    state.archivePage=page.nextPageToken||'';state.archiveDone=!state.archivePage;
  }
  const key=changes?'changeIds':'archiveIds';
  const batch=state[key].slice(0,4);
  const loaded=await Promise.allSettled(batch.map(id=>client.summary(id)));
  for(const [i,entry] of loaded.entries()){
    if(entry.status==='fulfilled')result.messages.push(entry.value);
    else if(entry.reason?.status===404)result.removed.push(batch[i]);
    else throw entry.reason;
  }
  state[key]=state[key].slice(batch.length);
  if(changes&&!state.changeIds.length&&!state.changePage)state.history=state.changeEnd;
  state.retryAt=0;state.failures=0;
  return result;
}
export function retryDelay(error,failures){
  const limit=error.quota;
  return Math.max(error.retryMs||0,Math.min(300000,(limit?65000:3000)*2**Math.min(6,failures)))+Math.round(Math.random()*1000);
}
