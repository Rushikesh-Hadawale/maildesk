document.getElementById('download').onclick=()=>{
  const id=document.getElementById('client').value.trim(),result=document.getElementById('result');
  if(!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(id)){result.textContent='Enter the public OAuth client ID ending in .apps.googleusercontent.com.';return;}
  const manifest=JSON.parse(JSON.stringify(chrome.runtime.getManifest()));
  manifest.oauth2.client_id=id;
  const url=URL.createObjectURL(new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='manifest.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);result.textContent='Replace the original manifest with the downloaded file, then reload MailDesk.';
};
