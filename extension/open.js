async function openMailDesk() {
  const url=browser.runtime.getURL('index.html');
  const tabs=await browser.tabs.query({});
  const found=tabs.find(tab=>tab.url===url);
  if(found){await browser.tabs.update(found.id,{active:true});await browser.windows.update(found.windowId,{focused:true});}
  else await browser.tabs.create({url});
}
browser.browserAction.onClicked.addListener(openMailDesk);
browser.runtime.onInstalled.addListener(d=>{if(d.reason==='install')return openMailDesk();});
