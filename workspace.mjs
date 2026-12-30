import {modules} from './modules.mjs';
import {normalizeEntry,DAY} from './advanced.mjs';
const field=(key,label,type='text',extra={})=>({key,label,type,...extra});
const choices=(key,label,options)=>field(key,label,'select',{options});
export const templates={
  advisor:[field('nextStep','Następny krok'),field('effort','Szacowany czas (min)','number',{min:0,max:1440})],
  subscription:[field('provider','Usługodawca'),choices('billing','Okres rozliczenia',['monthly','yearly','weekly','oneoff']),field('noticeDate','Termin wypowiedzenia','date'),field('contract','Numer umowy')],
  deadline:[field('caseRef','Sygnatura lub numer sprawy'),field('institution','Instytucja'),choices('stage','Etap',['oczekuje','do przygotowania','wysłano','otrzymano odpowiedź']),field('sentDate','Data wysłania','date')],
  family:[field('person','Osoba'),choices('kind','Rodzaj',['obowiązek','szkoła','wydarzenie','wizyta']),field('place','Miejsce')],
  decision:[field('group','Nazwa porównania'),field('benefit','Korzyść (1–5)','number',{min:1,max:5}),field('costScore','Uciążliwość kosztu (1–5)','number',{min:1,max:5}),field('risk','Ryzyko (1–5)','number',{min:1,max:5}),field('pros','Zalety'),field('cons','Wady')],
  journal:[field('eventDate','Data wydarzenia','date'),field('outcome','Wynik lub decyzja')],
  goal:[field('progress','Postęp (%)','number',{min:0,max:100}),field('milestone','Następny etap'),field('measure','Kryterium ukończenia')],
  archiveLocal:[field('reference','Numer dokumentu'),field('location','Miejsce przechowywania'),field('documentDate','Data dokumentu','date')],
  project:[field('progress','Postęp (%)','number',{min:0,max:100}),choices('stage','Etap',['plan','realizacja','weryfikacja','gotowe','wstrzymane']),field('milestone','Następny etap')],
  weekly:[field('effort','Szacowany czas (min)','number',{min:0,max:1440}),field('nextStep','Następny krok')],
  warranty:[field('seller','Sprzedawca'),field('purchaseDate','Data zakupu','date'),field('returnDate','Termin zwrotu','date'),field('warrantyDate','Termin gwarancji','date'),field('receiptRef','Numer dowodu zakupu')],
  habit:[field('target','Cel (opis)'),field('unit','Jednostka lub sposób realizacji')],
};
export const widgets=['summary','advisor','weekly','subscriptions','habits','goals','modules'];
export const defaultSettings={theme:'system',widgets:[...widgets],pinned:[],timezone:'Europe/Warsaw',showIntegrations:false};
const text=(v,max=200)=>String(v??'').trim().slice(0,max);
const formatters=new Map();
export function isDate(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;}
export function dayKey(value=new Date(),timeZone='Europe/Warsaw'){
  const d=new Date(value);if(!Number.isFinite(+d))return null;
  let formatter=formatters.get(timeZone);if(!formatter){formatter=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});if(formatters.size>=20)formatters.clear();formatters.set(timeZone,formatter);}
  const parts=formatter.formatToParts(d);
  const get=type=>parts.find(p=>p.type===type)?.value;
  return get('year')+'-'+get('month')+'-'+get('day');
}
export const addDays=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
export function validateSettings(input={},allowedModules=modules.map(m=>m.id)){
  const theme=['system','light','dark'].includes(input.theme)?input.theme:'system';
  const timezone=text(input.timezone||'Europe/Warsaw',80);try{dayKey(Date.now(),timezone);}catch{throw Error('Nieprawidłowa strefa czasowa.');}
  const selected=Array.isArray(input.widgets)?[...new Set(input.widgets.filter(x=>widgets.includes(x)))]:[...widgets];
  const pinned=Array.isArray(input.pinned)?[...new Set(input.pinned.filter(x=>allowedModules.includes(x)))].slice(0,12):[];
  return {theme,timezone,widgets:selected,pinned,showIntegrations:input.showIntegrations===true};
}
export function validateForm(input,existing=null){
  const name=text(input?.name,80),description=text(input?.description,240),fields=input?.fields;
  if(!name||!Array.isArray(fields)||!fields.length||fields.length>10)throw Error('Podaj nazwę i od 1 do 10 pól.');
  const seen=new Set(),normalized=fields.map((f,i)=>{
    const key=text(f.key||('field_'+(i+1)),40),label=text(f.label,80),type=f.type;
    if(!/^field_[a-z0-9_]{1,30}$/.test(key)||seen.has(key)||!label||!['text','number','date','checkbox','select'].includes(type))throw Error('Nieprawidłowe lub powtórzone pole formularza.');
    seen.add(key);const r={key,label,type,required:f.required===true};
    if(type==='select'){r.options=Array.isArray(f.options)?[...new Set(f.options.map(x=>text(x,60)).filter(Boolean))].slice(0,12):[];if(!r.options.length)throw Error('Pole wyboru wymaga opcji.');}
    if(type==='number'){r.min= -1000000000;r.max=1000000000;}
    return r;
  });
  if(existing){for(const f of existing.fields){const n=normalized.find(x=>x.key===f.key);if(!n||n.type!==f.type||f.type==='select'&&f.options.some(x=>!n.options.includes(x)))throw Error('Nie można usunąć pola, zmienić jego typu ani wcześniejszych opcji.');}}
  return {id:existing?.id||'custom:'+crypto.randomUUID(),name,description,fields:normalized};
}
export function normalizeFields(input,defs){
  if(input!=null&&(typeof input!=='object'||Array.isArray(input)))throw Error('Nieprawidłowe pola.');
  const result={};
  for(const f of defs){
    const v=input?.[f.key];
    if(v===undefined||v===null||v===''){if(f.required)throw Error('Uzupełnij pole: '+f.label);continue;}
    if(f.type==='checkbox'){if(typeof v!=='boolean')throw Error('Pole wymaga wartości logicznej.');result[f.key]=v;}
    else if(f.type==='number'){
      const n=Number(v);if(typeof v==='boolean'||!Number.isFinite(n)||n<(f.min??-1e9)||n>(f.max??1e9))throw Error('Nieprawidłowa liczba: '+f.label);result[f.key]=n;
    }else if(f.type==='date'){if(!isDate(v))throw Error('Nieprawidłowa data: '+f.label);result[f.key]=v;}
    else if(f.type==='select'){if(!f.options.includes(v))throw Error('Wybierz prawidłową opcję: '+f.label);result[f.key]=v;}
    else{if(typeof v!=='string'||v.length>600)throw Error('Nieprawidłowy tekst: '+f.label);if(f.required&&!v.trim())throw Error('Uzupełnij pole: '+f.label);result[f.key]=v.trim();}
  }
  return result;
}
export function normalizeLocal(input,forms=[],existing=null,knownIds=null){
  const custom=forms.find(f=>f.id===input?.category);
  const core=normalizeEntry(custom?{...input,category:'tasks'}:input);
  const category=custom?.id||core.category,defs=custom?.fields||templates[category]||[];
  const tags=Array.isArray(input.tags)?[...new Set(input.tags.map(t=>text(t,40).toLocaleLowerCase('pl')).filter(Boolean))].slice(0,12):existing?.tags||[];
  const links=Array.isArray(input.links)?[...new Set(input.links.filter(x=>typeof x==='string'&&x.length<=350&&x!==existing?.id))].slice(0,8):existing?.links||[];
  if(knownIds&&links.some(x=>!knownIds.has(x)&&!existing?.links?.includes(x)))throw Error('Powiązany wpis nie istnieje.');
  const fields=normalizeFields(input.fields??(existing?.category===category?existing.fields:{}),defs);
  return {...core,category,tags,links,fields,updatedAt:new Date().toISOString(),...(existing?.habitDates&&category==='habit'?{habitDates:existing.habitDates}:{})};
}
export function findRecords(records,query,limit=100){
  const q=text(query,200).toLocaleLowerCase('pl'),terms=q.split(/\s+/).filter(Boolean);if(!terms.length)return [];
  const titles=new Map(records.map(r=>[r.id,r.title]));
  return records.filter(r=>{const s=[r.title,r.detail,r.source,r.category,r.due,r.createdAt,...(r.tags||[]),...Object.values(r.fields||{}),...(r.links||[]).map(id=>titles.get(id))].join(' ').toLocaleLowerCase('pl');return terms.every(t=>s.includes(t));}).slice(0,limit);
}
export function priorityList(records,now=Date.now()){
  return records.filter(r=>r.source==='manual'&&!r.done&&r.category!=='journal').map(r=>{
    const reasons=[];let score=0;const due=r.due?Date.parse(r.due):NaN;
    if(r.priority==='high'){score+=30;reasons.push('Wysoki priorytet');}else if(r.priority==='low')score-=5;
    if(Number.isFinite(due)){const diff=due-now;if(diff<0){score+=60;reasons.push('Po terminie');}else if(diff<=DAY){score+=40;reasons.push('Termin w ciągu 24 h');}else if(diff<=7*DAY){score+=20;reasons.push('Termin w ciągu 7 dni');}}
    if(r.category==='deadline'&&Number.isFinite(due)){score+=10;reasons.push('Sprawa z terminem');}
    if(!reasons.length)reasons.push('Otwarte zadanie');
    return {id:r.id,title:r.title,due:r.due,score,reasons};
  }).sort((a,b)=>b.score-a.score||(Date.parse(a.due)||Infinity)-(Date.parse(b.due)||Infinity)||a.title.localeCompare(b.title,'pl')).slice(0,30);
}
export function habitStats(record,today){
  const dates=new Set((record.habitDates||[]).filter(isDate)),week=Array.from({length:7},(_,i)=>addDays(today,i-6));
  let probe=dates.has(today)?today:addDays(today,-1),streak=0;while(dates.has(probe)&&streak<366){streak++;probe=addDays(probe,-1);}
  return {id:record.id,title:record.title,today:dates.has(today),streak,week:week.map(date=>({date,done:dates.has(date)})),total:dates.size};
}
export function overview(records,settings,now=Date.now()){
  const today=dayKey(now,settings.timezone),end=addDays(today,6),week=[],subs=[],decisions=new Map(),progress=[],deadlines=[];
  const open=records.filter(r=>r.source==='manual'&&!r.done);
  const byId=new Map(records.map(r=>[r.id,r]));
  for(const r of open){
    const f=r.fields||{},date=r.due?dayKey(r.due,settings.timezone):null;
    if(date&&date>=today&&date<=end)week.push({id:r.id,title:r.title,date,effort:Number(f.effort)||0});
    if(r.category==='subscription'&&Number.isFinite(r.amount)){
      const multiplier={monthly:1,yearly:1/12,weekly:52/12}[f.billing];if(multiplier)subs.push({id:r.id,title:r.title,monthly:Math.round(r.amount*multiplier*100)/100,noticeDate:f.noticeDate||null});
    }
    if(r.category==='decision'){
      const group=f.group||'Inne';const list=decisions.get(group)||[];
      const rated=['benefit','costScore','risk'].every(k=>Number.isFinite(f[k]));
      list.push({id:r.id,title:r.title,score:rated?2*f.benefit-f.costScore-f.risk:null,benefit:f.benefit,costScore:f.costScore,risk:f.risk,amount:r.amount,pros:f.pros,cons:f.cons});decisions.set(group,list);
    }
    if(['goal','project'].includes(r.category)){
      const tasks=(r.links||[]).map(id=>byId.get(id)).filter(x=>x?.source==='manual');
      progress.push({id:r.id,title:r.title,category:r.category,progress:Number.isFinite(f.progress)?f.progress:null,linkedTasks:tasks.length,linkedDone:tasks.filter(t=>t.done).length});
    }
    for(const [key,label] of [['noticeDate','Wypowiedzenie'],['returnDate','Zwrot'],['warrantyDate','Gwarancja']]){
      if(isDate(f[key]))deadlines.push({id:r.id,title:r.title,label,date:f[key]});
    }
  }
  return {today,week:week.sort((a,b)=>a.date.localeCompare(b.date)),advisor:priorityList(records,now),subscriptions:subs,monthly:Math.round(subs.reduce((sum,r)=>sum+r.monthly,0)*100)/100,decisions:[...decisions].map(([group,options])=>({group,options:options.sort((a,b)=>(b.score??-999)-(a.score??-999))})),progress,habits:open.filter(r=>r.category==='habit').map(r=>habitStats(r,today)),deadlines:deadlines.sort((a,b)=>a.date.localeCompare(b.date))};
}
export function calendarRecords(records,timezone,start,end){
  if(!isDate(start)||!isDate(end)||start>end||Date.parse(end)-Date.parse(start)>62*DAY)throw Error('Nieprawidłowy zakres kalendarza.');
  const items=[];
  for(const r of records){
    const date=r.due?dayKey(r.due,timezone):null;
    if(date&&date>=start&&date<=end)items.push({id:r.id,title:r.title,date,due:r.due,category:r.category,done:r.done,kind:'termin'});
    for(const [key,kind] of [['eventDate','wydarzenie'],['noticeDate','wypowiedzenie'],['returnDate','zwrot'],['warrantyDate','gwarancja']]){
      const date=r.fields?.[key];if(isDate(date)&&date>=start&&date<=end)items.push({id:r.id,title:r.title,date,category:r.category,done:r.done,kind});
    }
  }
  return items.sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title,'pl')).slice(0,1500);
}
const makeId=()=> 'manual:'+crypto.randomUUID();
const canonical=r=>JSON.stringify([r.category,r.title.trim().toLocaleLowerCase('pl'),r.due||null,r.amount??null,r.detail||'',r.priority||'normal',r.repeat||'none',r.fields||{},r.tags||[]]);
export class Workspace{
  constructor(store){this.store=store;this.storage=store.storage;}
  async forms(){return await this.storage.get('workspace:forms')||[];}
  async settings(){return await this.storage.get('workspace:settings')||structuredClone(defaultSettings);}
  async state(records){const forms=await this.forms(),settings=await this.settings();return {forms,settings,templates,overview:overview(records,settings)};}
  async saveForm(input){
    return this.store.serialize(async()=>{const forms=await this.forms(),old=forms.find(f=>f.id===input.id);if(input.id&&!old)throw Error('Brak formularza.');if(!old&&forms.length>=12)throw Error('Limit 12 własnych modułów.');const form=validateForm(input,old);await this.storage.put('workspace:forms',[...forms.filter(f=>f.id!==form.id),form]);return form;});
  }
  async saveSettings(input){return this.store.serialize(async()=>{const settings=validateSettings(input,[...modules.map(m=>m.id),...(await this.forms()).map(f=>f.id)]);await this.storage.put('workspace:settings',settings);return settings;});}
  async log(record,kind){
    const id='workspace:event:'+Date.now()+':'+crypto.randomUUID();
    await this.storage.put(id,{id,recordId:record.id,title:record.title,category:record.category,kind,at:new Date().toISOString()});
    const rows=await this.storage.list({prefix:'workspace:event:'}),keys=[...rows.keys()].sort();for(const k of keys.slice(0,Math.max(0,keys.length-300)))await this.storage.delete(k);
  }
  async saveRecord(input){
    return this.store.serialize(async()=>{const old=typeof input.id==='string'&&input.id.startsWith('manual:')?await this.storage.get(input.id):null;if(input.id&&!old)throw Error('Brak wpisu.');
      const manual=await this.store.manual();if(!old&&manual.length>=1000)throw Error('Limit 1000 wpisów.');
      const ids=new Set((await this.store.all()).map(r=>r.id)),normalized=normalizeLocal(input,await this.forms(),old,ids);
      const r=old?{...old,...normalized,id:old.id,createdAt:old.createdAt||normalized.createdAt,done:old.done}:{...normalized,id:makeId()};
      if(r.category!=='habit')delete r.habitDates;await this.storage.put(r.id,r);await this.log(r,old?'edit':'create');return r;
    });
  }
  async checkHabit(input){
    return this.store.serialize(async()=>{const {id,date,done}=input;if(typeof id!=='string'||!id.startsWith('manual:')||typeof done!=='boolean'||!isDate(date))throw Error('Nieprawidłowy dzień nawyku.');
      const r=await this.storage.get(id),today=dayKey(Date.now(),(await this.settings()).timezone);
      if(!r||r.category!=='habit'||r.done||date>today||date<addDays(today,-365))throw Error('Brak aktywnego nawyku lub data poza ostatnim rokiem.');
      const dates=new Set(r.habitDates||[]);done?dates.add(date):dates.delete(date);r.habitDates=[...dates].sort().slice(-366);r.updatedAt=new Date().toISOString();await this.storage.put(id,r);return habitStats(r,today);
    });
  }
  async timeline(records){
    const events=[...(await this.storage.list({prefix:'workspace:event:'})).values()];
    const created=new Set(events.filter(e=>e.kind==='create').map(e=>e.recordId));
    for(const r of records){if(r.createdAt&&!created.has(r.id))events.push({recordId:r.id,title:r.title,category:r.category,kind:'create',at:r.createdAt});if(r.category==='journal'&&isDate(r.fields?.eventDate))events.push({recordId:r.id,title:r.title,category:r.category,kind:'journal',at:r.fields.eventDate+'T12:00:00Z'});if(r.due&&Number.isFinite(Date.parse(r.due)))events.push({recordId:r.id,title:r.title,category:r.category,kind:'deadline',at:new Date(r.due).toISOString()});}
    return events.sort((a,b)=>b.at.localeCompare(a.at)).slice(0,300);
  }
  async search(q,includeArchive){
    const records=await this.store.all(),known=new Set(records.map(r=>r.id));
    if(includeArchive){for(const row of [...(await this.storage.list({prefix:'archive:'})).values()].flat())if(!known.has(row.id)){known.add(row.id);records.push({...row,archived:true});}}
    return findRecords(records,q);
  }
  async planImport(input){
    const existing=await this.store.manual(),forms=await this.forms(),list=Array.isArray(input)?input:input?.records;
    if(!Array.isArray(list)||list.length>250)throw Error('Importuj maksymalnie 250 wpisów na raz.');
    const incoming=Array.isArray(input.forms)?input.forms:[],addForms=[];
    if(incoming.length>12)throw Error('Za dużo formularzy.');
    for(const f of incoming){
      if(!/^custom:[0-9a-f-]{36}$/.test(f.id||''))throw Error('Nieprawidłowy identyfikator formularza.');
      const old=[...forms,...addForms].find(x=>x.id===f.id),normalized={...validateForm(f),id:f.id};
      if(old){if(JSON.stringify(old.fields)!==JSON.stringify(normalized.fields))throw Error('Konflikt schematu formularza: '+f.name);}else addForms.push(normalized);
    }
    if(forms.length+addForms.length>12)throw Error('Limit własnych modułów.');
    const keys=new Map(existing.map(r=>[canonical(r),r.id])),accepted=[],errors=[],mapping=new Map(),known=new Set(existing.map(r=>r.id));let duplicate=0;
    for(let i=0;i<list.length;i++){
      try{
        const row=list[i];if(row?.source&&row.source!=='manual')throw Error('Import dotyczy wpisów ręcznych.');
        const r=normalizeLocal(row,[...forms,...addForms]);r.done=row.done===true;
        if(r.category==='habit'&&Array.isArray(row.habitDates))r.habitDates=[...new Set(row.habitDates.filter(isDate))].sort().slice(-366);
        const key=canonical(r);if(keys.has(key)){duplicate++;if(typeof row.id==='string')mapping.set(row.id,keys.get(key));continue;}
        const id=typeof row.id==='string'&&/^manual:[0-9a-f-]{36}$/.test(row.id)&&!known.has(row.id)?row.id:makeId();
        known.add(id);keys.set(key,id);if(typeof row.id==='string')mapping.set(row.id,id);accepted.push({...r,id});
      }catch(e){errors.push({row:i+1,error:e.message});}
    }
    const ids=new Set([...known,...(await this.store.all()).map(r=>r.id)]);
    let unresolvedLinks=0;for(const r of accepted){r.links=r.links.map(id=>mapping.get(id)||id).filter(id=>{const ok=ids.has(id)&&id!==r.id;if(!ok)unresolvedLinks++;return ok;});}
    return {accepted,duplicate,errors,addForms,remaining:1000-existing.length,unresolvedLinks};
  }
  async import(input,commit=false){return this.store.serialize(async()=>{const p=await this.planImport(input);if(!commit)return {accepted:p.accepted.length,duplicate:p.duplicate,errors:p.errors,remaining:p.remaining,forms:p.addForms.length,unresolvedLinks:p.unresolvedLinks};
    if(p.errors.length||p.accepted.length>p.remaining)throw Error('Popraw błędy importu lub przekroczony limit.');
    if(p.addForms.length)await this.storage.put('workspace:forms',[...await this.forms(),...p.addForms]);for(const r of p.accepted)await this.storage.put(r.id,r);
    return {imported:p.accepted.length,duplicate:p.duplicate,forms:p.addForms.length,unresolvedLinks:p.unresolvedLinks};
  });}
}
