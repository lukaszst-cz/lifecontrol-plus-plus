import {modules,selectRecords,classify,validateManual} from './modules.mjs';
import {collect,sources} from './connectors.mjs';
import {html,client,css} from './ui.mjs';
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const asset=(data,type)=>new Response(data,{headers:{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; manifest-src 'self'; img-src 'self'; frame-ancestors 'none'"}});
async function digest(s){return new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));}
export async function authorized(req,env){
  if(typeof env.ADMIN_TOKEN!=='string'||env.ADMIN_TOKEN.length<32)return false;
  const [a,b]=await Promise.all([digest(req.headers.get('Authorization')||''),digest('Bearer '+env.ADMIN_TOKEN)]);
  let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
async function read(req){
  const t=await req.text();if(t.length>10000)throw Error('Za duże żądanie.');
  return JSON.parse(t);
}
export class LifeStore{
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.busy=new Set();}
  async sync(source){
    if(!sources.includes(source))return {status:'error',message:'Nieznane źródło'};
    if(this.busy.has(source))return {status:'busy'};
    this.busy.add(source);
    try{
      const records=await collect(source,this.env);
      const status={source,status:records===null?'unconfigured':'ok',at:new Date().toISOString(),count:records?.length??0};
      if(records!==null)await this.ctx.storage.put('source:'+source,records);
      await this.ctx.storage.put('status:'+source,status);return status;
    }catch(e){
      const status={source,status:'error',at:new Date().toISOString(),message:/^HTTP \d+$/.test(e.message)?e.message:'Błąd połączenia lub odpowiedzi'};
      await this.ctx.storage.put('status:'+source,status);return status;
    }finally{this.busy.delete(source);}
  }
  async all(){
    const values=await this.ctx.storage.list({prefix:'source:'});
    const manual=await this.ctx.storage.list({prefix:'manual:'});
    return [...Array.from(values.values()).flat(),...manual.values()];
  }
  async fetch(req){
    const path=new URL(req.url).pathname;
    try{
      if(path==='/internal/sync'&&req.method==='POST')return response(await this.sync((await read(req)).source));
      if(path==='/api/dashboard'&&req.method==='GET'){
        const records=await this.all(),statuses=await this.ctx.storage.list({prefix:'status:'});
        return response({modules:modules.map(m=>({...m,count:selectRecords(m.id,records).filter(r=>!r.done).length})),records:records.map(r=>({...r,label:classify(r)})),sources:sources.map(s=>statuses.get('status:'+s)||{source:s,status:'not-run'})});
      }
      if(path==='/api/sync'&&req.method==='POST'){
        const result=await this.sync((await read(req)).source);return response(result,result.status==='error'?502:200);
      }
      if(path==='/api/tasks'&&req.method==='POST'){
        const r={...validateManual(await read(req)),id:'manual:'+crypto.randomUUID()};
        const existing=await this.ctx.storage.list({prefix:'manual:',limit:1000});
        if(existing.size>=1000)return response({error:'Limit 1000 wpisów.'},409);
        await this.ctx.storage.put(r.id,r);return response(r,201);
      }
      if(path==='/api/complete'&&req.method==='POST'){
        const {id,done}=await read(req);if(typeof id!=='string'||!id.startsWith('manual:')||typeof done!=='boolean')return response({error:'Nieprawidłowy wpis'},400);
        const r=await this.ctx.storage.get(id);if(!r)return response({error:'Brak wpisu'},404);
        r.done=done;await this.ctx.storage.put(id,r);return response(r);
      }
      return response({error:'Nie znaleziono'},404);
    }catch(e){return response({error:e instanceof SyntaxError?'Nieprawidłowe dane JSON':e.message},400);}
  }
}
export default {
  async fetch(req,env){
    const path=new URL(req.url).pathname;
    if(path==='/healthz')return response({ok:true,version:'0.1.0'});
    if(req.method==='GET'&&path==='/')return asset(html,'text/html; charset=utf-8');
    if(req.method==='GET'&&path==='/app.js')return asset(client,'text/javascript; charset=utf-8');
    if(req.method==='GET'&&path==='/style.css')return asset(css,'text/css; charset=utf-8');
    if(req.method==='GET'&&path==='/manifest.json')return asset(JSON.stringify({name:'LifeControl++',short_name:'LifeControl',start_url:'/',display:'standalone',background_color:'#f6f7f3',theme_color:'#173b31'}),'application/manifest+json');
    if(!path.startsWith('/api/'))return response({error:'Nie znaleziono'},404);
    if(!await authorized(req,env))return response({error:'Brak dostępu'},401);
    return env.STORE.get(env.STORE.idFromName('owner')).fetch(req);
  },
  async scheduled(event,env,ctx){
    const hour=Math.floor(event.scheduledTime/3600000);
    const source=sources[hour%sources.length];
    ctx.waitUntil(env.STORE.get(env.STORE.idFromName('owner')).fetch('https://internal/internal/sync',{method:'POST',body:JSON.stringify({source})}));
  }
};
