import {alerts,normalizeEntry,utcDay} from './advanced.mjs';
import {backupStatus,channelStatus,collectOCI,collectParcels,contentForAnalysis,encryptedBackup,parcelInput,sendBackup,sendNotice,cloudflareUsage} from './services.mjs';
const enc=new TextEncoder();
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const channels=['telegram','email','push'];
export function validateRule(input){
  const name=String(input?.name||'').trim().slice(0,100),trigger=input?.trigger,action=input?.action;
  if(!name||!['alert','parcel_ready','oci_available','keyword','local_tag'].includes(trigger)||!['task',...channels].includes(action))throw Error('Nieprawidłowa reguła.');
  const keyword=String(input.keyword||'').trim().slice(0,100);
  if(['keyword','local_tag'].includes(trigger)&&keyword.length<3)throw Error('Podaj słowo kluczowe lub tag (min. 3 znaki).');
  return {name,trigger,action,keyword,enabled:input.enabled===true};
}
export function ruleMatches(rule,records,statuses,now=Date.now()){
  if(!rule.enabled)return [];
  if(rule.trigger==='alert')return alerts(records,statuses,now).map(a=>({key:a.id.replace(/:\d{4}-\d{2}-\d{2}T[^:]+:[^:]+:[^:]+Z$/,''),title:a.title}));
  if(rule.trigger==='parcel_ready')return records.filter(r=>r.source==='parcels'&&r.parcelStatus==='ready_to_pickup').map(r=>({key:r.id+':ready',title:r.title}));
  if(rule.trigger==='oci_available')return records.filter(r=>r.source==='oci'&&r.available).map(r=>({key:r.id+':available',title:r.title}));
  if(rule.trigger==='local_tag')return records.filter(r=>r.source==='manual'&&!r.done&&!r.id.startsWith('manual:auto:')&&r.tags?.includes(rule.keyword.toLocaleLowerCase('pl'))).map(r=>({key:r.id,title:r.title}));
  return records.filter(r=>r.source!=='manual'&&r.title?.toLocaleLowerCase('pl').includes(rule.keyword.toLocaleLowerCase('pl'))).map(r=>({key:r.id,title:r.title}));
}
export class AutomationEngine{
  constructor(store){this.store=store;this.storage=store.storage;this.env=store.env;this.meterChain=Promise.resolve();this.active=false;}
  async meter(name,n=1){
    const result=this.meterChain.then(async()=>{
      const day=utcDay(),history=await this.storage.get('usage:days')||[],today=history.find(v=>v.day===day)||{day};
      today[name]=(today[name]||0)+n;await this.storage.put('usage:days',[today,...history.filter(v=>v.day!==day)].slice(0,31));
    });this.meterChain=result.catch(()=>{});return result;
  }
  fetcher(base=fetch){
    let count=0;return async(url,init)=>{if(++count>40)throw Error('Local subrequest budget');await this.meter('externalAttempts');return base(url,init);};
  }
  async log(kind,result,detail=''){
    const id='event:'+Date.now()+':'+crypto.randomUUID();
    await this.storage.put(id,{kind,result,detail:String(detail).slice(0,160),at:new Date().toISOString()});
    const items=await this.storage.list({prefix:'event:'});const keys=[...items.keys()].sort();for(const k of keys.slice(0,Math.max(0,keys.length-100)))await this.storage.delete(k);
  }
  async state(){
    return {rules:await this.storage.get('rules')||[],parcels:await this.storage.get('parcels')||[],channels:channelStatus(this.env),backups:backupStatus(this.env),
      flags:{notifications:this.env.NOTIFICATIONS_ENABLED==='1',backups:this.env.BACKUPS_ENABLED==='1',parcels:this.env.PARCELS_ENABLED==='1',dhl:!!this.env.DHL_API_KEY,oci:this.env.OCI_ENABLED==='1',autoAI:this.autoAIConfigured(),cfAnalytics:!!this.env.CF_ANALYTICS_TOKEN&&!!this.env.CF_ACCOUNT_ID},usage:await this.storage.get('usage:days')||[],cloudflare:await this.storage.get('usage:cloudflare')||null,events:[...(await this.storage.list({prefix:'event:'})).values()].sort((a,b)=>b.at.localeCompare(a.at)),analyses:[...(await this.storage.list({prefix:'analysis:'})).values()].sort((a,b)=>b.at.localeCompare(a.at))};
  }
  autoAIConfigured(){return this.env.AUTO_AI_ENABLED==='1'&&this.env.AI_ENABLED==='1'&&!!this.env.AI&&!!this.env.GOOGLE_CONTENT_REFRESH_TOKEN&&String(this.env.AUTO_AI_KEYWORDS||'').split(',').some(k=>k.trim().length>=3);}
  async saveRule(input){
    return this.store.serialize(async()=>{const rules=await this.storage.get('rules')||[],r=validateRule(input),old=rules.find(x=>x.id===input.id);if(!old&&rules.length>=20)throw Error('Limit 20 reguł.');if(input.id&&!old)throw Error('Nie znaleziono reguły.');
      if(channels.includes(r.action)&&r.enabled&&(this.env.NOTIFICATIONS_ENABLED!=='1'||!channelStatus(this.env)[r.action]||input.consent!==true))throw Error('Wymagana konfiguracja kanału i zgoda na wysyłkę.');
      const result={...r,id:old?.id||crypto.randomUUID()};await this.storage.put('rules',[...rules.filter(x=>x.id!==result.id),result]);return result;});
  }
  async removeRule(id){return this.store.serialize(async()=>{await this.storage.put('rules',(await this.storage.get('rules')||[]).filter(r=>r.id!==id));});}
  async addParcel(input){
    if(this.env.PARCELS_ENABLED!=='1'||input?.consent!==true)throw Error('Włącz przesyłki i potwierdź udostępnienie numeru przewoźnikowi.');
    return this.store.serialize(async()=>{const items=await this.storage.get('parcels')||[],p=parcelInput(input);if(p.carrier==='dhl'&&!this.env.DHL_API_KEY)throw Error('Brak klucza DHL API.');if(items.some(x=>x.number===p.number&&x.carrier===p.carrier))throw Error('Numer już obserwowany.');if(items.length>=8)throw Error('Limit 8 przesyłek.');const result={...p,id:crypto.randomUUID()};await this.storage.put('parcels',[...items,result]);return result;});
  }
  async removeParcel(id){return this.store.serialize(async()=>{await this.storage.put('parcels',(await this.storage.get('parcels')||[]).filter(r=>r.id!==id));const rows=await this.storage.get('source:parcels')||[];await this.storage.put('source:parcels',rows.filter(r=>r.id!=='parcels:'+id));});}
  async collect(source,fetcher){if(source==='parcels')return collectParcels(await this.storage.get('parcels')||[],this.env,fetcher);if(source==='oci')return collectOCI(this.env,fetcher);return null;}
  async reserveNotice(channel){
    return this.store.serialize(async()=>{const q=await this.storage.get('notify:quota')||{},day=utcDay(),count=q.day===day?q.count:0;if(count>=6)throw Error('Limit 6 powiadomień dziennie.');await this.storage.put('notify:quota',{day,count:count+1});});
  }
  async notify(channel,fetcher,reserved=false){
    if(!reserved)await this.reserveNotice(channel);await this.meter('notificationAttempts');await sendNotice(channel,this.env,fetcher);await this.log('notification','sent',channel);
  }
  async runRules(fetcher){
    const rules=await this.storage.get('rules')||[];if(!rules.some(r=>r.enabled))return {processed:0};
    const records=await this.store.all(),statuses=await this.store.statuses();let processed=0;
    for(const rule of rules){
      for(const match of ruleMatches(rule,records,statuses).slice(0,10)){
        if(processed>=3)return {processed};
        const key=await hash(rule.id+':'+match.key),seen=await this.storage.get('rule:seen')||[];
        if(seen.includes(key))continue;
        if(rule.action!=='task'){
          if(this.env.NOTIFICATIONS_ENABLED!=='1'||!channelStatus(this.env)[rule.action])continue;
          try{await this.reserveNotice(rule.action);}catch{continue;}
        }
        // Reserve before performing external actions; ambiguous failures will not resend automatically.
        await this.storage.put('rule:seen',[key,...seen].slice(0,1000));processed++;
        try{
          if(rule.action==='task'){
            await this.store.serialize(async()=>{const id='manual:auto:'+key;if(await this.storage.get(id))return;if((await this.store.manual()).length>=1000)throw Error('Limit wpisów');await this.storage.put(id,{...normalizeEntry({category:'tasks',title:('Sprawdź: '+match.title).slice(0,240),detail:'Utworzono przez regułę '+rule.name,priority:'high'}),id});});
          }else await this.notify(rule.action,fetcher,true);
          await this.log('rule','ok',rule.name);
        }catch{await this.log('rule','failed',rule.name);}
      }
    }return {processed};
  }
  async backup(target,fetcher,manual=false){
    if(!['drive','notion'].includes(target)||this.env.BACKUPS_ENABLED!=='1'||!backupStatus(this.env)[target])throw Error('Kopia nie jest skonfigurowana.');
    const day=utcDay(),key='backup:last:'+target;
    const previous=await this.storage.get(key);if(previous?.day===day)return {status:previous.status,already:true};
    // At most one attempted upload per target per UTC day. No duplicate retries on unknown result.
    await this.storage.put(key,{day,status:'attempted'});
    try{
      const data={version:'0.4.0',createdAt:new Date().toISOString(),records:await this.store.manual(),forms:await this.store.workspace.forms(),settings:await this.store.workspace.settings(),timeline:[...(await this.storage.list({prefix:'workspace:event:'})).values()],sources:[...(await this.storage.list({prefix:'source:'})).values()].flat(),archive:[...(await this.storage.list({prefix:'archive:'})).values()].flat(),rules:await this.storage.get('rules')||[],parcels:await this.storage.get('parcels')||[],reports:await this.storage.get('reports')||[],analyses:[...(await this.storage.list({prefix:'analysis:'})).values()]};
      const encrypted=await encryptedBackup(data,this.env.BACKUP_KEY),name='lifecontrol-'+day+'.encrypted.json';
      await this.meter('backupAttempts');const result=await sendBackup(target,this.env,encrypted,name,fetcher);
      await this.storage.put(key,{day,status:'uploaded'});await this.log('backup','uploaded',target);return {status:'uploaded',id:result.id};
    }catch{await this.storage.put(key,{day,status:'failed'});await this.log('backup','failed',target);return {status:'failed'};}
  }
  async autoAnalyze(fetcher){
    if(!this.autoAIConfigured())return {status:'disabled'};
    const keywords=String(this.env.AUTO_AI_KEYWORDS).split(',').map(k=>k.trim().toLocaleLowerCase('pl')).filter(k=>k.length>=3).slice(0,20);
    const rows=(await this.store.all()).filter(r=>['mail','drive'].includes(r.source)&&keywords.some(k=>r.title.toLocaleLowerCase('pl').includes(k))&&(r.source!=='drive'||r.detail?.startsWith('application/vnd.google-apps.document')));
    const quota=await this.storage.get('autoai:quota');if(quota?.day===utcDay()&&quota.count>=2)return {status:'limit'};
    for(const r of rows){
      const key='analysis:'+await hash(r.id+':'+r.title+':'+(r.source==='drive'?r.detail:''));if(await this.storage.get(key))continue;
      await this.storage.put('autoai:quota',{day:utcDay(),count:quota?.day===utcDay()?quota.count+1:1});
      try{
        const content=await contentForAnalysis(r,this.env,fetcher);if(!content?.trim())throw Error('No plain text');
        const result=await this.store.ai({task:'summary',text:content,consent:true});
        await this.storage.put(key,{id:key,title:r.title,source:r.source,summary:result.text.slice(0,4000),at:new Date().toISOString(),reviewed:false});
        const saved=[...(await this.storage.list({prefix:'analysis:'})).values()].sort((a,b)=>b.at.localeCompare(a.at));for(const old of saved.slice(50))await this.storage.delete(old.id);
        await this.log('analysis','ok',r.source);return {status:'ok'};
      }catch{await this.log('analysis','failed',r.source);return {status:'failed'};}
    }return {status:'no-match'};
  }
  async review(id){if(typeof id!=='string'||!/^analysis:[a-f0-9]{64}$/.test(id))throw Error('Nieprawidłowy identyfikator.');const r=await this.storage.get(id);if(!r)throw Error('Brak analizy.');await this.storage.put(id,{...r,reviewed:true});}
  async run(job='rules'){
    if(this.active)return {status:'busy'};this.active=true;
    try{const fetcher=this.fetcher();if(job==='rules')return await this.runRules(fetcher);if(job==='analysis')return await this.autoAnalyze(fetcher);if(job==='drive'||job==='notion')return await this.backup(job,fetcher);if(job==='cloudflare'){try{const r=await cloudflareUsage(this.env,fetcher);await this.storage.put('usage:cloudflare',r);return {status:'ok'};}catch{throw Error('Nie udało się odczytać metryk Cloudflare.');}}if(channels.includes(job)){await this.notify(job,fetcher);return {status:'sent'};}throw Error('Nieznane działanie.');}
    finally{this.active=false;}
  }
}
