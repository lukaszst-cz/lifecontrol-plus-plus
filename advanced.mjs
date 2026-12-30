import {modules,validateManual,selectRecords} from './modules.mjs';
export const DAY=86400000;
export const utcDay=(time=Date.now())=>new Date(time).toISOString().slice(0,10);
export function normalizeEntry(input){
  const r=validateManual(input);
  const priority=['low','normal','high'].includes(input.priority)?input.priority:'normal';
  const repeat=['none','daily','weekly','monthly','yearly'].includes(input.repeat)?input.repeat:'none';
  if(repeat!=='none'&&!r.due)throw Error('Zadanie cykliczne wymaga terminu.');
  return {...r,priority,repeat,createdAt:new Date().toISOString()};
}
export function nextDue(due,repeat,now=Date.now()){
  if(!due||repeat==='none')return null;
  const base=new Date(due);
  if(!Number.isFinite(+base))return null;
  if(repeat==='daily'||repeat==='weekly'){
    const step=DAY*(repeat==='daily'?1:7);
    return new Date(+base+step*Math.max(1,Math.floor((now-+base)/step)+1)).toISOString();
  }
  const step=repeat==='monthly'?1:12;
  if(!['monthly','yearly'].includes(repeat))return null;
  const months=Math.max(0,(new Date(now).getUTCFullYear()-base.getUTCFullYear())*12+new Date(now).getUTCMonth()-base.getUTCMonth());
  for(let n=Math.max(1,Math.floor(months/step));n<=Math.max(1,Math.floor(months/step))+2;n++){
    const d=new Date(base);d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+step*n);
    const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
    d.setUTCDate(Math.min(base.getUTCDate(),last));
    if(+d>now)return d.toISOString();
  }
  return null;
}
export function report(records,statuses,now=Date.now()){
  const open=records.filter(r=>!r.done);
  const due=open.filter(r=>r.due&&Number.isFinite(Date.parse(r.due))).sort((a,b)=>Date.parse(a.due)-Date.parse(b.due));
  const overdue=due.filter(r=>Date.parse(r.due)<now);
  const upcoming=due.filter(r=>Date.parse(r.due)>=now&&Date.parse(r.due)<=now+DAY*7);
  const finance=records.filter(r=>r.source==='manual'&&r.category==='finance'&&Number.isFinite(r.amount));
  return {at:new Date(now).toISOString(),total:records.length,open:open.length,completed:records.length-open.length,
    overdue:overdue.length,upcoming:upcoming.length,priority:open.filter(r=>r.priority==='high').length,
    dueItems:[...overdue,...upcoming].slice(0,40).map(({id,title,due,category,priority})=>({id,title,due,category,priority})),
    financePLN:Math.round(finance.reduce((s,r)=>s+r.amount,0)*100)/100,financeCount:finance.length,
    sourceErrors:statuses.filter(s=>s.status==='error').map(s=>s.source),
    modules:modules.map(m=>({id:m.id,count:selectRecords(m.id,open).length}))};
}
export function alerts(records,statuses,now=Date.now()){
  const items=[];
  for(const r of records){
    if(r.done||!r.due||!Number.isFinite(Date.parse(r.due)))continue;
    const diff=Date.parse(r.due)-now;
    if(diff<=DAY*2)items.push({id:'due:'+r.id+':'+r.due,level:diff<0?'critical':'warning',title:r.title,detail:diff<0?'Termin minął.':'Termin w ciągu 48 godzin.',due:r.due});
  }
  for(const r of records.filter(r=>!r.done&&r.source==='manual')){
    for(const [key,name] of [['noticeDate','Wypowiedzenie'],['returnDate','Zwrot'],['warrantyDate','Gwarancja']]){
      const date=r.fields?.[key],stamp=Date.parse(date+'T23:59:59Z');
      if(Number.isFinite(stamp)&&stamp-now<=DAY*2)items.push({id:'local:'+r.id+':'+key+':'+date,level:stamp<now?'critical':'warning',title:name+': '+r.title,detail:'Zapisana data: '+date});
    }
  }
  for(const s of statuses){
    if(s.status==='error')items.push({id:'source:'+s.source,level:'warning',title:'Błąd połączenia: '+s.source,detail:s.message||'Sprawdź integrację.'});
  }
  for(const r of records.filter(r=>r.source==='prices'&&r.targetHit===true))items.push({id:'price:'+r.id+':'+r.amount,level:'info',title:r.title,detail:'Cena osiągnęła ustawiony próg.'});
  for(const r of records.filter(r=>['health','prices'].includes(r.source)&&r.healthy===false))items.push({id:'monitor:'+r.id+':'+(r.observedAt||''),level:'warning',title:r.title,detail:'Monitorowany endpoint nie odpowiada poprawnie.'});
  for(const r of records.filter(r=>r.source==='parcels'&&r.parcelStatus==='ready_to_pickup'))items.push({id:'parcel:'+r.id,level:'info',title:r.title,detail:'Przesyłka gotowa do odbioru.'});
  for(const r of records.filter(r=>r.source==='oci'&&r.available))items.push({id:'oci:'+r.id,level:'info',title:r.title,detail:'OCI zgłasza dostępną pojemność. Sprawdź aktualność i uprawnienia w Oracle.'});
  return items.sort((a,b)=>({critical:0,warning:1,info:2}[a.level]-{critical:0,warning:1,info:2}[b.level])).slice(0,100);
}
const canonical=r=>JSON.stringify([r.category,r.title.trim().toLowerCase(),r.due||null,r.amount??null,r.detail||'',r.priority||'normal',r.repeat||'none']);
export function planImport(input,existing=[]){
  const list=Array.isArray(input)?input:input?.records;
  if(!Array.isArray(list)||list.length>250)throw Error('Importuj maksymalnie 250 wpisów na raz.');
  const keys=new Set(existing.filter(r=>r.source==='manual').map(canonical)),accepted=[],errors=[];
  let duplicate=0;
  for(let i=0;i<list.length;i++){
    try{
      if(list[i]?.source&&list[i].source!=='manual')throw Error('Import dotyczy tylko wpisów ręcznych.');
      const r=normalizeEntry(list[i]);r.done=list[i]?.done===true;
      const key=canonical(r);if(keys.has(key)){duplicate++;continue;}keys.add(key);accepted.push(r);
    }catch(e){errors.push({row:i+1,error:e.message});}
  }
  return {accepted,duplicate,errors};
}
export function csv(records){
  const cell=v=>{
    let s=String(v??'');
    if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  const fields=['id','category','title','detail','due','amount','priority','repeat','done','source','tags','links','fields','habitDates'];
  return [fields.join(';'),...records.map(r=>fields.map(k=>cell(typeof r[k]==='object'&&r[k]!==null?JSON.stringify(r[k]):r[k])).join(';'))].join('\r\n');
}
export function safeAIInput(input){
  if(input?.consent!==true)throw Error('Wymagana zgoda na przekazanie wpisanego tekstu do Workers AI.');
  const text=String(input.text||'').trim();
  if(!text||text.length>6000)throw Error('Wpisz maksymalnie 6000 znaków.');
  const task=['summary','draft','receipt','plan'].includes(input.task)?input.task:'summary';
  return {text,task};
}
