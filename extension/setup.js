import {redirectURI} from './auth.js';
const input=document.getElementById('client');
document.getElementById('redirect').value=redirectURI();
input.value=(await browser.storage.local.get('clientId')).clientId||'';
document.getElementById('save').onclick=async()=>{
  const id=input.value.trim(),result=document.getElementById('result');
  if(!/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id)){result.textContent='Enter the public client ID ending in .apps.googleusercontent.com.';return;}
  await browser.storage.local.set({clientId:id});
  location.assign(browser.runtime.getURL('index.html'));
};
