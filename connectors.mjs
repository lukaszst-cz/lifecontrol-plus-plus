import {collectMonitors} from './monitors.mjs';
const cut=(s,n=240)=>String(s||'').slice(0,n);
const record=(source,id,title,detail='',due=null)=>({source,id:source+':'+id,title:cut(title),detail:cut(detail,500),due,category:null,done:false});
async function request(fetcher,url,init={}){
  const response=await fetcher(url,{...init,signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!response.ok)throw Error('HTTP '+response.status);
  return response;
}
const json=async(...args)=>(await request(...args)).json();
async function google(env,fetcher){
  if(!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET||!env.GOOGLE_REFRESH_TOKEN)return null;
  const result=await json(fetcher,'https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,refresh_token:env.GOOGLE_REFRESH_TOKEN,grant_type:'refresh_token'})});
  if(!result.access_token)throw Error('Brak tokenu Google');
  return {Authorization:'Bearer '+result.access_token};
}
export const sources=['domos','webcontrol','mail','drive','calendar','notion','github','prices','health','aktywnik','parcels','oci'];
export async function collect(source,env,fetcher=fetch){
  let list=[];
  if(source==='prices'||source==='health')return collectMonitors(source,env,fetcher);
  if(source==='domos'||source==='aktywnik'){
    const binding=source==='domos'?env.DOMOS:env.AKTYWNIK, name=source==='domos'?'DomOS++':'Aktywnik++';
    if(!binding)return null;
    const r=await json(binding.fetch.bind(binding),'https://'+source+'.internal/healthz');
    if(!r.ok)throw Error('Nieprawidłowa odpowiedź aplikacji');
    const records=[record(source,'health',name+' działa','Wersja '+cut(r.version))];
    const token=source==='domos'?env.DOMOS_SUMMARY_TOKEN:env.AKTYWNIK_SUMMARY_TOKEN;
    if(token){
      const summary=await json(binding.fetch.bind(binding),'https://'+source+'.internal/api/lifecontrol/summary',{headers:{Authorization:'Bearer '+token}});
      if(!Array.isArray(summary.records))throw Error('Nieprawidłowy format podsumowania');
      const allowed=['kitchen','medicine','car','home','finance','school','planner','tasks'];
      for(const row of summary.records.slice(0,20)){
        if(!row||typeof row.id!=='string'||!row.title||!allowed.includes(row.category))continue;
        const due=row.due&&Number.isFinite(Date.parse(row.due))?new Date(row.due).toISOString():null;
        records.push({...record(source,'summary:'+cut(row.id,120),row.title,row.detail,due),category:row.category,done:row.done===true});
      }
    }
    return records;
  }
  if(source==='webcontrol'){
    if(!env.WEBCONTROL||!env.WEBCONTROL_API_TOKEN)return null;
    await json(env.WEBCONTROL.fetch.bind(env.WEBCONTROL),'https://webcontrol.internal/api/domos/summary',{headers:{Authorization:'Bearer '+env.WEBCONTROL_API_TOKEN}});
    return [record(source,'health','WebControl odpowiada','Autoryzowany endpoint podsumowania')];
  }
  if(['mail','drive','calendar'].includes(source)){
    const headers=await google(env,fetcher);if(!headers)return null;
    if(source==='mail'){
      const result=await json(fetcher,'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=8&q=in%3Ainbox%20newer_than%3A14d',{headers});
      for(const m of result.messages||[]){
        const r=await json(fetcher,'https://gmail.googleapis.com/gmail/v1/users/me/messages/'+encodeURIComponent(m.id)+'?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date',{headers});
        const get=k=>r.payload?.headers?.find(h=>h.name.toLowerCase()===k)?.value;
        list.push(record(source,m.id,get('subject')||'(bez tematu)',get('from')));
      }
    }else if(source==='drive'){
      const params=new URLSearchParams({pageSize:'50',q:'trashed = false',orderBy:'modifiedTime desc',fields:'files(id,name,mimeType,modifiedTime)'});
      const r=await json(fetcher,'https://www.googleapis.com/drive/v3/files?'+params,{headers});
      list=(r.files||[]).map(f=>record(source,f.id,f.name,f.mimeType+' · '+f.modifiedTime));
    }else{
      const params=new URLSearchParams({maxResults:'50',singleEvents:'true',orderBy:'startTime',timeMin:new Date().toISOString(),timeMax:new Date(Date.now()+14*86400000).toISOString()});
      const r=await json(fetcher,'https://www.googleapis.com/calendar/v3/calendars/primary/events?'+params,{headers});
      list=(r.items||[]).map(f=>record(source,f.id,f.summary||'(bez tytułu)',f.location,f.start?.dateTime||f.start?.date));
    }
  }else if(source==='notion'){
    if(!env.NOTION_TOKEN)return null;
    const r=await json(fetcher,'https://api.notion.com/v1/search',{method:'POST',headers:{Authorization:'Bearer '+env.NOTION_TOKEN,'Notion-Version':'2022-06-28','Content-Type':'application/json'},body:JSON.stringify({page_size:50,sort:{direction:'descending',timestamp:'last_edited_time'}})});
    list=(r.results||[]).map(p=>{const title=p.title||Object.values(p.properties||{}).find(x=>x.type==='title')?.title||[];return record(source,p.id,title.map(x=>x.plain_text||x.text?.content||'').join('')||'(bez tytułu)',p.object);});
  }else if(source==='github'){
    if(!env.GITHUB_TOKEN)return null;
    const r=await json(fetcher,'https://api.github.com/user/repos?per_page=50&sort=updated',{headers:{Authorization:'Bearer '+env.GITHUB_TOKEN,'User-Agent':'LifeControl','Accept':'application/vnd.github+json'}});
    list=r.map(p=>record(source,p.id,p.full_name,p.pushed_at));
  }else throw Error('Nieznane źródło');
  return list;
}
