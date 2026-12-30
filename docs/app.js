const modules=[
['Mail Intelligence','integration','Odczytuje tematy i nadawców z Gmaila; przedstawia ostatnie wiadomości.','Gmail'],
['Legal Monitor','integration','Filtruje wiadomości według słów związanych z reklamacjami i sprawami urzędowymi.','Gmail'],
['Document Manager','integration','Gromadzi metadane plików i stron, umożliwia wyszukiwanie.','Google Drive · Notion'],
['Smart Receipt','integration','Rozpoznaje nazwy faktur i paragonów. Opcjonalnie odczytuje ręcznie przesłane obrazy przez AI.','Drive · Gmail'],
['Finance Watch','manual','Rejestruje ręcznie dodane rachunki, kwoty i terminy.','Wpisy ręczne'],
['Price Hunter','integration','Odczytuje ceny z własnego API JSON i zgłasza osiągnięcie progu.','API JSON · wpisy ręczne'],
['Life Planner','integration','Pokazuje nadchodzące wydarzenia kalendarza i własne wpisy.','Calendar'],
['Smart Kitchen','manual','Rejestr zapasów kuchennych i ich terminów ważności.','Wpisy ręczne'],
['School Assistant','integration','Filtruje szkolne wydarzenia i przechowuje zadania.','Calendar'],
['Auto Guardian','manual','Rejestruje przeglądy, ubezpieczenia i obowiązki związane z samochodem.','Wpisy ręczne'],
['Home Guardian','manual','Przechowuje domowe zadania, rachunki i przypomnienia w panelu.','Wpisy ręczne'],
['Job Hunter','integration','Wykrywa metadane wiadomości z ofertami pracy i pozwala dodawać własne wpisy.','Gmail'],
['Digital Security','integration','Sprawdza odpowiedź kompatybilnych usług DomOS++, Aktywnik++ i WebControl, bez audytu bezpieczeństwa.','DomOS++ · WebControl'],
['Backup Guardian','integration','Wykrywa metadane kopii; opcjonalne szyfrowane kopie własnego magazynu w Drive i Notion.','Drive'],
['Cloud Hunter','integration','Monitoruje odpowiedzi HTTPS i raporty pojemności Oracle bez rezerwowania zasobów.','HTTPS · OCI · wpisy ręczne'],
['Business Intelligence','integration','Wyświetla metadane repozytoriów i opcjonalny status WebControl.','GitHub'],
['Medicine Assistant','manual','Ręczny rejestr apteczki oraz dat, bez porad medycznych.','Wpisy ręczne'],
['Parcel Tracker','integration','Wykrywa wiadomości o przesyłkach i śledzi InPost i DHL po dodaniu numeru.','Gmail · InPost · DHL'],
['Personal Memory','integration','Wyszukiwanie tytułów i zapisanych metadanych w jednym miejscu.','Gmail · Drive · Notion · Calendar'],
['Task Controller','manual','Tworzy, edytuje, zamyka i przywraca zadania z priorytetami i cyklami.','Wpisy ręczne'],
["Life Advisor","manual","Porządkuje wymagające uwagi wpisy według terminów i priorytetów.","Wpisy ręczne"],
["Subscription Guardian","manual","Rejestr opłat, częstotliwości rozliczeń i terminów wypowiedzeń.","Wpisy ręczne"],
["Deadline Guardian","manual","Terminy spraw, urzędów, dokumentów i przypomnienia.","Wpisy ręczne"],
["Family Manager","manual","Wspólny rejestr własnych rodzinnych spraw i terminów.","Wpisy ręczne"],
["Decision Assistant","manual","Porównanie własnych opcji na podstawie zadanych ocen.","Wpisy ręczne"],
["Life Journal","manual","Osobisty dziennik wydarzeń i notatek.","Wpisy ręczne"],
["Goal Manager","manual","Cele, postęp i powiązane zadania.","Wpisy ręczne"],
["Smart Archive","manual","Ręczny katalog dokumentów z tagami i powiązaniami.","Wpisy ręczne"],
["Project Guardian","manual","Projekty, etapy, terminy i postęp.","Wpisy ręczne"],
["Weekly Planner","manual","Przegląd kolejnych siedmiu dni, zaległych spraw i nakładu czasu.","Wpisy ręczne"],
["Warranty Guardian","manual","Gwarancje, wyposażenie, sprzedawcy i terminy.","Wpisy ręczne"],
["Habit Tracker","manual","Odnotowywanie nawyków i obliczanie serii wykonania.","Wpisy ręczne"]
];
let filter='all';
const search=document.querySelector('#search'),catalog=document.querySelector('#catalog'),results=document.querySelector('#results');
function element(tag,value,cls){const node=document.createElement(tag);node.textContent=value;if(cls)node.className=cls;return node;}
function render(){const q=search.value.trim().toLocaleLowerCase('pl');const rows=modules.filter(m=>(filter==='all'||filter===m[1])&&m.join(' ').toLocaleLowerCase('pl').includes(q));catalog.replaceChildren();for(const [name,type,description,source] of rows){const a=element('article','','module');a.append(element('span',type==='manual'?'Wpisy ręczne':'Integracja API','badge '+type),element('h3',name),element('p',description),element('small',source));catalog.append(a)}results.textContent=rows.length+' z '+modules.length+' modułów';if(!rows.length)catalog.append(element('p','Brak wyników. Zmień filtr lub wyszukiwany tekst.'));}
search.addEventListener('input',render);
document.querySelectorAll('.filter').forEach(button=>button.addEventListener('click',()=>{filter=button.dataset.filter;document.querySelectorAll('.filter').forEach(b=>{const on=b===button;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))});render()}));
document.querySelector('#copy').addEventListener('click',async()=>{const feedback=document.querySelector('#copy-status');try{await navigator.clipboard.writeText(document.querySelector('#commands').textContent);feedback.textContent='Skopiowano polecenia.'}catch{feedback.textContent='Zaznacz polecenia i skopiuj ręcznie.'}});
render();
