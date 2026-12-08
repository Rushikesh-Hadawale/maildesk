const scope='https://www.googleapis.com/auth/gmail.modify';
export function redirectURI(){
  const host=new URL(browser.identity.getRedirectURL()).hostname;
  return 'http://127.0.0.1/mozoauth2/'+host.split('.')[0];
}
export async function authorize(interactive,hint=''){
  const {clientId}=await browser.storage.local.get('clientId');
  if(!clientId)throw Error('Open Setup guide and save your Google client ID first.');
  const state=crypto.randomUUID();
  const redirect=redirectURI();
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:clientId,redirect_uri:redirect,response_type:'token',scope,state,prompt:interactive?'select_account':'none',...(hint?{login_hint:hint}:{})});
  const response=new URL(await browser.identity.launchWebAuthFlow({url:url.href,interactive}));
  const params=new URLSearchParams(response.hash.slice(1));
  if(response.origin+response.pathname!==redirect || (params.get('state')||response.searchParams.get('state'))!==state)throw Error('Sign-in could not be verified. Try Connect Gmail again.');
  if(params.has('error')||response.searchParams.has('error'))throw Error('Google access was declined. Check the test user and consent settings.');
  if(!params.get('access_token')||!params.get('scope')?.split(' ').includes(scope))throw Error('Google did not grant the Gmail permission. Reconnect and select Gmail access.');
  return params.get('access_token');
}
