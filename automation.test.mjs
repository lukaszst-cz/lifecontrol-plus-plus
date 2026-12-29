import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{LifeStore} from './worker.mjs';
import {validateRule,ruleMatches} from './automation.mjs';
import {collectOCI,signOCI,collectParcels,sendNotice,encryptedBackup,restoreBackup,sendBackup,contentForAnalysis,cloudflareUsage} from './services.mjs';
import {client,html} from './panel-v3.mjs';
import {collect} from './connectors.mjs';
const token='t'.repeat(48);
function fixture(extra={}){
  const map=new Map(),storage={async get(k){return structuredClone(map.get(k))},async put(k,v){map.set(k,structuredClone(v))},async delete(k){map.delete(k)},async list({prefix}){return new Map([...map].filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v)]))}};
  const env={ADMIN_TOKEN:token,...extra},store=new LifeStore({storage},env);
  env.STORE={idFromName:n=>n,get:()=>({fetch:r=>store.fetch(r)})};
  const call=(path,body,auth=true)=>worker.fetch(new Request('https://life.example'+path,{method:body===undefined?'GET':'POST',headers:auth?{Authorization:'Bearer '+token}:{},body:body===undefined?undefined:JSON.stringify(body)}),env);
  return {storage,store,env,call};
}
test('rules must contain valid criteria and never execute arbitrary code',()=>{
  assert.throws(()=>validateRule({name:'x',trigger:'keyword',keyword:'a',action:'task'}));
  assert.throws(()=>validateRule({name:'x',trigger:'alert',action:'shell'}));
  const rule=validateRule({name:'Parcel',trigger:'parcel_ready',action:'task',enabled:true});
  assert.equal(ruleMatches(rule,[{source:'parcels',parcelStatus:'ready_to_pickup',id:'p',title:'Parcel'}],[]).length,1);
});
test('rule execution creates local task once and honors owner auth',async()=>{
  const {call,storage}=fixture();
  await storage.put('source:parcels',[{id:'p',source:'parcels',title:'Parcel',parcelStatus:'ready_to_pickup'}]);
  assert.equal((await call('/api/automation',undefined,false)).status,401);
  assert.equal((await call('/api/rules',{name:'Parcel',trigger:'parcel_ready',action:'task',enabled:true})).status,200);
  assert.equal((await (await call('/api/automation/run',{job:'rules',consent:true})).json()).processed,1);
  assert.equal((await (await call('/api/automation/run',{job:'rules',consent:true})).json()).processed,0);
  const rows=(await (await call('/api/export')).json()).records;assert.equal(rows.length,1);assert.match(rows[0].title,/Parcel/);
});
test('external notification rule requires configuration and consent',async()=>{
  const {call}=fixture({NOTIFICATIONS_ENABLED:'1',TELEGRAM_BOT_TOKEN:'123:example',TELEGRAM_CHAT_ID:'123'});
  const r={name:'N',trigger:'alert',action:'telegram',enabled:true};
  assert.equal((await call('/api/rules',r)).status,400);
  assert.equal((await call('/api/rules',{...r,consent:true})).status,200);
  assert.equal((await call('/api/automation/run',{job:'telegram'})).status,400);
});
test('all three notification channel adapters send generic messages',async()=>{
  const env={NOTIFICATIONS_ENABLED:'1',TELEGRAM_BOT_TOKEN:'123:example',TELEGRAM_CHAT_ID:'123',BREVO_API_KEY:'fake',NOTIFY_EMAIL_FROM:'a@example.org',NOTIFY_EMAIL_TO:'b@example.org',NTFY_TOKEN:'fake',NTFY_TOPIC:'private_example_topic_123'};
  const calls=[];const fake=async(url,init)=>{calls.push({url,init});return Response.json(url.includes('telegram')?{ok:true}:url.includes('brevo')?{messageId:'m'}:{id:'n'});};
  for(const c of ['telegram','email','push'])await sendNotice(c,env,fake);
  assert.equal(calls.length,3);assert.match(calls[0].url,/sendMessage/);assert.match(calls[1].url,/smtp\/email/);assert.equal(calls[2].init.headers['X-Cache'],'no');assert.ok(calls.every(c=>c.init.body.includes('LifeControl++')));
  await assert.rejects(sendNotice('telegram',{},fake));
});
test('notification daily cap reserves attempts, even if delivery unknown',async()=>{
  const {store}=fixture();for(let i=0;i<6;i++)await store.automation.reserveNotice('telegram');await assert.rejects(store.automation.reserveNotice('telegram'));
});
test('encrypted backup roundtrip, large payload, wrong key rejection',async()=>{
  const data={records:[{title:'Secret',detail:'x'.repeat(200000)}]},key='k'.repeat(48),cipher=await encryptedBackup(data,key);
  assert.ok(!cipher.includes('Secret'));assert.deepEqual(await restoreBackup(cipher,key),data);await assert.rejects(restoreBackup(cipher,'z'.repeat(48)));
});
test('Drive and Notion backup adapters send encrypted copies, no plain records',async()=>{
  const env={BACKUPS_ENABLED:'1',GOOGLE_CLIENT_ID:'g',GOOGLE_CLIENT_SECRET:'s',BACKUP_DRIVE_REFRESH_TOKEN:'r',BACKUP_NOTION_TOKEN:'n',BACKUP_NOTION_PAGE_ID:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'},uid='11111111-1111-1111-1111-111111111111',cipher=await encryptedBackup({records:[{title:'private data'}]},'k'.repeat(48)),calls=[];
  const fake=async(url,init)=>{calls.push({url,init});if(url.includes('oauth2'))return Response.json({access_token:'access'});if(url.includes('/upload/drive/'))return Response.json({id:'drive-id'});if(url.endsWith('/file_uploads'))return Response.json({id:uid});if(url.endsWith('/send'))return Response.json({status:'uploaded'});return Response.json({results:[{id:'notion-block'}]});};
  assert.equal((await sendBackup('drive',env,cipher,'backup.json',fake)).id,'drive-id');
  assert.equal((await sendBackup('notion',env,cipher,'backup.json',fake)).id,'notion-block');
  const drive=calls.find(c=>c.url.includes('/upload/drive/'));assert.ok(drive.init.body.includes(cipher));assert.ok(!drive.init.body.includes('private data'));const form=calls.find(c=>c.url.endsWith('/send')).init.body;assert.equal(await form.get('file').text(),cipher);
});
test('one attempted backup per day per destination',async()=>{
  const {store}=fixture({BACKUPS_ENABLED:'1',BACKUP_KEY:'k'.repeat(48),BACKUP_DRIVE_REFRESH_TOKEN:'r',GOOGLE_CLIENT_ID:'c',GOOGLE_CLIENT_SECRET:'s'});
  let requests=0;const fake=async(url)=>{requests++;return Response.json(url.includes('oauth2')?{access_token:'a'}:{id:'file'});};
  assert.equal((await store.automation.backup('drive',fake)).status,'uploaded');assert.equal((await store.automation.backup('drive',fake)).already,true);assert.equal(requests,2);
});
test('parcel tracking validates and uses only carrier endpoint',async()=>{
  const {call}=fixture({PARCELS_ENABLED:'1'});
  const p={number:'123456789012345678901234',title:'Parcel'};assert.equal((await call('/api/parcels',p)).status,400);
  const item=await (await call('/api/parcels',{...p,consent:true})).json();
  const rows=await collectParcels([item],{PARCELS_ENABLED:'1'},async(url)=>{assert.match(url,/^https:\/\/api-shipx-pl\.easypack24\.net\/v1\/tracking\/123/);return Response.json({status:'ready_to_pickup',custom_attributes:{private:'discard'}});});
  assert.equal(rows[0].parcelStatus,'ready_to_pickup');assert.ok(!JSON.stringify(rows).includes('private'));
  await call('/api/parcels/delete',{id:item.id});assert.equal((await (await call('/api/automation')).json()).parcels.length,0);
});
test('OCI signs exact read-only capacity report and returns status',async()=>{
  const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const pkcs8=new Uint8Array(await crypto.subtle.exportKey('pkcs8',pair.privateKey)),pem='-----BEGIN PRIVATE KEY-----\n'+btoa(String.fromCharCode(...pkcs8))+'\n-----END PRIVATE KEY-----';
  const env={OCI_ENABLED:'1',OCI_PRIVATE_KEY:pem,OCI_TENANCY:'ocid1.tenancy.oc1..test',OCI_USER:'ocid1.user.oc1..test',OCI_FINGERPRINT:'11:22:33:44:55:66:77:88:99:aa:bb:cc:dd:ee:ff:00',OCI_TARGETS_JSON:JSON.stringify([{region:'eu-frankfurt-1',ad:'AD-1',compartment:'ocid1.compartment.oc1..test',shape:'VM.Standard.A1.Flex',ocpus:2,memory:12}])};
  const rows=await collectOCI(env,async(url,init)=>{assert.match(url,/\/20160918\/computeCapacityReports$/);assert.match(init.headers.Authorization,/Signature version="1"/);const body=JSON.parse(init.body);assert.deepEqual(body.shapeAvailabilities[0].instanceShapeConfig,{ocpus:2,memoryInGBs:12});const signature=init.headers.Authorization.match(/signature="([^"]+)"/)[1],h=init.headers;
    const signing=['(request-target): post '+new URL(url).pathname,'host: '+new URL(url).host,'x-date: '+h['x-date'],'x-content-sha256: '+h['x-content-sha256'],'content-type: application/json','content-length: '+h['Content-Length']].join('\n');
    assert.equal(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pair.publicKey,Uint8Array.from(atob(signature),c=>c.charCodeAt(0)),new TextEncoder().encode(signing)),true);
    return Response.json({shapeAvailabilities:[{availabilityStatus:'AVAILABLE',availableCount:1}]});});
  assert.equal(rows[0].available,true);
});
test('DHL tracking requires a key and uses fixed endpoint',async()=>{
  const {call}=fixture({PARCELS_ENABLED:'1',DHL_API_KEY:'fake'});
  const p=await (await call('/api/parcels',{title:'DHL',carrier:'dhl',number:'1234567890',consent:true})).json();
  const rows=await collectParcels([p],{PARCELS_ENABLED:'1',DHL_API_KEY:'fake'},async(url,init)=>{assert.match(url,/^https:\/\/api-eu\.dhl\.com\/track\/shipments\?trackingNumber=1234567890$/);assert.equal(init.headers['DHL-API-Key'],'fake');return Response.json({shipments:[{status:{statusCode:'delivered'},destination:{address:'ignore'}}]});});
  assert.equal(rows[0].done,true);assert.ok(!JSON.stringify(rows).includes('ignore'));
});
test('content analysis reads text only, not attachment or HTML',async()=>{
  const env={GOOGLE_CLIENT_ID:'g',GOOGLE_CLIENT_SECRET:'s',GOOGLE_CONTENT_REFRESH_TOKEN:'t'},plain=btoa('Hello world');
  const fake=async(url)=>url.includes('oauth2')?Response.json({access_token:'token'}):Response.json({payload:{mimeType:'multipart/mixed',parts:[{mimeType:'text/html',body:{data:btoa('<html>bad</html>')}},{mimeType:'text/plain',body:{data:plain}}]}});
  assert.equal(await contentForAnalysis({source:'mail',id:'mail:abc'},env,fake),'Hello world');
});
test('automatic analysis needs an explicit switch and keywords',async()=>{
  const {store}=fixture({AI_ENABLED:'1',AI:{run:async()=>({response:'summary'})},GOOGLE_CONTENT_REFRESH_TOKEN:'token',AUTO_AI_KEYWORDS:'invoice'});
  assert.equal((await store.automation.autoAnalyze(async()=>{throw Error('must not fetch')})).status,'disabled');
});
test('enabled automatic analysis creates one review record with no source body persisted',async()=>{
  const {store,storage}=fixture({AUTO_AI_ENABLED:'1',AI_ENABLED:'1',AI:{run:async(model,payload)=>{assert.match(payload.messages[1].content,/Source body/);return {response:'Review summary'};}},GOOGLE_CLIENT_ID:'g',GOOGLE_CLIENT_SECRET:'s',GOOGLE_CONTENT_REFRESH_TOKEN:'token',AUTO_AI_KEYWORDS:'invoice'});
  await storage.put('source:mail',[{source:'mail',id:'mail:abc',title:'Invoice 2026',detail:'metadata'}]);
  const fake=async(url)=>url.includes('oauth2')?Response.json({access_token:'token'}):Response.json({payload:{mimeType:'text/plain',body:{data:btoa('Source body')}}});
  assert.equal((await store.automation.autoAnalyze(fake)).status,'ok');
  assert.equal((await store.automation.autoAnalyze(fake)).status,'no-match');
  const state=await store.automation.state();assert.equal(state.analyses.length,1);assert.equal(state.analyses[0].summary,'Review summary');assert.ok(!JSON.stringify(state.analyses).includes('Source body'));
  await store.automation.review(state.analyses[0].id);assert.equal((await store.automation.state()).analyses[0].reviewed,true);
});
test('app service bindings validate summary and limit categories',async()=>{
  const rows=await collect('aktywnik',{AKTYWNIK_SUMMARY_TOKEN:'fake',AKTYWNIK:{fetch:async(url,init)=>{if(url.endsWith('/healthz'))return Response.json({ok:true,version:'1'});assert.equal(init.headers.Authorization,'Bearer fake');return Response.json({records:[{id:'one',title:'School',category:'school',done:false},{id:'bad',title:'Bad',category:'invalid'}]});}}});
  assert.equal(rows.length,2);assert.equal(rows[1].category,'school');
});
test('Cloudflare account metrics are read-only and use fixed GraphQL',async()=>{
  const r=await cloudflareUsage({CF_ACCOUNT_ID:'a'.repeat(32),CF_ANALYTICS_TOKEN:'fake'},async(url,init)=>{assert.equal(url,'https://api.cloudflare.com/client/v4/graphql');assert.match(JSON.parse(init.body).query,/sum\{requests errors subrequests\}/);return Response.json({data:{viewer:{accounts:[{workersInvocationsAdaptive:[{sum:{requests:500,errors:1,subrequests:30}}]}]}}});});
  assert.equal(r.requests,500);assert.equal(r.freeReference,100000);
});
test('new private panel has real navigation and valid client syntax',()=>{
  assert.doesNotThrow(()=>new Function(client));assert.match(html,/data-view="automation"/);assert.match(html,/data-view="serviceUsage"/);assert.match(client,/api\('rules'/);
});
