const enc=new TextEncoder(),dec=new TextDecoder();
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');};
const unb64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const scopes={mail:'https://www.googleapis.com/auth/gmail.readonly',drive:'https://www.googleapis.com/auth/drive.metadata.readonly',calendar:'https://www.googleapis.com/auth/calendar.readonly'};
const secretKey=async secret=>{
  if(typeof secret!=='string'||secret.length<32)throw Error('Ustaw OAUTH_ENCRYPTION_KEY (min. 32 znaki).');
  return crypto.subtle.importKey('raw',await hash(secret),{name:'AES-GCM'},false,['encrypt','decrypt']);
};
export async function seal(value,secret){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await secretKey(secret),enc.encode(value));
  return {iv:b64(iv),data:b64(new Uint8Array(data))};
}
export async function unseal(payload,secret){
  return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(payload.iv)},await secretKey(secret),unb64(payload.data)));
}
export function oauthConfigured(env){
  return Boolean(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET&&env.GOOGLE_OAUTH_REDIRECT_URI&&env.OAUTH_ENCRYPTION_KEY?.length>=32);
}
export async function beginOAuth(env,storage,selected,origin){
  if(!oauthConfigured(env))throw Error('Skonfiguruj OAuth Google i klucz szyfrowania.');
  const redirect=new URL(env.GOOGLE_OAUTH_REDIRECT_URI);
  if(redirect.protocol!=='https:'||redirect.origin!==origin||redirect.pathname!=='/oauth/google/callback'||redirect.search||redirect.hash)throw Error('Nieprawidłowy adres callback OAuth.');
  const services=[...new Set(Array.isArray(selected)?selected:[])];
  if(!services.length||services.some(s=>!scopes[s]))throw Error('Wybierz źródła Google.');
  const state=random(),verifier=random();
  await storage.put('oauth:pending',{state,verifier,services,expires:Date.now()+600000,redirect:redirect.href});
  const params=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:redirect.href,response_type:'code',scope:services.map(s=>scopes[s]).join(' '),access_type:'offline',prompt:'consent',state,code_challenge:b64(await hash(verifier)),code_challenge_method:'S256'});
  return {url:'https://accounts.google.com/o/oauth2/v2/auth?'+params};
}
export async function finishOAuth(env,storage,url,fetcher=fetch){
  const pending=await storage.get('oauth:pending');
  if(!pending||pending.state!==url.searchParams.get('state')||pending.expires<Date.now()||pending.redirect!==url.origin+url.pathname)throw Error('Nieprawidłowa lub wygasła sesja OAuth.');
  await storage.put('oauth:pending',null);
  if(url.searchParams.has('error')||!url.searchParams.get('code'))throw Error('Nie uzyskano zgody Google.');
  const res=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),body:new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:pending.redirect,code:url.searchParams.get('code'),code_verifier:pending.verifier,grant_type:'authorization_code'})});
  if(!res.ok)throw Error('Google odrzuciło wymianę kodu.');
  const r=await res.json();
  if(!r.refresh_token)throw Error('Google nie zwróciło tokenu odświeżania.');
  const granted=String(r.scope||'').split(' ');
  const services=pending.services.filter(s=>granted.includes(scopes[s]));
  if(!services.length)throw Error('Nie przyznano wymaganych zakresów.');
  await storage.put('oauth:google',{encrypted:await seal(r.refresh_token,env.OAUTH_ENCRYPTION_KEY),services,at:new Date().toISOString()});
  return {services};
}
export async function googleCredentials(env,storage,source){
  const stored=await storage.get('oauth:google');
  if(!stored)return env;
  if(!stored.services.includes(source))return {...env,GOOGLE_REFRESH_TOKEN:null};
  return {...env,GOOGLE_REFRESH_TOKEN:await unseal(stored.encrypted,env.OAUTH_ENCRYPTION_KEY)};
}
