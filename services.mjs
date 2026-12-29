import {seal,unseal} from './oauth.mjs';
const enc=new TextEncoder(),dec=new TextDecoder();
const clip=(v,n=240)=>String(v??'').slice(0,n);
const jsonHeaders={'Content-Type':'application/json','Accept':'application/json'};
export async function fetchJSON(fetcher,url,init={},limit=262144){
  const res=await fetcher(url,{...init,redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!res.ok){await res.body?.cancel();throw Error('HTTP '+res.status);}
  if(!res.body)return {};
  const reader=res.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('Response limit');chunks.push(value);}}
  finally{await reader.cancel().catch(()=>{});}
  const data=new Uint8Array(size);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.length;}
  return JSON.parse(dec.decode(data));
}
export async function refreshGoogle(env,token,fetcher){
  if(!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET||!token)throw Error('Google not configured');
  const r=await fetchJSON(fetcher,'https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,refresh_token:token,grant_type:'refresh_token'})});
  if(!r.access_token)throw Error('Google token unavailable');
  return {Authorization:'Bearer '+r.access_token};
}
const mailOk=s=>typeof s==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const channelStatus=env=>({
  telegram:Boolean(/^\d+:[A-Za-z0-9_-]+$/.test(env.TELEGRAM_BOT_TOKEN||'')&&/^-?\d+$/.test(env.TELEGRAM_CHAT_ID||'')),
  email:Boolean(env.BREVO_API_KEY&&mailOk(env.NOTIFY_EMAIL_FROM)&&mailOk(env.NOTIFY_EMAIL_TO)),
  push:Boolean(env.NTFY_TOKEN&&/^[A-Za-z0-9_-]{20,128}$/.test(env.NTFY_TOPIC||''))
});
export async function sendNotice(channel,env,fetcher=fetch){
  if(env.NOTIFICATIONS_ENABLED!=='1'||!channelStatus(env)[channel])throw Error('Notification not configured');
  // No personal content is sent. Details stay in the authenticated dashboard.
  const text='LifeControl++: nowe zdarzenie wymagające uwagi. Otwórz swój prywatny panel.';
  if(channel==='telegram'){
    const r=await fetchJSON(fetcher,'https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendMessage',{method:'POST',headers:jsonHeaders,body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text})});if(r.ok!==true)throw Error('Telegram rejected');
  }else if(channel==='email'){
    const r=await fetchJSON(fetcher,'https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{...jsonHeaders,'api-key':env.BREVO_API_KEY},body:JSON.stringify({sender:{email:env.NOTIFY_EMAIL_FROM},to:[{email:env.NOTIFY_EMAIL_TO}],subject:'LifeControl++: powiadomienie',textContent:text})});if(!r.messageId)throw Error('Email rejected');
  }else{
    await fetchJSON(fetcher,'https://ntfy.sh/'+env.NTFY_TOPIC,{method:'POST',headers:{Authorization:'Bearer '+env.NTFY_TOKEN,'Content-Type':'text/plain','X-Title':'LifeControl++','X-Cache':'no'},body:text});
  }
}
export function parcelInput(input){
  const number=String(input?.number||'').trim().toUpperCase(),title=clip(input?.title,120).trim();
  const carrier=input?.carrier||'inpost';
  if(!['inpost','dhl'].includes(carrier)||!(/^[A-Z0-9-]{8,40}$/.test(number))||!title)throw Error('Podaj przewoźnika, numer przesyłki i nazwę.');
  return {number,title,carrier};
}
export async function collectParcels(items,env,fetcher=fetch){
  if(env.PARCELS_ENABLED!=='1')return null;
  const result=[];
  for(const p of items.slice(0,8)){
    const base={source:'parcels',id:'parcels:'+p.id,category:'parcel',title:p.title,done:false};
    try{
      const dhl=p.carrier==='dhl';
      if(dhl&&!env.DHL_API_KEY)throw Error('DHL not configured');
      const r=dhl?await fetchJSON(fetcher,'https://api-eu.dhl.com/track/shipments?'+new URLSearchParams({trackingNumber:p.number}),{headers:{'DHL-API-Key':env.DHL_API_KEY,Accept:'application/json'}}):await fetchJSON(fetcher,'https://api-shipx-pl.easypack24.net/v1/tracking/'+encodeURIComponent(p.number));
      const status=clip(dhl?r.shipments?.[0]?.status?.statusCode:r.status,80);if(!status)throw Error('Missing status');
      result.push({...base,detail:(dhl?'DHL':'InPost')+': '+status,parcelStatus:status,done:['delivered','returned_to_sender'].includes(status)});
    }catch{result.push({...base,detail:'Nie udało się odczytać statusu '+(p.carrier==='dhl'?'DHL':'InPost'),healthy:false});}
  }
  return result;
}
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
export async function signOCI(env,url,body,date=new Date().toUTCString()){
  const u=new URL(url),pem=String(env.OCI_PRIVATE_KEY||'').replace(/\\n/g,'\n');
  const raw=pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'');
  const keyId=[env.OCI_TENANCY,env.OCI_USER,env.OCI_FINGERPRINT].join('/');
  if(!/^ocid1\.tenancy\.[\w.-]+\/ocid1\.user\.[\w.-]+\/(?:[a-fA-F0-9]{2}:){15}[a-fA-F0-9]{2}$/.test(keyId))throw Error('OCI key ID invalid');
  const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(raw),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const hash=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(body))));
  const fields={'(request-target)':'post '+u.pathname+u.search,host:u.host,'x-date':date,'x-content-sha256':hash,'content-type':'application/json','content-length':String(enc.encode(body).length)};
  const names=Object.keys(fields),signature=b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(names.map(k=>k+': '+fields[k]).join('\n')))));
  return {'x-date':date,'x-content-sha256':hash,'Content-Type':'application/json','Content-Length':fields['content-length'],Authorization:'Signature version="1",keyId="'+keyId+'",algorithm="rsa-sha256",headers="'+names.join(' ')+'",signature="'+signature+'"'};
}
export function ociTargets(env){
  if(!env.OCI_TARGETS_JSON)return [];
  const list=JSON.parse(env.OCI_TARGETS_JSON);
  if(!Array.isArray(list)||list.length>6)throw Error('Max 6 OCI targets');
  return list.map((t,i)=>{
    if(!/^([a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*-\d)$/.test(t.region)||typeof t.ad!=='string'||t.ad.length>100||!/^ocid1\.(compartment|tenancy)\.[\w.-]+$/.test(t.compartment)||!['VM.Standard.A1.Flex','VM.Standard.E2.1.Micro'].includes(t.shape))throw Error('Invalid OCI target');
    const shape={instanceShape:t.shape};
    if(t.shape==='VM.Standard.A1.Flex'){if(!Number.isInteger(t.ocpus)||t.ocpus<1||t.ocpus>4||!Number.isInteger(t.memory)||t.memory<1||t.memory>24)throw Error('Invalid OCI shape');shape.instanceShapeConfig={ocpus:t.ocpus,memoryInGBs:t.memory};}
    return {...t,index:i,shapeRequest:shape};
  });
}
export async function collectOCI(env,fetcher=fetch){
  if(env.OCI_ENABLED!=='1'||!env.OCI_PRIVATE_KEY)return null;
  const targets=ociTargets(env),out=[];
  for(const t of targets){
    const base={source:'oci',category:'cloud',id:'oci:'+t.index,title:t.region+' · '+t.shape,done:false};
    try{
      const url='https://iaas.'+t.region+'.oraclecloud.com/20160918/computeCapacityReports';
      const body=JSON.stringify({availabilityDomain:t.ad,compartmentId:t.compartment,shapeAvailabilities:[t.shapeRequest]});
      const r=await fetchJSON(fetcher,url,{method:'POST',headers:await signOCI(env,url,body),body});
      if(!Array.isArray(r.shapeAvailabilities)||!r.shapeAvailabilities.length)throw Error('No capacity response');
      const data=r.shapeAvailabilities.slice(0,12),available=data.some(v=>v.availabilityStatus==='AVAILABLE'&&Number(v.availableCount)>0);
      out.push({...base,available,detail:data.map(v=>clip(v.availabilityStatus,40)+' ('+clip(v.availableCount,12)+')').join(', ')});
    }catch(e){out.push({...base,healthy:false,detail:/^HTTP \d+$/.test(e.message)?e.message:'Błąd raportu OCI'});}
  }return out;
}
export async function encryptedBackup(data,key){
  if(typeof key!=='string'||key.length<32)throw Error('Ustaw niezależny klucz BACKUP_KEY (min. 32 znaki).');
  const body=JSON.stringify(data);if(enc.encode(body).length>3000000)throw Error('Kopia przekracza 3 MB.');
  return JSON.stringify({format:'lifecontrol-encrypted-v1',...(await seal(body,key))});
}
export async function restoreBackup(text,key){
  const parsed=JSON.parse(text);if(parsed.format!=='lifecontrol-encrypted-v1')throw Error('Nieznany format kopii.');
  return JSON.parse(await unseal(parsed,key));
}
export const backupStatus=env=>({drive:Boolean(env.BACKUP_DRIVE_REFRESH_TOKEN&&env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET),notion:Boolean(env.BACKUP_NOTION_TOKEN&&/^[a-f0-9-]{32,36}$/i.test(env.BACKUP_NOTION_PAGE_ID||''))});
export async function sendBackup(target,env,encrypted,name,fetcher=fetch){
  if(env.BACKUPS_ENABLED!=='1'||!backupStatus(env)[target])throw Error('Backup not configured');
  if(target==='drive'){
    const headers=await refreshGoogle(env,env.BACKUP_DRIVE_REFRESH_TOKEN,fetcher),boundary='lc_'+crypto.randomUUID().replaceAll('-','');
    const metadata={name,mimeType:'application/json'};if(env.BACKUP_DRIVE_FOLDER_ID)metadata.parents=[env.BACKUP_DRIVE_FOLDER_ID];
    const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+encrypted+'\r\n--'+boundary+'--\r\n';
    const r=await fetchJSON(fetcher,'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',{method:'POST',headers:{...headers,'Content-Type':'multipart/related; boundary='+boundary},body});if(!r.id)throw Error('Drive upload rejected');return {id:clip(r.id,150)};
  }
  const headers={Authorization:'Bearer '+env.BACKUP_NOTION_TOKEN,'Notion-Version':'2026-12-01'};
  const r=await fetchJSON(fetcher,'https://api.notion.com/v1/file_uploads',{method:'POST',headers:{...headers,...jsonHeaders},body:JSON.stringify({filename:name,content_type:'application/json'})});
  if(!/^[a-f0-9-]{36}$/i.test(r.id||''))throw Error('Notion upload missing ID');
  const form=new FormData();form.append('file',new Blob([encrypted],{type:'application/json'}),name);
  const uploaded=await fetchJSON(fetcher,'https://api.notion.com/v1/file_uploads/'+r.id+'/send',{method:'POST',headers,body:form});
  if(uploaded.status!=='uploaded')throw Error('Notion upload rejected');
  const block={object:'block',type:'file',file:{type:'file_upload',file_upload:{id:r.id},caption:[{type:'text',text:{content:name}}]}};
  const attached=await fetchJSON(fetcher,'https://api.notion.com/v1/blocks/'+env.BACKUP_NOTION_PAGE_ID+'/children',{method:'PATCH',headers:{...headers,...jsonHeaders},body:JSON.stringify({children:[block]})});
  if(!attached.results?.[0]?.id)throw Error('Notion attach rejected');return {id:clip(attached.results[0].id,150)};
}
export async function contentForAnalysis(record,env,fetcher=fetch){
  const headers=await refreshGoogle(env,env.GOOGLE_CONTENT_REFRESH_TOKEN,fetcher);
  const id=record.id.split(':').slice(1).join(':');if(!/^[A-Za-z0-9_-]{1,200}$/.test(id))throw Error('Invalid source ID');
  if(record.source==='mail'){
    const r=await fetchJSON(fetcher,'https://gmail.googleapis.com/gmail/v1/users/me/messages/'+id+'?format=full',{headers},500000);
    const parts=[r.payload,...(r.payload?.parts||[])].filter(Boolean);let plain=parts.find(p=>p.mimeType==='text/plain'&&p.body?.data)?.body?.data;
    for(const p of parts)if(!plain)plain=p.parts?.find(x=>x.mimeType==='text/plain'&&x.body?.data)?.body?.data;
    if(!plain)return null;return dec.decode(Uint8Array.from(atob(plain.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))).slice(0,5500);
  }
  if(record.source==='drive'&&record.detail?.startsWith('application/vnd.google-apps.document')){
    const res=await fetcher('https://www.googleapis.com/drive/v3/files/'+id+'/export?mimeType=text%2Fplain',{headers,redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!res.ok||!res.body)throw Error('Document export unavailable');
    const reader=res.body.getReader();let text='',size=0;try{while(size<24000){const {done,value}=await reader.read();if(done)break;size+=value.length;text+=dec.decode(value,{stream:true});}}finally{await reader.cancel().catch(()=>{});}return text.slice(0,5500);
  }return null;
}
export async function cloudflareUsage(env,fetcher=fetch,now=new Date()){
  if(!/^[a-f0-9]{32}$/i.test(env.CF_ACCOUNT_ID||'')||!env.CF_ANALYTICS_TOKEN)throw Error('Cloudflare analytics not configured');
  const start=now.toISOString().slice(0,10)+'T00:00:00.000Z',end=now.toISOString();
  const query='query AccountUsage($accountTag:string,$start:string,$end:string){viewer{accounts(filter:{accountTag:$accountTag}){workersInvocationsAdaptive(limit:1,filter:{datetime_geq:$start,datetime_leq:$end}){sum{requests errors subrequests}}}}}';
  const r=await fetchJSON(fetcher,'https://api.cloudflare.com/client/v4/graphql',{method:'POST',headers:{...jsonHeaders,Authorization:'Bearer '+env.CF_ANALYTICS_TOKEN},body:JSON.stringify({query,variables:{accountTag:env.CF_ACCOUNT_ID,start,end}})});
  if(r.errors?.length||!r.data?.viewer?.accounts?.length)throw Error('Cloudflare analytics unavailable');
  const result=r.data.viewer.accounts[0].workersInvocationsAdaptive;if(!Array.isArray(result))throw Error('Cloudflare dataset unavailable');
  const sums=result[0]?.sum||{requests:0,errors:0,subrequests:0};if(!['requests','errors','subrequests'].every(k=>Number.isFinite(sums[k])))throw Error('Invalid Cloudflare metrics');
  return {day:start.slice(0,10),at:end,requests:sums.requests,errors:sums.errors,subrequests:sums.subrequests,freeReference:100000};
}
