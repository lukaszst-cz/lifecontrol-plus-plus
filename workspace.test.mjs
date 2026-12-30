import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{LifeStore} from './worker.mjs';
import {templates,normalizeLocal,validateForm,validateSettings,overview,priorityList,calendarRecords,dayKey,habitStats,findRecords} from './workspace.mjs';
import {manifest,serviceWorker,iconBytes} from './pwa.mjs';
import {html,client} from './panel-v4.mjs';
import {ruleMatches,validateRule} from './automation.mjs';
import {alerts} from './advanced.mjs';
const token='z'.repeat(48);
function fixture(){
  const map=new Map(),storage={async get(k){return structuredClone(map.get(k))},async put(k,v){map.set(k,structuredClone(v))},async delete(k){map.delete(k)},async list({prefix}){return new Map([...map].filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v)]))}};
  const env={ADMIN_TOKEN:token},store=new LifeStore({storage},env);env.STORE={idFromName:n=>n,get:()=>({fetch:r=>store.fetch(r)})};
  const call=(path,body,auth=true)=>worker.fetch(new Request('https://life.example'+path,{method:body===undefined?'GET':'POST',headers:auth?{Authorization:'Bearer '+token}:{},body:body===undefined?undefined:JSON.stringify(body)}),env);
  return {store,storage,call};
}
const item=(category,title,fields={},rest={})=>({...normalizeLocal({category,title,fields,...rest}),id:'manual:'+crypto.randomUUID()});
test('all twelve local templates accept their own validated fields',()=>{
  assert.equal(Object.keys(templates).length,12);
  assert.throws(()=>normalizeLocal({category:'goal',title:'G',fields:{progress:101}}));
  assert.throws(()=>normalizeLocal({category:'warranty',title:'W',fields:{returnDate:'2026-02-31'}}));
  assert.throws(()=>normalizeLocal({category:'decision',title:'D',fields:{risk:0}}));
  assert.equal(normalizeLocal({category:'family',title:'F',fields:{person:'A',kind:'szkoła'}}).fields.person,'A');
});
test('custom form has typed fields and rejects schema collisions',()=>{
  const f=validateForm({name:'Rzeczy',fields:[{key:'field_name',label:'Nazwa',type:'text',required:true},{key:'field_type',label:'Rodzaj',type:'select',options:['A','B']}]});
  assert.throws(()=>normalizeLocal({category:f.id,title:'X',fields:{field_type:'A'}},[f]));
  assert.throws(()=>normalizeLocal({category:f.id,title:'X',fields:{field_name:'n',field_type:'C'}},[f]));
  assert.equal(normalizeLocal({category:f.id,title:'X',fields:{field_name:'n',field_type:'B'}},[f]).category,f.id);
  assert.throws(()=>validateForm({name:'Rzeczy',fields:[{key:'field_name',label:'Nazwa',type:'date'}]},f));
});
test('custom form, record, tag, relation, search and export real APIs',async()=>{
  const {call}=fixture();
  assert.equal((await call('/api/workspace/search?q=x',undefined,false)).status,401);
  const base=await (await call('/api/tasks',{category:'tasks',title:'Referencja'})).json();
  const f=await (await call('/api/workspace/forms',{name:'Moje rzeczy',description:'Rejestr',fields:[{key:'field_code',label:'Numer',type:'text',required:true}]})).json();
  const r=await (await call('/api/tasks',{category:f.id,title:'Laptop',fields:{field_code:'AB123'},tags:['Sprzęt'],links:[base.id]})).json();
  assert.equal(r.fields.field_code,'AB123');assert.deepEqual(r.tags,['sprzęt']);assert.deepEqual(r.links,[base.id]);
  const dash=await (await call('/api/dashboard')).json();assert.equal(dash.modules.length,33);assert.ok(dash.records.find(x=>x.id===r.id).memberships.includes(f.id));
  const search=await (await call('/api/workspace/search?q=AB123%20sprz%C4%99t')).json();assert.equal(search.records.length,1);
  const exportData=await (await call('/api/export')).json();assert.equal(exportData.forms[0].id,f.id);
  assert.equal((await call('/api/tasks',{category:'tasks',title:'Bad',links:['manual:missing']})).status,400);
});
test('roundtrip import restores custom schemas, tags, fields and relationships',async()=>{
  const a=fixture(),b=fixture();const f=await (await a.call('/api/workspace/forms',{name:'X',fields:[{key:'field_qty',label:'Ilość',type:'number'}]})).json();
  const first=await (await a.call('/api/tasks',{category:f.id,title:'A',fields:{field_qty:2},tags:['tag']})).json();
  await a.call('/api/tasks',{category:'tasks',title:'B',links:[first.id]});const backup=await (await a.call('/api/export')).json();
  const preview=await (await b.call('/api/import/preview',backup)).json();assert.equal(preview.accepted,2);assert.equal(preview.forms,1);assert.equal(preview.unresolvedLinks,0);
  assert.equal((await (await b.call('/api/import/commit',backup)).json()).imported,2);
  const rows=(await (await b.call('/api/export')).json()).records;assert.equal(rows.find(r=>r.title==='A').fields.field_qty,2);assert.deepEqual(rows.find(r=>r.title==='B').links,[first.id]);
  assert.equal((await (await b.call('/api/import/commit',backup)).json()).imported,0);
});
test('settings persist theme, ordered widgets and pinned modules',async()=>{
  const {call}=fixture();assert.throws(()=>validateSettings({timezone:'Invalid/Local'}));
  const s=await (await call('/api/workspace/settings',{theme:'dark',timezone:'Europe/Warsaw',widgets:['habits','summary'],pinned:['habit','tasks','fake'],showIntegrations:false})).json();
  assert.deepEqual(s.widgets,['habits','summary']);assert.deepEqual(s.pinned,['habit','tasks']);
  const dash=await (await call('/api/dashboard')).json();assert.equal(dash.workspace.settings.theme,'dark');
});
test('local advisor ranks overdue and high priorities with reasons',()=>{
  const rows=[item('tasks','Normal'),item('deadline','Overdue',{}, {due:'2026-01-01',priority:'high'})];const p=priorityList(rows,Date.parse('2026-01-10'));
  assert.equal(p[0].title,'Overdue');assert.ok(p[0].reasons.includes('Po terminie'));
});
test('reports calculate recurring expenses, decision scores and linked project progress',()=>{
  const task=item('tasks','Task');task.done=true;
  const rows=[task,item('subscription','Yearly',{billing:'yearly'},{amount:120}),item('subscription','Monthly',{billing:'monthly'},{amount:20}),item('decision','Option',{group:'G',benefit:5,costScore:2,risk:1}),item('project','Project',{}, {links:[task.id]})];
  const o=overview(rows,validateSettings({}),Date.parse('2026-12-29'));
  assert.equal(o.monthly,30);assert.equal(o.decisions[0].options[0].score,7);assert.equal(o.progress[0].linkedDone,1);
});
test('calendar uses timezone, exact ranges and additional dates',()=>{
  const r=item('warranty','W',{returnDate:'2026-12-30'},{due:'2026-12-29T23:30:00Z'});
  assert.equal(dayKey(r.due,'Europe/Warsaw'),'2026-12-30');assert.equal(calendarRecords([r],'Europe/Warsaw','2026-12-30','2026-12-30').length,2);
  assert.throws(()=>calendarRecords([r],'Europe/Warsaw','2026-01-01','2026-12-31'));
  assert.ok(alerts([r],[],Date.parse('2026-12-29')).some(x=>x.title==='Zwrot: W'));
});
test('habit tracking persists date toggles and computes streak, rejects future',async()=>{
  const {call}=fixture(),r=await (await call('/api/tasks',{category:'habit',title:'Spacer'})).json();
  const today=dayKey(Date.now(),'Europe/Warsaw'),s=await (await call('/api/workspace/habit',{id:r.id,date:today,done:true})).json();
  assert.equal(s.today,true);assert.equal(s.streak,1);
  assert.equal((await call('/api/workspace/habit',{id:r.id,date:'2099-12-31',done:true})).status,400);
  assert.equal((await (await call('/api/workspace/habit',{id:r.id,date:today,done:false})).json()).today,false);
  assert.equal(habitStats({id:'h',title:'H',habitDates:['2026-12-27','2026-12-28']},'2026-12-29').streak,2);
});
test('timeline records create edit completion and journal events',async()=>{
  const {call}=fixture();const r=await (await call('/api/tasks',{category:'journal',title:'Event',fields:{eventDate:'2026-12-29'}})).json();
  await call('/api/edit',{id:r.id,category:'journal',title:'Event edited',fields:{eventDate:'2026-12-29'}});
  await call('/api/complete',{id:r.id,done:true});
  const result=await (await call('/api/workspace/timeline')).json();for(const kind of ['create','edit','complete','journal'])assert.ok(result.events.some(e=>e.kind===kind));
});
test('local tag automation works without any external integration',()=>{
  const r=item('tasks','Important',{}, {tags:['pilne']});
  assert.equal(ruleMatches(validateRule({name:'Pilne',trigger:'local_tag',keyword:'pilne',action:'task',enabled:true}),[r],[]).length,1);
});
test('public install assets are valid and private endpoints are not cached',async()=>{
  const {call}=fixture();assert.equal(manifest.icons.length,2);
  assert.deepEqual([...iconBytes('/icon-192.png').slice(0,8)],[137,80,78,71,13,10,26,10]);
  assert.equal((await call('/sw.js',undefined,false)).status,200);assert.equal((await call('/icon-512.png',undefined,false)).headers.get('Content-Type'),'image/png');
  assert.match(serviceWorker,/PUBLIC.includes/);assert.doesNotThrow(()=>new Function(serviceWorker));assert.doesNotThrow(()=>new Function(client));
  assert.match(html,/data-view="calendarLocal"/);assert.match(html,/data-view="customForms"/);
});
