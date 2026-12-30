export const modules = [
  ['mail','Mail Intelligence','mail','Poczta i kolejka wiadomości'],
  ['legal','Legal Monitor','mail','Sprawy urzędowe i reklamacje'],
  ['documents','Document Manager','drive,notion','Dokumenty i rejestry'],
  ['receipt','Smart Receipt','drive,mail','Paragony i faktury'],
  ['finance','Finance Watch','manual','Rachunki i wydatki'],
  ['price','Price Hunter','manual,prices','Obserwowane ceny i progi'],
  ['planner','Life Planner','calendar,manual','Plan dnia i zadania'],
  ['kitchen','Smart Kitchen','manual','Zapasy i terminy ważności'],
  ['school','School Assistant','calendar,manual','Szkoła i nauka'],
  ['car','Auto Guardian','manual','Samochody i terminy'],
  ['home','Home Guardian','manual','Dom i rachunki'],
  ['job','Job Hunter','mail,manual','Oferty pracy'],
  ['security','Digital Security','domos,webcontrol,health,aktywnik','Stan monitorowanych usług'],
  ['backup','Backup Guardian','drive,manual','Metadane kopii zapasowych'],
  ['cloud','Cloud Hunter','manual,health,oci','Monitoring endpointów i dostępności OCI'],
  ['business','Business Intelligence','github,webcontrol,domos,aktywnik','Stan projektów'],
  ['medicine','Medicine Assistant','manual','Apteczka i terminy'],
  ['parcel','Parcel Tracker','mail,manual,parcels','Przesyłki i powiadomienia'],
  ['memory','Personal Memory','mail,drive,notion,calendar,manual,prices,health,github','Wyszukiwanie w pamięci'],
  ['tasks','Task Controller','manual','Zadania i terminy'],
  ['advisor','Life Advisor','manual','Priorytety i następne kroki'],
  ['subscription','Subscription Guardian','manual','Abonamenty, umowy i opłaty'],
  ['deadline','Deadline Guardian','manual','Terminy spraw, odpowiedzi i reklamacji'],
  ['family','Family Manager','manual','Obowiązki i wydarzenia rodzinne'],
  ['decision','Decision Assistant','manual','Porównanie wariantów decyzji'],
  ['journal','Life Journal','manual','Historia wydarzeń i decyzji'],
  ['goal','Goal Manager','manual','Cele, etapy i postępy'],
  ['archiveLocal','Smart Archive','manual','Tagi, kategorie i powiązania'],
  ['project','Project Guardian','manual','Projekty, etapy i zadania'],
  ['weekly','Weekly Planner','manual','Plan i przegląd tygodnia'],
  ['warranty','Warranty Guardian','manual','Gwarancje, zwroty i reklamacje'],
  ['habit','Habit Tracker','manual','Nawyki, regularność i serie']
].map(([id,name,sources,description])=>({id,name,sources:sources.split(','),description}));

const patterns={
  legal:/reklamac|sąd|sad |kuratorium|ubezpiec|wezwanie|postępow|urzęd|ure\b|ufg\b|pge\b|odwołan/i,
  receipt:/paragon|faktur|receipt|invoice/i,
  school:/szkoł|sprawdzian|kartków|lekcj/i,
  job:/rekrutac|ofert[ay] pracy|stanowisko|vacanc|job alert/i,
  backup:/backup|kopia|archiwum|eksport/i,
  parcel:/przesył|paczka|dostaw|inpost|dpd|tracking|parcel/i
};
export function selectRecords(id,records){
  const mod=modules.find(m=>m.id===id);
  if(!mod)return [];
  return records.filter(r=>id==='memory'||(id==='archiveLocal'&&((r.tags||[]).length||(r.links||[]).length))||(id==='tasks'&&r.source==='manual')||r.category===id || (r.source!=='manual' && mod.sources.includes(r.source) && (!patterns[id] || patterns[id].test(r.title+' '+(r.detail||'')))));
}
export function classify(r,now=Date.now()){
  if(r.done)return 'Zakończone';
  if(r.due && Date.parse(r.due)<now)return 'Po terminie';
  if(r.due && Date.parse(r.due)<now+86400000)return 'W ciągu 24 h';
  return 'Do przejrzenia';
}
export function validateManual(input){
  if(!input || !modules.some(m=>m.id===input.category))throw Error('Wybierz moduł.');
  const title=String(input.title||'').trim();
  if(!title||title.length>240)throw Error('Podaj tytuł do 240 znaków.');
  const due=input.due?String(input.due):null;
  if(due&&!Number.isFinite(Date.parse(due)))throw Error('Nieprawidłowy termin.');
  const amount=input.amount===''||input.amount==null?null:Number(input.amount);
  if(amount!==null&&(!Number.isFinite(amount)||amount<0||amount>1e9))throw Error('Nieprawidłowa kwota.');
  return {title,category:input.category,due,amount,detail:String(input.detail||'').slice(0,2000),source:'manual',done:false};
}
