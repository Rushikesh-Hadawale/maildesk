chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('index.html');
  const tabs = await chrome.tabs.query({});
  const found = tabs.find(tab => tab.url === url);
  if (found) { await chrome.tabs.update(found.id, {active:true}); await chrome.windows.update(found.windowId,{focused:true}); }
  else await chrome.tabs.create({url});
});
