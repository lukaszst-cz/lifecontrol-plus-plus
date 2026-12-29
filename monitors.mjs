function configured(raw){
  if(!raw)return [];
  const data=JSON.parse(raw);
  if(!Array.isArray(data)||data.length>8)throw Error('Maksymalnie 8 monitorów w jednym źródle.');
  const ids=new Set();
  return data.map(item=>{
    const id=String(item.id||''),title=String(item.title||'').trim();
    if(!/^[a-zA-Z0-9_-]{1,60}$/.test(id)||ids.has(id)||!title||title.length>160)throw Error('Nieprawidłowa konfiguracja monitora.');
    ids.add(id);const url=new URL(item.url);
    if(url.protocol!=='https:'||url.username||url.password||url.hash||url.port||!url.hostname.includes('.')||/^(\d+\.|\[|localhost\b)/i.test(url.hostname)||/\.(local|internal|localhost|test)$/i.test(url.hostname))throw Error('Użyj publicznego adresu HTTPS.');
    return {...item,id,title,url:url.href};
  });
}
async function boundedJSON(response){
  if(!response.body)throw Error('Brak odpowiedzi.');
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{
    for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>65536)throw Error('Odpowiedź przekracza limit 64 KB.');chunks.push(value);}
  }finally{await reader.cancel().catch(()=>{});}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function collectMonitors(source,env,fetcher=fetch){
  const list=configured(source==='prices'?env.PRICE_FEEDS_JSON:env.HEALTH_TARGETS_JSON);
  if(!list.length)return null;
  const out=[];
  for(const entry of list){
    const base={source,id:source+':'+entry.id,title:entry.title,category:source==='prices'?'price':'cloud',done:false,observedAt:new Date().toISOString()};
    try{
      const response=await fetcher(entry.url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(9000),headers:{Accept:source==='prices'?'application/json':'*/*'}});
      if(source==='health'){
        const code=response.status;await response.body?.cancel();
        out.push({...base,healthy:response.ok,detail:'HTTP '+code});continue;
      }
      if(!response.ok){await response.body?.cancel();throw Error('HTTP '+response.status);}
      const body=await boundedJSON(response);
      if(typeof body.price!=='number'||!Number.isFinite(body.price)||body.price<0||body.price>1e9||body.currency!=='PLN')throw Error('Oczekiwano price (liczba) i currency: PLN.');
      const target=entry.target;
      if(typeof target!=='number'||!Number.isFinite(target)||target<0)throw Error('Podaj poprawny próg cenowy.');
      out.push({...base,amount:body.price,target,targetHit:body.price<=target,detail:'Cena z API: '+body.price.toFixed(2)+' PLN; próg '+target.toFixed(2)+' PLN'});
    }catch(e){out.push({...base,healthy:false,detail:/^HTTP \d+$/.test(e.message)?e.message:'Błąd odczytu monitora'});}
  }
  return out;
}
