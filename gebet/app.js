/* Gebetsbuch – App-Logik
 * Datenmodell (Tabelle public.docs, dieselbe wie im Projektplan, eigene Sammlungen):
 *   gebet_anliegen/<id>  { titel, text, personen[], kategorie, tags[], taeglich, status, erstellt,
 *                          gebetet[YYYY-MM-DD], verlauf[{id,datum,text}], antwort{datum,text} }
 *                          status: aktiv | erhoert | anders | abgegeben
 *   gebet_verse/<id>     { stelle, text, datum, notiz, tags[], anliegen[ids] }
 *   gebet_gebete/<id>    { titel, text, quelle, favorit, tags[] }
 *   gebet_gedanken/<id>  { datum, titel, text, tags[], anliegen[ids] }
 *   gebet_config/einstellungen { kategorien[{id,name,farbe}], heuteModus, heuteAnzahl, wochenplan{0..6:[katIds]} }
 */
(function(){
'use strict';
const cfg=window.GEBET_CONFIG||{};

const C={anliegen:'gebet_anliegen',vers:'gebet_verse',gebet:'gebet_gebete',gedanke:'gebet_gedanken',config:'gebet_config'};
const PALETTE=['c1','c2','c3','c4','c5','c6','c7','c8'];
const DEFAULT_KATS=[
  {id:'familie',name:'Familie',farbe:'c1'},{id:'freunde',name:'Freunde',farbe:'c2'},{id:'gemeinde',name:'Gemeinde',farbe:'c8'},
  {id:'arbeit',name:'Arbeit',farbe:'c6'},{id:'ich',name:'Eigenes Leben',farbe:'c3'},{id:'welt',name:'Welt',farbe:'c4'},{id:'sonstiges',name:'Sonstiges',farbe:'c7'}];
const DEFAULT_SETTINGS={kategorien:DEFAULT_KATS,heuteModus:'rotation',heuteAnzahl:5,wochenplan:{}};
const STATUS={aktiv:'Aktiv',erhoert:'Erhört',anders:'Anders beantwortet',abgegeben:'Abgegeben'};
const STATUS_HINT={erhoert:'Gott hat so geantwortet, wie ich gebetet habe.',anders:'Die Antwort kam, aber anders als erwartet.',abgegeben:'Ich lege es bewusst in Gottes Hand und bete nicht mehr täglich dafür.'};
const WEEKDAYS=[[1,'Mo'],[2,'Di'],[3,'Mi'],[4,'Do'],[5,'Fr'],[6,'Sa'],[0,'So']];
const WEEKDAY_LONG=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];
const MONTHS_LONG=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];

const pad=n=>String(n).padStart(2,'0');
const isoOf=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const todayIso=()=>isoOf(new Date());
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const splitList=s=>[...new Set(String(s||'').split(',').map(x=>x.trim().replace(/^#/,'')).filter(Boolean))];
const norm=s=>String(s||'').toLocaleLowerCase('de');
function fmtDate(iso,long){
  if(!iso)return'';const d=new Date(iso+'T00:00:00');const sameYear=d.getFullYear()===new Date().getFullYear();
  return d.toLocaleDateString('de-DE',long?{weekday:'long',day:'numeric',month:'long',year:'numeric'}:{day:'numeric',month:'short',year:sameYear?undefined:'numeric'});}
function daysBetween(a,b){return Math.round((new Date(b+'T00:00:00')-new Date(a+'T00:00:00'))/864e5);}
function agoText(iso){
  if(!iso)return'noch nie';const d=daysBetween(iso,todayIso());
  if(d<=0)return'heute';if(d===1)return'gestern';if(d<14)return`vor ${d} Tagen`;if(d<60)return`vor ${Math.round(d/7)} Wochen`;
  if(d<730)return`vor ${Math.round(d/30.4)} Monaten`;return`vor ${Math.round(d/365)} Jahren`;}
function durationText(days){
  if(days<1)return'am selben Tag';if(days===1)return'1 Tag';if(days<60)return days+' Tage';
  if(days<730)return Math.round(days/30.4)+' Monate';return(Math.round(days/36.5)/10).toLocaleString('de-DE')+' Jahre';}
function hashStr(s){let h=2166136261;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;}

/* ======================= Zustand ======================= */
let anliegen=[],verse=[],gebete=[],gedanken=[],settings=structuredClone(DEFAULT_SETTINGS),loaded=false;
const VIEWS=['heute','anliegen','personen','verse','gebete','gedanken','erhoert','einstellungen'];
let ui={view:'heute',aStatus:'aktiv',aKat:'',aPerson:'',pAlle:false,eFilter:'alle',heuteExtra:0,q:''};
try{const s=JSON.parse(localStorage.getItem('gb-ui')||'null');if(s){ui.aStatus=s.aStatus||ui.aStatus;ui.pAlle=!!s.pAlle;}}catch(e){}
function saveUi(){try{localStorage.setItem('gb-ui',JSON.stringify({aStatus:ui.aStatus,pAlle:ui.pAlle}));}catch(e){}}
let look={theme:'auto',size:'normal'};
try{const s=JSON.parse(localStorage.getItem('gb-look')||'null');if(s)look={...look,...s};}catch(e){}
function applyLook(){
  const r=document.documentElement;
  if(look.theme==='auto')r.removeAttribute('data-theme');else r.setAttribute('data-theme',look.theme);
  if(look.size==='normal')r.removeAttribute('data-size');else r.setAttribute('data-size',look.size);
  try{localStorage.setItem('gb-look',JSON.stringify(look));}catch(e){}
}
applyLook();

const kats=()=>settings.kategorien&&settings.kategorien.length?settings.kategorien:DEFAULT_KATS;
const kat=id=>kats().find(k=>k.id===id)||{id,name:id?'Unbekannt':'Ohne Kategorie',farbe:'c7'};
const katIndex=id=>{const i=kats().findIndex(k=>k.id===id);return i<0?999:i;};
const dot=id=>`<span class="dot" style="--c:var(--${kat(id).farbe})"></span>`;
const byId=(arr,id)=>arr.find(x=>x.id===id);
const lastPrayed=(a,beforeToday)=>{const t=todayIso();const g=(a.gebetet||[]).filter(d=>!beforeToday||d<t);return g.length?g.reduce((m,d)=>d>m?d:m,''):'';};
const prayedToday=a=>(a.gebetet||[]).includes(todayIso());
const linkedVerse=id=>verse.filter(v=>(v.anliegen||[]).includes(id));
const linkedGedanken=id=>gedanken.filter(g=>(g.anliegen||[]).includes(id));
const allPersons=()=>[...new Set(anliegen.flatMap(a=>a.personen||[]))].sort((a,b)=>a.localeCompare(b,'de'));
const allTags=()=>[...new Set([...anliegen,...verse,...gebete,...gedanken].flatMap(x=>x.tags||[]))].sort((a,b)=>a.localeCompare(b,'de'));

/* ======================= Speicher ======================= */
const memoryStore={
  rows:new Map(),
  async list(){return[...this.rows.values()];},
  async put(coll,id,data){this.rows.set(coll+'/'+id,{coll,id,data});},
  async del(coll,id){this.rows.delete(coll+'/'+id);},
  async putMany(rows){rows.forEach(r=>this.rows.set(r.coll+'/'+r.id,r));},
  subscribe(){},async signOut(){}
};
let sb=null,user=null;
const supabaseStore={
  async list(){
    const out=[];const page=1000;
    for(let from=0;;from+=page){
      const {data,error}=await sb.from('docs').select('coll,id,data').like('coll','gebet\\_%').order('coll').order('id').range(from,from+page-1);
      if(error)throw error;out.push(...data);if(data.length<page)break;
    }
    return out;
  },
  async put(coll,id,data){
    const {error}=await sb.from('docs').upsert({user_id:user.id,coll,id,data,updated_at:new Date().toISOString()},{onConflict:'user_id,coll,id'});
    if(error)throw error;
  },
  async del(coll,id){const {error}=await sb.from('docs').delete().eq('coll',coll).eq('id',id);if(error)throw error;},
  async putMany(rows){
    const now=new Date().toISOString();
    for(let i=0;i<rows.length;i+=500){
      const chunk=rows.slice(i,i+500).map(r=>({user_id:user.id,coll:r.coll,id:r.id,data:r.data,updated_at:now}));
      const {error}=await sb.from('docs').upsert(chunk,{onConflict:'user_id,coll,id'});if(error)throw error;
    }
  },
  subscribe(onRow,onDelete){
    sb.channel('gebet-'+user.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'docs',filter:'user_id=eq.'+user.id},p=>{
        if(p.eventType==='DELETE'){if(p.old&&p.old.coll)onDelete(p.old.coll,p.old.id);}
        else if(p.new&&String(p.new.coll).startsWith('gebet_'))onRow(p.new);
      }).subscribe();
  },
  async signOut(){await sb.auth.signOut();}
};
let store=null;

const arrFor=coll=>({[C.anliegen]:anliegen,[C.vers]:verse,[C.gebet]:gebete,[C.gedanke]:gedanken})[coll];
function upsertLocal(arr,obj){const i=arr.findIndex(x=>x.id===obj.id);if(i>=0)arr[i]=obj;else arr.push(obj);}
function applyRow(r){
  if(r.coll===C.config){if(r.id==='einstellungen')settings={...structuredClone(DEFAULT_SETTINGS),...r.data};return;}
  const arr=arrFor(r.coll);if(arr)upsertLocal(arr,{id:r.id,...r.data});
}
function removeLocal(coll,id){
  if(coll===C.anliegen)anliegen=anliegen.filter(x=>x.id!==id);
  if(coll===C.vers)verse=verse.filter(x=>x.id!==id);
  if(coll===C.gebet)gebete=gebete.filter(x=>x.id!==id);
  if(coll===C.gedanke)gedanken=gedanken.filter(x=>x.id!==id);
}
async function loadAll(quiet){
  try{
    const rows=await store.list();
    anliegen=[];verse=[];gebete=[];gedanken=[];settings=structuredClone(DEFAULT_SETTINGS);
    rows.forEach(applyRow);loaded=true;if(!quiet)setBanner('');
  }catch(e){loaded=true;setBanner('Daten konnten nicht geladen werden ('+(e.message||e)+'). Prüfe die Internetverbindung.');}
  render();refreshSheet();
}
async function putDoc(coll,obj){
  const arr=arrFor(coll);const body={...obj};delete body.id;body.geaendert=new Date().toISOString();
  upsertLocal(arr,{...obj,geaendert:body.geaendert});render();
  try{await store.put(coll,obj.id,body);}
  catch(e){setBanner('Speichern fehlgeschlagen ('+((e&&e.message)||'Fehler')+'). Prüfe die Internetverbindung und versuche es erneut.');loadAll(true);throw e;}
}
async function delDoc(coll,id){
  removeLocal(coll,id);render();
  try{await store.del(coll,id);}catch(e){setBanner('Löschen fehlgeschlagen ('+(e.message||e)+').');loadAll(true);throw e;}
}
let setTimer=null;
function saveSettings(){clearTimeout(setTimer);setTimer=setTimeout(async()=>{try{await store.put(C.config,'einstellungen',settings);}catch(e){setBanner('Einstellungen konnten nicht gespeichert werden.');}},500);}

/* ======================= Start & Anmeldung ======================= */
function showScreen(id){['setup','login','app'].forEach(s=>{$('#'+s).hidden=s!==id;});}
async function boot(){
  if(cfg.demo){store=memoryStore;seedDemo();await startApp();setBanner('Demo-Modus: Daten werden nicht gespeichert und sind nach dem Neuladen weg.');return;}
  const ok=cfg.supabaseUrl&&cfg.supabaseAnonKey&&!/DEIN/.test(cfg.supabaseUrl+cfg.supabaseAnonKey);
  if(!ok||!window.supabase){showScreen('setup');return;}
  sb=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey,{auth:{persistSession:true,autoRefreshToken:true}});
  store=supabaseStore;
  sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT'){user=null;anliegen=[];verse=[];gebete=[];gedanken=[];loaded=false;closeSheet();showScreen('login');}});
  const {data}=await sb.auth.getSession();
  if(data&&data.session){user=data.session.user;startApp();}else showScreen('login');
}
let started=false;
async function startApp(){
  showScreen('app');applyHash();render();
  await loadAll();
  if(!started){
    started=true;
    store.subscribe(r=>{applyRow(r);render();refreshSheet();},(c,i)=>{removeLocal(c,i);render();refreshSheet();});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&user)loadAll(true);});
  }
  const h=location.hash.slice(1);
  if(h.startsWith('neu-')){const t=h.slice(4);if(FORMS[t])openForm(t);}
}
$('#loginForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const email=$('#l-email').value.trim(),password=$('#l-pass').value,err=$('#l-err'),btn=$('#l-btn');
  if(!email||!password){err.textContent='Bitte E-Mail und Passwort eingeben.';err.hidden=false;return;}
  btn.disabled=true;btn.textContent='Melde an …';err.hidden=true;
  const {data,error}=await sb.auth.signInWithPassword({email,password});
  btn.disabled=false;btn.textContent='Anmelden';
  if(error){err.textContent=/invalid/i.test(error.message)?'E-Mail oder Passwort stimmt nicht.':'Anmeldung fehlgeschlagen: '+error.message;err.hidden=false;return;}
  user=data.user;$('#l-pass').value='';startApp();
});

/* ======================= Hilfen für die Anzeige ======================= */
function setBanner(t){const b=$('#banner');b.textContent=t;b.hidden=!t;}
let toastTimer=null;
function toast(t){let el=$('.toast');if(!el){el=document.createElement('div');el.className='toast';el.setAttribute('role','status');document.body.appendChild(el);}
  el.textContent=t;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.hidden=true;},2200);}
function hl(text){
  const q=ui.q.trim();if(!q||q.startsWith('#'))return esc(text);
  const t=String(text??'');const lo=norm(t),nq=norm(q);let out='',i=0,j;
  while((j=lo.indexOf(nq,i))>=0){out+=esc(t.slice(i,j))+'<mark>'+esc(t.slice(j,j+q.length))+'</mark>';i=j+q.length;}
  return out+esc(t.slice(i));
}
const tagPills=tags=>(tags||[]).map(t=>`<button type="button" class="pill accent" data-act="tag" data-v="${esc(t)}">#${esc(t)}</button>`).join('');
function anliegenMeta(a){
  const parts=[`<span class="row" style="gap:5px">${dot(a.kategorie)}${esc(kat(a.kategorie).name)}</span>`];
  if((a.personen||[]).length)parts.push(`<span>für ${esc(a.personen.join(', '))}</span>`);
  if(a.status==='aktiv'){
    const n=(a.gebetet||[]).length;parts.push(`<span>${n?`${n}× gebetet, zuletzt ${agoText(lastPrayed(a))}`:'noch nicht gebetet'}</span>`);
    if(a.taeglich)parts.push('<span class="pill gold">täglich</span>');
  }else parts.push(`<span class="pill ${a.status==='erhoert'?'ok':a.status==='anders'?'gold':''}">${STATUS[a.status]}${a.antwort&&a.antwort.datum?' · '+fmtDate(a.antwort.datum):''}</span>`);
  const lv=linkedVerse(a.id).length,lg=linkedGedanken(a.id).length;
  if(lv)parts.push(`<span>${lv} ${lv===1?'Vers':'Verse'}</span>`);
  if(lg)parts.push(`<span>${lg} ${lg===1?'Gedanke':'Gedanken'}</span>`);
  return parts.join('');
}
function anliegenItem(a){
  return `<button type="button" class="item" data-act="open-anliegen" data-id="${esc(a.id)}">
    <span class="t">${hl(a.titel)}</span>
    ${a.text?`<span class="body clamp muted">${hl(a.text)}</span>`:''}
    <span class="meta">${anliegenMeta(a)}</span>
    ${(a.tags||[]).length?`<span class="chips">${tagPills(a.tags)}</span>`:''}
  </button>`;
}
function linkPills(ids){
  return (ids||[]).map(id=>byId(anliegen,id)).filter(Boolean)
    .map(a=>`<button type="button" class="pill" data-act="open-anliegen" data-id="${esc(a.id)}">${dot(a.kategorie)}${esc(a.titel)}</button>`).join('');
}
function verseItem(v){
  return `<button type="button" class="item" data-act="open-vers" data-id="${esc(v.id)}">
    <span class="meta"><b style="color:var(--gold)">${hl(v.stelle)}</b><span>${v.datum?'gezogen '+fmtDate(v.datum):''}</span></span>
    ${v.text?`<span class="body serif clamp" style="font-size:1.05rem">${hl(v.text)}</span>`:''}
    ${v.notiz?`<span class="body clamp muted small">${hl(v.notiz)}</span>`:''}
    ${(v.anliegen||[]).length||(v.tags||[]).length?`<span class="chips">${linkPills(v.anliegen)}${tagPills(v.tags)}</span>`:''}
  </button>`;
}
function gebetItem(g){
  return `<button type="button" class="item" data-act="open-gebet" data-id="${esc(g.id)}">
    <span class="t">${g.favorit?'<span style="color:var(--gold)" aria-label="Favorit">★</span> ':''}${hl(g.titel)}</span>
    <span class="body serif clamp">${hl(g.text)}</span>
    ${g.quelle||(g.tags||[]).length?`<span class="meta">${g.quelle?`<span>${hl(g.quelle)}</span>`:''}${tagPills(g.tags)}</span>`:''}
  </button>`;
}
function gedankeItem(g){
  return `<button type="button" class="item" data-act="open-gedanke" data-id="${esc(g.id)}">
    <span class="meta"><span>${fmtDate(g.datum)}</span></span>
    ${g.titel?`<span class="t">${hl(g.titel)}</span>`:''}
    <span class="body serif clamp">${hl(g.text)}</span>
    ${(g.anliegen||[]).length||(g.tags||[]).length?`<span class="chips">${linkPills(g.anliegen)}${tagPills(g.tags)}</span>`:''}
  </button>`;
}
const emptyBox=(title,text,btn)=>`<div class="empty"><h2>${title}</h2><p>${text}</p>${btn||''}</div>`;

/* ======================= Ansichten ======================= */
function render(){
  document.querySelectorAll('#tabs button').forEach(b=>b.setAttribute('aria-current',!ui.q&&b.dataset.view===ui.view?'page':'false'));
  $('#qClear').hidden=!ui.q;
  const main=$('#main');
  if(!loaded){main.innerHTML='<p class="muted">Lade …</p>';return;}
  if(ui.q.trim()){main.innerHTML=viewSuche();return;}
  main.innerHTML=({heute:viewHeute,anliegen:viewAnliegen,personen:viewPersonen,verse:viewVerse,gebete:viewGebete,gedanken:viewGedanken,erhoert:viewErhoert,einstellungen:viewEinstellungen})[ui.view]();
}

function heuteListe(){
  const t=todayIso();const akt=anliegen.filter(a=>a.status==='aktiv');
  const sortStable=list=>list.sort((a,b)=>(b.taeglich?1:0)-(a.taeglich?1:0)||katIndex(a.kategorie)-katIndex(b.kategorie)||String(a.titel).localeCompare(String(b.titel),'de'));
  const daily=akt.filter(a=>a.taeglich);
  if(settings.heuteModus==='wochenplan'){
    const ks=(settings.wochenplan||{})[String(new Date().getDay())]||[];
    if(ks.length){
      const set=new Set([...daily,...akt.filter(a=>ks.includes(a.kategorie)||prayedToday(a))]);
      let list=sortStable([...set]);
      if(ui.heuteExtra){const rest=akt.filter(a=>!set.has(a)).sort(rotSort);list=list.concat(rest.slice(0,ui.heuteExtra*settings.heuteAnzahl));}
      return {list,info:'Wochenplan: '+ks.map(k=>kat(k).name).join(', ')};
    }
  }
  const n=Math.max(1,Number(settings.heuteAnzahl)||5)*(1+ui.heuteExtra);
  const doneOther=akt.filter(a=>!a.taeglich&&(a.gebetet||[]).includes(t));
  const rest=akt.filter(a=>!a.taeglich&&!(a.gebetet||[]).includes(t)).sort(rotSort);
  const pick=rest.slice(0,Math.max(0,n-doneOther.length));
  return {list:sortStable([...daily,...doneOther,...pick]),info:settings.heuteModus==='wochenplan'?'Für heute ist im Wochenplan nichts eingetragen, deshalb die Anliegen, für die du am längsten nicht gebetet hast':'Die Anliegen, für die du am längsten nicht gebetet hast'};
}
function rotSort(a,b){return lastPrayed(a,true).localeCompare(lastPrayed(b,true))||String(a.erstellt||'').localeCompare(String(b.erstellt||''));}

function onThisDay(){
  const t=todayIso(),md=t.slice(5),y=Number(t.slice(0,4));const out=[];
  const add=(iso,label,act,id,title)=>{if(iso&&iso.slice(5)===md&&Number(iso.slice(0,4))<y)out.push({years:y-Number(iso.slice(0,4)),label,act,id,title});};
  anliegen.forEach(a=>{add(a.erstellt,'Anliegen begonnen','open-anliegen',a.id,a.titel);if(a.antwort)add(a.antwort.datum,STATUS[a.status],'open-anliegen',a.id,a.titel);
    (a.verlauf||[]).forEach(v=>add(v.datum,'Neuigkeit zu','open-anliegen',a.id,a.titel));});
  verse.forEach(v=>add(v.datum,'Vers gezogen','open-vers',v.id,v.stelle));
  gedanken.forEach(g=>add(g.datum,'Gedanke','open-gedanke',g.id,g.titel||String(g.text).slice(0,70)));
  return out.sort((a,b)=>a.years-b.years);
}

function viewHeute(){
  const t=todayIso(),now=new Date();
  const {list,info}=heuteListe();
  const done=list.filter(prayedToday).length;
  const verseDay=verse.length?verse[hashStr(t+'v')%verse.length]:null;
  const favs=gebete.filter(g=>g.favorit);const gpool=favs.length?favs:gebete;
  const gebetDay=gpool.length?gpool[hashStr(t+'g')%gpool.length]:null;
  const ym=t.slice(0,7);
  const daysThisMonth=new Set(anliegen.flatMap(a=>(a.gebetet||[]).filter(d=>d.startsWith(ym)))).size;
  const yr=t.slice(0,4);
  const answeredYear=anliegen.filter(a=>a.status!=='aktiv'&&a.status!=='abgegeben'&&a.antwort&&String(a.antwort.datum).startsWith(yr)).length;
  const otd=onThisDay();
  const aktiv=anliegen.filter(a=>a.status==='aktiv').length;
  const moreAvail=aktiv>list.length;

  let h=`<div class="today-head"><span class="date">${esc(WEEKDAY_LONG[now.getDay()])}, ${esc(fmtDate(t,true).split(', ').slice(1).join(', '))}</span><h2 style="font-size:1.5rem">Heute beten</h2></div>`;
  if(verseDay)h+=`<div class="verse-card" role="button" tabindex="0" data-act="open-vers" data-id="${esc(verseDay.id)}" style="cursor:pointer">
      <span class="ref">${esc(verseDay.stelle)} <span class="muted" style="font-weight:400">· aus deinen Versen</span></span>
      ${verseDay.text?`<blockquote>${esc(verseDay.text)}</blockquote>`:''}</div>`;

  if(!aktiv){
    h+=emptyBox('Noch keine Anliegen','Lege dein erstes Gebetsanliegen an. Hier erscheinen dann jeden Tag die Anliegen, für die du beten möchtest.','<button class="btn primary" type="button" data-new="anliegen">+ Gebetsanliegen</button>');
  }else{
    h+=`<section class="list">
      <div class="spread"><span class="muted small">${esc(info)}</span><span class="small"><b>${done}</b> von ${list.length} gebetet</span></div>
      <div class="progress" aria-hidden="true"><span style="width:${list.length?Math.round(done/list.length*100):0}%"></span></div>
      ${list.map(a=>{const d=prayedToday(a);return `<div class="pray-item${d?' done':''}">
        <button type="button" class="check" data-act="pray" data-id="${esc(a.id)}" aria-pressed="${d}" aria-label="${d?'Als nicht gebetet markieren':'Als gebetet markieren'}">✓</button>
        <div class="main" role="button" tabindex="0" data-act="open-anliegen" data-id="${esc(a.id)}">
          <span class="t">${esc(a.titel)}</span>
          ${a.text?`<span class="clamp muted small" style="white-space:pre-wrap">${esc(a.text)}</span>`:''}
          <span class="meta row small muted" style="gap:4px 10px">${dot(a.kategorie)}${esc(kat(a.kategorie).name)}${(a.personen||[]).length?' · für '+esc(a.personen.join(', ')):''}${a.taeglich?' · <span class="pill gold">täglich</span>':''}</span>
        </div>
      </div>`;}).join('')}
      <div class="row">
        ${done<list.length?'<button class="btn" type="button" data-act="pray-all">Alle als gebetet markieren</button>':''}
        ${moreAvail?'<button class="btn ghost" type="button" data-act="more">Weitere Anliegen dazunehmen</button>':''}
      </div>
    </section>`;
  }
  if(gebetDay)h+=`<section class="card" style="display:flex;flex-direction:column;gap:8px">
      <div class="spread"><h3>${esc(gebetDay.titel)}</h3><button class="btn ghost small" type="button" data-act="open-gebet" data-id="${esc(gebetDay.id)}">Öffnen</button></div>
      <div class="prayer-text">${esc(gebetDay.text)}</div>${gebetDay.quelle?`<span class="muted small">${esc(gebetDay.quelle)}</span>`:''}</section>`;
  if(otd.length)h+=`<section class="card" style="display:flex;flex-direction:column;gap:10px"><h3>Heute vor …</h3>
      ${otd.map(o=>`<button type="button" class="item" style="padding:10px 12px" data-act="${o.act}" data-id="${esc(o.id)}"><span class="meta"><span class="pill gold">vor ${o.years} ${o.years===1?'Jahr':'Jahren'}</span><span>${esc(o.label)}</span></span><span class="serif">${esc(o.title)}</span></button>`).join('')}</section>`;
  h+=`<section class="stats">
      <div class="stat"><b>${daysThisMonth}</b><span>Gebetstage im ${MONTHS_LONG[now.getMonth()]}</span></div>
      <div class="stat"><b>${aktiv}</b><span>aktive Anliegen</span></div>
      <div class="stat"><b>${answeredYear}</b><span>beantwortet ${yr}</span></div>
    </section>`;
  return h;
}

function viewAnliegen(){
  let list=anliegen.slice();
  if(ui.aStatus==='aktiv')list=list.filter(a=>a.status==='aktiv');
  else if(ui.aStatus==='beantwortet')list=list.filter(a=>a.status!=='aktiv');
  if(ui.aKat)list=list.filter(a=>a.kategorie===ui.aKat);
  if(ui.aPerson)list=list.filter(a=>(a.personen||[]).includes(ui.aPerson));
  list.sort((a,b)=>String(b.erstellt||'').localeCompare(String(a.erstellt||''))||String(b.geaendert||'').localeCompare(String(a.geaendert||'')));
  const counts={aktiv:anliegen.filter(a=>a.status==='aktiv').length,beantwortet:anliegen.filter(a=>a.status!=='aktiv').length,alle:anliegen.length};
  let h=`<div class="section-h"><h2>Gebetsanliegen</h2><button class="btn primary" type="button" data-new="anliegen">+ Anliegen</button></div>
    <div class="chips">${[['aktiv','Aktiv'],['beantwortet','Beantwortet'],['alle','Alle']].map(([k,n])=>`<button type="button" class="chip" data-act="a-status" data-v="${k}" aria-pressed="${ui.aStatus===k}">${n} <span class="muted">${counts[k]}</span></button>`).join('')}</div>
    <div class="chips"><button type="button" class="chip" data-act="a-kat" data-v="" aria-pressed="${!ui.aKat}">Alle Kategorien</button>${kats().map(k=>`<button type="button" class="chip" data-act="a-kat" data-v="${esc(k.id)}" aria-pressed="${ui.aKat===k.id}">${dot(k.id)}${esc(k.name)}</button>`).join('')}</div>`;
  if(ui.aPerson)h+=`<div class="chips"><button type="button" class="chip" aria-pressed="true" data-act="a-person" data-v="">für ${esc(ui.aPerson)} ×</button></div>`;
  if(!anliegen.length)return h+emptyBox('Noch keine Anliegen','Wofür betest du gerade? Lege dein erstes Anliegen an.');
  h+=list.length?`<div class="list">${list.map(anliegenItem).join('')}</div>`:`<p class="muted">Keine Anliegen für diese Auswahl.</p>`;
  return h;
}

function viewPersonen(){
  const map=new Map();
  anliegen.filter(a=>ui.pAlle||a.status==='aktiv').forEach(a=>(a.personen||[]).forEach(p=>{if(!map.has(p))map.set(p,[]);map.get(p).push(a);}));
  const names=[...map.keys()].sort((a,b)=>a.localeCompare(b,'de'));
  let h=`<div class="section-h"><h2>Personen</h2><label class="row small"><input type="checkbox" data-act="p-alle" ${ui.pAlle?'checked':''}> auch beantwortete Anliegen</label></div>`;
  if(!names.length)return h+emptyBox('Noch keine Personen','Trage bei einem Anliegen unter „Für wen“ Namen ein. Hier siehst du dann alles, wofür du für einen Menschen betest.');
  h+=`<div class="people">${names.map(n=>{const l=map.get(n).sort((a,b)=>(a.status==='aktiv'?0:1)-(b.status==='aktiv'?0:1)||String(b.erstellt).localeCompare(String(a.erstellt)));
    return `<div class="person"><div class="spread"><h3>${esc(n)}</h3><button type="button" class="btn ghost small" data-act="a-person" data-v="${esc(n)}">${l.length} ›</button></div>
      <ul>${l.map(a=>`<li><button type="button" data-act="open-anliegen" data-id="${esc(a.id)}">${dot(a.kategorie)}<span class="lt">${esc(a.titel)}</span>${a.status!=='aktiv'?`<span class="pill ${a.status==='erhoert'?'ok':''}" style="margin-left:auto">${STATUS[a.status]}</span>`:''}</button></li>`).join('')}</ul></div>`;}).join('')}</div>`;
  return h;
}

function viewVerse(){
  const list=verse.slice().sort((a,b)=>String(b.datum||'').localeCompare(String(a.datum||''))||String(b.geaendert||'').localeCompare(String(a.geaendert||'')));
  const h=`<div class="section-h"><h2>Bibelverse</h2><button class="btn primary" type="button" data-new="vers">+ Vers</button></div>`;
  if(!list.length)return h+emptyBox('Noch keine Verse','Halte Verse fest, die du gezogen hast oder die dich angesprochen haben, und was sie dir sagen.');
  return h+`<div class="list">${list.map(verseItem).join('')}</div>`;
}
function viewGebete(){
  const list=gebete.slice().sort((a,b)=>(b.favorit?1:0)-(a.favorit?1:0)||String(a.titel).localeCompare(String(b.titel),'de'));
  const h=`<div class="section-h"><h2>Gebete</h2><button class="btn primary" type="button" data-new="gebet">+ Gebet</button></div>`;
  if(!list.length)return h+emptyBox('Noch keine Gebete','Sammle eigene und überlieferte Gebete, Psalmen und Liedtexte. Favoriten erscheinen auf der Heute-Seite.');
  return h+`<div class="list">${list.map(gebetItem).join('')}</div>`;
}
function viewGedanken(){
  const list=gedanken.slice().sort((a,b)=>String(b.datum||'').localeCompare(String(a.datum||''))||String(b.geaendert||'').localeCompare(String(a.geaendert||'')));
  const h=`<div class="section-h"><h2>Gedanken</h2><button class="btn primary" type="button" data-new="gedanke">+ Gedanke</button></div>`;
  if(!list.length)return h+emptyBox('Noch keine Gedanken','Dein geistliches Tagebuch: Eindrücke, Fragen, Dank.');
  let out=h,cur='';const groups=[];
  list.forEach(g=>{const m=String(g.datum||'').slice(0,7);if(m!==cur){cur=m;groups.push({m,items:[]});}groups[groups.length-1].items.push(g);});
  out+=groups.map(gr=>`<section class="list"><h3 class="muted small" style="font-family:var(--f-ui);text-transform:uppercase;letter-spacing:.06em">${gr.m?MONTHS_LONG[Number(gr.m.slice(5))-1]+' '+gr.m.slice(0,4):'Ohne Datum'}</h3>${gr.items.map(gedankeItem).join('')}</section>`).join('');
  return out;
}

function viewErhoert(){
  const all=anliegen.filter(a=>a.status!=='aktiv');
  const t=todayIso(),yr=t.slice(0,4),ym=t.slice(0,7);
  const answered=all.filter(a=>a.status==='erhoert'||a.status==='anders');
  const dur=answered.filter(a=>a.erstellt&&a.antwort&&a.antwort.datum).map(a=>Math.max(0,daysBetween(a.erstellt,a.antwort.datum)));
  const avg=dur.length?Math.round(dur.reduce((s,x)=>s+x,0)/dur.length):null;
  let h=`<div class="section-h"><h2>Erhört</h2></div>
    <p class="muted">Deine Chronik: wie Gott geantwortet hat.</p>
    <section class="stats">
      <div class="stat"><b>${answered.length}</b><span>beantwortet insgesamt</span></div>
      <div class="stat"><b>${answered.filter(a=>a.antwort&&String(a.antwort.datum).startsWith(yr)).length}</b><span>in ${yr}</span></div>
      <div class="stat"><b>${answered.filter(a=>a.antwort&&String(a.antwort.datum).startsWith(ym)).length}</b><span>im ${MONTHS_LONG[Number(ym.slice(5))-1]}</span></div>
      ${avg!==null?`<div class="stat"><b>${esc(durationText(avg))}</b><span>durchschnittlich gebetet</span></div>`:''}
    </section>
    <div class="chips">${[['alle','Alle'],['erhoert','Erhört'],['anders','Anders beantwortet'],['abgegeben','Abgegeben']].map(([k,n])=>`<button type="button" class="chip" data-act="e-filter" data-v="${k}" aria-pressed="${ui.eFilter===k}">${n}</button>`).join('')}</div>`;
  const list=all.filter(a=>ui.eFilter==='alle'||a.status===ui.eFilter)
    .sort((a,b)=>String((b.antwort&&b.antwort.datum)||'').localeCompare(String((a.antwort&&a.antwort.datum)||'')));
  if(!all.length)return h+emptyBox('Noch nichts beantwortet','Wenn ein Gebet erhört wurde, öffne das Anliegen und tippe auf „Beantwortet …“. Schreib dazu, wie die Antwort aussah – mit der Zeit entsteht hier eine Chronik der Treue Gottes.');
  if(!list.length)return h+'<p class="muted">Keine Einträge für diese Auswahl.</p>';
  const groups=[];let cur=null;
  list.forEach(a=>{const m=String((a.antwort&&a.antwort.datum)||'').slice(0,7);if(m!==cur){cur=m;groups.push({m,items:[]});}groups[groups.length-1].items.push(a);});
  h+=`<div class="timeline">${groups.map(g=>`<div class="tl-month"><h3>${g.m?MONTHS_LONG[Number(g.m.slice(5))-1]+' '+g.m.slice(0,4):'Ohne Datum'}</h3><div class="list">
    ${g.items.map(a=>{const d=a.erstellt&&a.antwort&&a.antwort.datum?Math.max(0,daysBetween(a.erstellt,a.antwort.datum)):null;
      return `<div class="answer ${a.status}" role="button" tabindex="0" data-act="open-anliegen" data-id="${esc(a.id)}">
        <span class="t">${esc(a.titel)}</span>
        ${a.antwort&&a.antwort.text?`<span class="a">${esc(a.antwort.text)}</span>`:''}
        <span class="meta row small muted" style="gap:4px 10px"><span class="pill ${a.status==='erhoert'?'ok':a.status==='anders'?'gold':''}">${STATUS[a.status]}</span>${a.antwort&&a.antwort.datum?esc(fmtDate(a.antwort.datum)):''}${d!==null?' · '+esc(durationText(d))+' gebetet':''}${(a.gebetet||[]).length?' · '+a.gebetet.length+'× gebetet':''}${(a.personen||[]).length?' · für '+esc(a.personen.join(', ')):''}</span>
      </div>`;}).join('')}</div></div>`).join('')}</div>`;
  return h;
}

function viewSuche(){
  const q=ui.q.trim();const isTag=q.startsWith('#');const nq=norm(isTag?q.slice(1):q);
  const match=(obj,fields)=>isTag?(obj.tags||[]).some(t=>norm(t)===nq):fields.some(f=>{const v=obj[f];return norm(Array.isArray(v)?v.join(' '):v).includes(nq);})
    ||(!isTag&&(obj.tags||[]).some(t=>norm(t).includes(nq)));
  const A=anliegen.filter(a=>match(a,['titel','text','personen'])||(!isTag&&((a.verlauf||[]).some(v=>norm(v.text).includes(nq))||(a.antwort&&norm(a.antwort.text).includes(nq)))));
  const V=verse.filter(v=>match(v,['stelle','text','notiz']));
  const G=gebete.filter(g=>match(g,['titel','text','quelle']));
  const D=gedanken.filter(g=>match(g,['titel','text']));
  const total=A.length+V.length+G.length+D.length;
  let h=`<div class="section-h"><h2>Suche: ${esc(q)}</h2><button class="btn ghost small" type="button" data-act="q-clear">Suche beenden</button></div>`;
  if(!total)return h+'<p class="muted">Nichts gefunden.</p>';
  const sec=(t,arr,fn)=>arr.length?`<section class="list"><h3>${t} <span class="muted small">${arr.length}</span></h3>${arr.map(fn).join('')}</section>`:'';
  return h+sec('Anliegen',A,anliegenItem)+sec('Verse',V,verseItem)+sec('Gebete',G,gebetItem)+sec('Gedanken',D,gedankeItem);
}

let pendingImport=null,confirmLogout=false;
function viewEinstellungen(){
  const ks=kats();
  const wp=settings.wochenplan||{};
  return `<div class="section-h"><h2>Einstellungen</h2></div>
  <section class="card" style="display:flex;flex-direction:column;gap:12px">
    <h3>„Heute beten“</h3>
    <div class="chips">
      <button type="button" class="chip" data-act="s-modus" data-v="rotation" aria-pressed="${settings.heuteModus!=='wochenplan'}">Rotation</button>
      <button type="button" class="chip" data-act="s-modus" data-v="wochenplan" aria-pressed="${settings.heuteModus==='wochenplan'}">Wochenplan</button>
    </div>
    <p class="muted small">${settings.heuteModus==='wochenplan'
      ?'Jeder Wochentag hat seine Kategorien. An Tagen ohne Eintrag gilt die Rotation.'
      :'Jeden Tag die Anliegen, für die du am längsten nicht gebetet hast. So kommt jedes Anliegen regelmäßig dran.'} Anliegen mit „täglich“ erscheinen immer.</p>
    <div class="field" style="max-width:220px"><label for="s-anzahl">Anliegen pro Tag (Rotation)</label><input type="number" id="s-anzahl" min="1" max="50" value="${Number(settings.heuteAnzahl)||5}" data-act="s-anzahl"></div>
    ${settings.heuteModus==='wochenplan'?`<div style="overflow-x:auto"><table class="plan"><thead><tr><th>Kategorie</th>${WEEKDAYS.map(([,n])=>`<th>${n}</th>`).join('')}</tr></thead><tbody>
      ${ks.map(k=>`<tr><td><span class="row" style="gap:6px">${dot(k.id)}${esc(k.name)}</span></td>${WEEKDAYS.map(([d])=>`<td><input type="checkbox" aria-label="${esc(k.name)} am ${WEEKDAY_LONG[d]}" data-act="s-wp" data-k="${esc(k.id)}" data-d="${d}" ${(wp[d]||[]).includes(k.id)?'checked':''}></td>`).join('')}</tr>`).join('')}
    </tbody></table></div>`:''}
  </section>
  <section class="card" style="display:flex;flex-direction:column;gap:10px">
    <h3>Kategorien</h3>
    ${ks.map((k,i)=>`<div class="katrow">${dot(k.id)}<input type="text" value="${esc(k.name)}" aria-label="Name" data-act="k-name" data-i="${i}">
      <select aria-label="Farbe" data-act="k-farbe" data-i="${i}">${PALETTE.map((c,j)=>`<option value="${c}" ${k.farbe===c?'selected':''}>Farbe ${j+1}</option>`).join('')}</select>
      <button type="button" class="btn ghost small" data-act="k-del" data-i="${i}" aria-label="${esc(k.name)} entfernen" ${ks.length<2?'disabled':''}>×</button></div>`).join('')}
    <div><button type="button" class="btn small" data-act="k-add">+ Kategorie</button></div>
    <p class="muted small">Wird eine Kategorie entfernt, behalten ihre Anliegen den Eintrag und erscheinen als „Unbekannt“, bis du sie neu zuordnest.</p>
  </section>
  <section class="card" style="display:flex;flex-direction:column;gap:12px">
    <h3>Darstellung</h3>
    <div class="field"><span class="lbl">Farben</span><div class="chips">${[['auto','Wie das Gerät'],['light','Hell'],['dark','Dunkel']].map(([k,n])=>`<button type="button" class="chip" data-act="look-theme" data-v="${k}" aria-pressed="${look.theme===k}">${n}</button>`).join('')}</div></div>
    <div class="field"><span class="lbl">Schriftgröße</span><div class="chips">${[['normal','Normal'],['gross','Groß'],['sehrgross','Sehr groß']].map(([k,n])=>`<button type="button" class="chip" data-act="look-size" data-v="${k}" aria-pressed="${look.size===k}">${n}</button>`).join('')}</div></div>
    <p class="muted small">Gilt nur auf diesem Gerät.</p>
  </section>
  <section class="card" style="display:flex;flex-direction:column;gap:10px">
    <h3>Daten</h3>
    <p class="muted small">${anliegen.length} Anliegen, ${verse.length} Verse, ${gebete.length} Gebete, ${gedanken.length} Gedanken. Lade ab und zu einen Export als Sicherung herunter.</p>
    <div class="row"><button class="btn" type="button" data-act="export">Export herunterladen</button><button class="btn" type="button" data-act="import">Export importieren …</button></div>
    ${pendingImport?`<div class="confirm"><span>Gefunden: ${pendingImport.text}. Gleichnamige Einträge werden überschrieben. Jetzt importieren?</span>
      <div class="row"><button class="btn primary" type="button" data-act="import-ok">Importieren</button><button class="btn" type="button" data-act="import-no">Abbrechen</button></div></div>`:''}
  </section>
  <section class="card" style="display:flex;flex-direction:column;gap:10px">
    <h3>Konto</h3>
    ${user?`<p class="muted small">Angemeldet als ${esc(user.email||'')}</p>`:''}
    ${confirmLogout?`<div class="confirm"><span>Wirklich abmelden? Der Projektplan auf diesem Gerät wird dabei ebenfalls abgemeldet.</span><div class="row"><button class="btn danger" type="button" data-act="logout-ok">Abmelden</button><button class="btn" type="button" data-act="logout-no">Abbrechen</button></div></div>`
      :'<div><button class="btn" type="button" data-act="logout">Abmelden</button></div>'}
  </section>`;
}

/* ======================= Seitenblatt ======================= */
let sheetStack=[];
function openSheet(entry,replace){if(replace&&sheetStack.length)sheetStack[sheetStack.length-1]=entry;else sheetStack.push(entry);drawSheet();}
function drawSheet(){
  const top=sheetStack[sheetStack.length-1];
  if(!top){$('#shade').hidden=true;document.body.style.overflow='';return;}
  const s=$('#sheet');const wasOpen=!$('#shade').hidden;const st=wasOpen&&top._drawn?s.scrollTop:0;
  s.innerHTML=top.render();$('#shade').hidden=false;document.body.style.overflow='hidden';
  if(top._drawn)s.scrollTop=st;else{s.scrollTop=0;top._drawn=true;const f=s.querySelector('[autofocus]');if(f&&matchMedia('(pointer:fine)').matches)f.focus();}
  if(top.after)top.after(s);
}
function closeSheet(){sheetStack=[];drawSheet();}
function backSheet(){sheetStack.pop();if(sheetStack.length){sheetStack[sheetStack.length-1]._drawn=true;}drawSheet();}
function refreshSheet(){const top=sheetStack[sheetStack.length-1];if(top&&top.kind==='view'){if(top.exists&&!top.exists()){backSheet();return;}drawSheet();}}
function sheetHead(title){
  return `<div class="sheet-h">${sheetStack.length>1?'<button type="button" class="btn ghost small" data-act="sheet-back">‹ Zurück</button>':'<span></span>'}
    <h2 style="flex:1;font-size:1.15rem">${esc(title)}</h2><button type="button" class="btn ghost" data-act="sheet-close" aria-label="Schließen">✕</button></div>`;
}

/* ---- Anliegen: Detail ---- */
let detailUi={};
function openAnliegen(id){detailUi={};openSheet({kind:'view',id,exists:()=>!!byId(anliegen,id),render:()=>renderAnliegenDetail(id)});}
function renderAnliegenDetail(id){
  const a=byId(anliegen,id);if(!a)return sheetHead('Anliegen')+'<div class="sheet-b"><p>Nicht mehr vorhanden.</p></div>';
  const d=prayedToday(a);const lv=linkedVerse(id),lg=linkedGedanken(id);
  const verlauf=(a.verlauf||[]).slice().sort((x,y)=>String(y.datum).localeCompare(String(x.datum)));
  const gebetetN=(a.gebetet||[]).length;
  let h=sheetHead('Gebetsanliegen')+`<div class="sheet-b">
    <div style="display:flex;flex-direction:column;gap:8px">
      <h2 style="font-size:1.45rem">${esc(a.titel)}</h2>
      <div class="meta row small muted" style="gap:4px 12px">${dot(a.kategorie)}${esc(kat(a.kategorie).name)}${(a.personen||[]).length?` · für ${a.personen.map(p=>`<button type="button" class="pill" data-act="a-person-go" data-v="${esc(p)}">${esc(p)}</button>`).join(' ')}`:''}</div>
      ${a.text?`<div class="prayer-text">${esc(a.text)}</div>`:''}
      ${(a.tags||[]).length?`<div class="chips">${tagPills(a.tags)}</div>`:''}
      <p class="muted small">Seit ${a.erstellt?esc(fmtDate(a.erstellt)):'?'}${a.erstellt?` (${esc(agoText(a.erstellt).replace('heute','heute begonnen'))})`:''} · ${gebetetN?`${gebetetN}× gebetet, zuletzt ${esc(agoText(lastPrayed(a)))}`:'noch nicht gebetet'}</p>
    </div>`;
  if(a.status!=='aktiv'){
    h+=`<div class="answer-box ${a.status}"><b>${STATUS[a.status]}${a.antwort&&a.antwort.datum?' am '+esc(fmtDate(a.antwort.datum)):''}</b>
      ${a.antwort&&a.antwort.text?`<div class="a">${esc(a.antwort.text)}</div>`:''}
      ${a.erstellt&&a.antwort&&a.antwort.datum?`<span class="small muted">${esc(durationText(Math.max(0,daysBetween(a.erstellt,a.antwort.datum))))} gebetet</span>`:''}
      <div class="row"><button type="button" class="btn small" data-act="answer-edit">Antwort bearbeiten</button><button type="button" class="btn small ghost" data-act="reactivate" data-id="${esc(id)}">Wieder aktiv</button></div></div>`;
  }else{
    h+=`<div class="row"><button type="button" class="btn ${d?'ok':'primary'}" data-act="pray" data-id="${esc(id)}">${d?'✓ Heute gebetet':'Heute gebetet'}</button>
      <button type="button" class="btn" data-act="answer-edit">Beantwortet …</button></div>`;
  }
  if(detailUi.answer){
    const s=a.status==='aktiv'?'erhoert':a.status;
    h+=`<div class="inline-form" id="ansForm"><b>Wie wurde das Gebet beantwortet?</b>
      <div class="chips">${['erhoert','anders','abgegeben'].map(k=>`<label class="chip"><input type="radio" name="ans-st" value="${k}" ${s===k?'checked':''}> ${STATUS[k]}</label>`).join('')}</div>
      <span class="muted small" id="ansHint">${STATUS_HINT[s]}</span>
      <input type="date" id="ans-datum" value="${esc((a.antwort&&a.antwort.datum)||todayIso())}" aria-label="Datum">
      <textarea id="ans-text" placeholder="Was ist geschehen? Wie hat Gott geantwortet?">${esc((a.antwort&&a.antwort.text)||'')}</textarea>
      <div class="row"><button type="button" class="btn primary" data-act="answer-save" data-id="${esc(id)}">Speichern</button><button type="button" class="btn" data-act="answer-cancel">Abbrechen</button></div></div>`;
  }
  h+=`<div class="detail-block"><div class="spread"><h3>Verlauf</h3>${detailUi.log?'':'<button type="button" class="btn small" data-act="log-new">+ Neuigkeit</button>'}</div>
    ${detailUi.log?`<div class="inline-form"><input type="date" id="log-datum" value="${todayIso()}" aria-label="Datum"><textarea id="log-text" placeholder="Was hat sich getan? z. B. „OP gut verlaufen“, „noch keine Veränderung“" autofocus></textarea>
      <div class="row"><button type="button" class="btn primary" data-act="log-save" data-id="${esc(id)}">Hinzufügen</button><button type="button" class="btn" data-act="log-cancel">Abbrechen</button></div></div>`:''}
    ${verlauf.length?`<div class="log">${verlauf.map(v=>`<div class="log-e"><span class="d">${esc(fmtDate(v.datum))}</span><span class="x">${esc(v.text)}</span><button type="button" class="rm" data-act="log-del" data-id="${esc(id)}" data-v="${esc(v.id)}" aria-label="Eintrag entfernen">×</button></div>`).join('')}</div>`
      :(detailUi.log?'':'<p class="muted small">Noch keine Einträge. Halte fest, wie sich die Sache entwickelt.</p>')}
  </div>
  <div class="detail-block"><div class="spread"><h3>Verse &amp; Gedanken dazu</h3><div class="row"><button type="button" class="btn small" data-act="link-new" data-t="vers" data-id="${esc(id)}">+ Vers</button><button type="button" class="btn small" data-act="link-new" data-t="gedanke" data-id="${esc(id)}">+ Gedanke</button></div></div>
    ${lv.length||lg.length?`<div class="list">${lv.map(verseItem).join('')}${lg.map(gedankeItem).join('')}</div>`:'<p class="muted small">Noch nichts verknüpft. Kam dir beim Beten für dieses Anliegen ein Vers oder Gedanke? Füge ihn hier hinzu.</p>'}
  </div>
  </div>
  <div class="sheet-f"><button type="button" class="btn" data-act="edit" data-t="anliegen" data-id="${esc(id)}">Bearbeiten</button></div>`;
  return h;
}

/* ---- Vers / Gebet / Gedanke: Lesen ---- */
function openRead(type,id){
  const arr={vers:verse,gebet:gebete,gedanke:gedanken}[type];
  openSheet({kind:'view',exists:()=>!!byId(arr,id),render:()=>{
    const x=byId(arr,id);if(!x)return sheetHead('')+'<div class="sheet-b"><p>Nicht mehr vorhanden.</p></div>';
    let body='';
    if(type==='vers')body=`<span style="color:var(--gold);font-weight:600">${esc(x.stelle)}</span>
      ${x.text?`<div class="verse-card"><blockquote>${esc(x.text)}</blockquote></div>`:''}
      ${x.notiz?`<div class="detail-block"><h3>Was er mir sagt</h3><div class="prayer-text">${esc(x.notiz)}</div></div>`:''}
      ${x.datum?`<p class="muted small">Gezogen am ${esc(fmtDate(x.datum,true))}</p>`:''}`;
    if(type==='gebet')body=`<h2 style="font-size:1.45rem">${x.favorit?'<span style="color:var(--gold)">★</span> ':''}${esc(x.titel)}</h2>
      <div class="prayer-text" style="font-size:1.15rem">${esc(x.text)}</div>${x.quelle?`<p class="muted small">${esc(x.quelle)}</p>`:''}`;
    if(type==='gedanke')body=`<p class="muted small">${esc(fmtDate(x.datum,true))}</p>${x.titel?`<h2 style="font-size:1.4rem">${esc(x.titel)}</h2>`:''}<div class="prayer-text">${esc(x.text)}</div>`;
    const links=(x.anliegen||[]).filter(i=>byId(anliegen,i));
    return sheetHead({vers:'Bibelvers',gebet:'Gebet',gedanke:'Gedanke'}[type])+`<div class="sheet-b">${body}
      ${(x.tags||[]).length?`<div class="chips">${tagPills(x.tags)}</div>`:''}
      ${links.length?`<div class="detail-block"><h3>Gehört zu</h3><div class="list">${links.map(i=>anliegenItem(byId(anliegen,i))).join('')}</div></div>`:''}
      </div><div class="sheet-f"><button type="button" class="btn" data-act="edit" data-t="${type}" data-id="${esc(id)}">Bearbeiten</button>
      ${type==='gebet'?`<button type="button" class="btn ghost" data-act="fav" data-id="${esc(id)}">${x.favorit?'★ Favorit':'☆ Als Favorit'}</button>`:''}</div>`;
  }});
}

/* ---- Formulare ---- */
const FORMS={
  anliegen:{coll:C.anliegen,arr:()=>anliegen,title:'Gebetsanliegen',blank:()=>({titel:'',text:'',personen:[],kategorie:kats()[0].id,tags:[],taeglich:false,status:'aktiv',erstellt:todayIso(),gebetet:[],verlauf:[],antwort:null}),
    fields:x=>`${fText('titel','Anliegen',x.titel,'z. B. Heilung für Oma, neue Stelle, Frieden in …',true)}
      ${fArea('text','Beschreibung',x.text,'Worum geht es? Was erbittest du?')}
      ${fList('personen','Für wen',x.personen,allPersons(),'Namen mit Komma trennen')}
      <div class="two"><div class="field"><label for="f-kategorie">Kategorie</label><select id="f-kategorie">${kats().map(k=>`<option value="${esc(k.id)}" ${x.kategorie===k.id?'selected':''}>${esc(k.name)}</option>`).join('')}${x.kategorie&&!kats().some(k=>k.id===x.kategorie)?`<option value="${esc(x.kategorie)}" selected>Unbekannt</option>`:''}</select></div>
      ${fDate('erstellt','Bete dafür seit',x.erstellt)}</div>
      <label class="row"><input type="checkbox" id="f-taeglich" ${x.taeglich?'checked':''}> Jeden Tag in „Heute beten“ zeigen</label>
      ${fList('tags','Schlagwörter',x.tags,allTags(),'mit Komma trennen, optional')}`,
    read:()=>{const t=val('titel');if(!t)return'Bitte gib dem Anliegen einen Titel.';
      return {titel:t,text:val('text'),personen:splitList(val('personen')),kategorie:val('kategorie'),erstellt:val('erstellt')||todayIso(),taeglich:$('#f-taeglich').checked,tags:splitList(val('tags'))};}},
  vers:{coll:C.vers,arr:()=>verse,title:'Bibelvers',blank:()=>({stelle:'',text:'',datum:todayIso(),notiz:'',tags:[],anliegen:[]}),
    fields:x=>`<div class="two">${fText('stelle','Bibelstelle',x.stelle,'z. B. Psalm 23,1',true)}${fDate('datum','Gezogen am',x.datum)}</div>
      ${fArea('text','Text',x.text,'Der Vers im Wortlaut')}
      ${fArea('notiz','Was er mir sagt',x.notiz,'Dein Gedanke zu diesem Vers (optional)')}
      ${fLinks(x.anliegen)}${fList('tags','Schlagwörter',x.tags,allTags(),'mit Komma trennen, optional')}`,
    read:()=>{const s=val('stelle');if(!s)return'Bitte gib die Bibelstelle an.';
      return {stelle:s,text:val('text'),datum:val('datum'),notiz:val('notiz'),anliegen:readLinks(),tags:splitList(val('tags'))};}},
  gebet:{coll:C.gebet,arr:()=>gebete,title:'Gebet',blank:()=>({titel:'',text:'',quelle:'',favorit:false,tags:[]}),
    fields:x=>`${fText('titel','Titel',x.titel,'z. B. Vaterunser, Morgengebet, Psalm 139',true)}
      ${fArea('text','Gebet',x.text,'',false,'min-height:220px')}
      ${fText('quelle','Quelle',x.quelle,'z. B. eigenes Gebet, Dietrich Bonhoeffer, Gotteslob 6')}
      <label class="row"><input type="checkbox" id="f-favorit" ${x.favorit?'checked':''}> Favorit (erscheint auf der Heute-Seite)</label>
      ${fList('tags','Schlagwörter',x.tags,allTags(),'mit Komma trennen, optional')}`,
    read:()=>{const t=val('titel'),x=val('text');if(!t||!x)return'Bitte Titel und Text eingeben.';
      return {titel:t,text:x,quelle:val('quelle'),favorit:$('#f-favorit').checked,tags:splitList(val('tags'))};}},
  gedanke:{coll:C.gedanke,arr:()=>gedanken,title:'Gedanke',blank:()=>({datum:todayIso(),titel:'',text:'',tags:[],anliegen:[]}),
    fields:x=>`<div class="two">${fDate('datum','Datum',x.datum)}${fText('titel','Überschrift',x.titel,'optional')}</div>
      ${fArea('text','Gedanke',x.text,'Was bewegt dich? Eindrücke, Fragen, Dank …',true,'min-height:200px')}
      ${fLinks(x.anliegen)}${fList('tags','Schlagwörter',x.tags,allTags(),'mit Komma trennen, optional')}`,
    read:()=>{const x=val('text');if(!x)return'Bitte schreib deinen Gedanken auf.';
      return {datum:val('datum')||todayIso(),titel:val('titel'),text:x,anliegen:readLinks(),tags:splitList(val('tags'))};}}
};
const val=k=>{const el=$('#f-'+k);return el?el.value.trim():'';};
const fText=(k,l,v,ph,af)=>`<div class="field"><label for="f-${k}">${l}</label><input type="text" id="f-${k}" value="${esc(v)}" placeholder="${esc(ph||'')}" ${af?'autofocus':''}></div>`;
const fDate=(k,l,v)=>`<div class="field"><label for="f-${k}">${l}</label><input type="date" id="f-${k}" value="${esc(v||'')}"></div>`;
const fArea=(k,l,v,ph,af,st)=>`<div class="field"><label for="f-${k}">${l}</label><textarea id="f-${k}" placeholder="${esc(ph||'')}" ${af?'autofocus':''} ${st?`style="${st}"`:''}>${esc(v||'')}</textarea></div>`;
const fList=(k,l,v,sugg,hint)=>`<div class="field"><label for="f-${k}">${l}</label><input type="text" id="f-${k}" value="${esc((v||[]).join(', '))}" autocomplete="off">
  ${hint?`<span class="hint">${esc(hint)}</span>`:''}
  ${sugg.length?`<div class="sugg">${sugg.slice(0,30).map(s=>`<button type="button" data-act="sugg" data-k="${k}" data-v="${esc(s)}">+ ${esc(s)}</button>`).join('')}</div>`:''}</div>`;
function fLinks(sel){
  sel=sel||[];
  const list=anliegen.filter(a=>a.status==='aktiv'||sel.includes(a.id))
    .sort((a,b)=>(sel.includes(b.id)?1:0)-(sel.includes(a.id)?1:0)||String(a.titel).localeCompare(String(b.titel),'de'));
  if(!list.length)return'';
  return `<div class="field"><span class="lbl">Gehört zu Anliegen</span><div class="checklist" id="f-links">${list.map(a=>`<label><input type="checkbox" value="${esc(a.id)}" ${sel.includes(a.id)?'checked':''}>${dot(a.kategorie)}<span>${esc(a.titel)}</span></label>`).join('')}</div></div>`;
}
const readLinks=()=>[...document.querySelectorAll('#f-links input:checked')].map(i=>i.value);

let formState=null;
function formFoot(){
  return formState.confirmDel
    ?`<div class="confirm" style="width:100%"><span>Wirklich löschen? Das kann nicht rückgängig gemacht werden.</span><div class="row"><button type="button" class="btn danger" data-act="del-ok">Löschen</button><button type="button" class="btn" data-act="del-no">Abbrechen</button></div></div>`
    :`<div class="row"><button type="submit" form="theForm" class="btn primary">Speichern</button><button type="button" class="btn" data-act="sheet-back">Abbrechen</button></div>
      ${formState.id?'<button type="button" class="btn danger" data-act="del">Löschen</button>':''}`;
}
function openForm(type,id,preset){
  const F=FORMS[type];const existing=id?byId(F.arr(),id):null;
  const x=existing?structuredClone(existing):{...F.blank(),...(preset||{})};
  const fs={type,id:existing?existing.id:null,confirmDel:false};
  openSheet({kind:'form',fs,render:()=>sheetHead((existing?'':'Neu: ')+F.title)+`<form class="sheet-b" id="theForm" novalidate>${F.fields(x)}</form><div class="sheet-f" id="formFoot"></div>`,
    after:s=>{formState=fs;$('#formFoot').innerHTML=formFoot();s.querySelector('#theForm').addEventListener('submit',e=>{e.preventDefault();submitForm();});}
  });
}
function redrawFoot(){const f=$('#formFoot');if(f)f.innerHTML=formFoot();}
async function submitForm(){
  const F=FORMS[formState.type];const r=F.read();
  if(typeof r==='string'){const el=$('#theForm .err')||Object.assign(document.createElement('p'),{className:'err'});el.textContent=r;$('#theForm').appendChild(el);el.scrollIntoView({block:'nearest'});return;}
  const existing=formState.id?byId(F.arr(),formState.id):null;
  const obj=existing?{...existing,...r}:{...F.blank(),...r,id:uid()};
  const wasNew=!existing,type=formState.type;
  try{await putDoc(F.coll,obj);}catch(e){return;}
  backSheet();
  if(wasNew&&sheetStack.length===0){
    if(type==='anliegen')openAnliegen(obj.id);
    toast(F.title+' gespeichert');
  }else toast('Gespeichert');
}

/* ======================= Aktionen ======================= */
async function togglePray(id){
  const a=byId(anliegen,id);if(!a)return;const t=todayIso();
  const g=new Set(a.gebetet||[]);const was=g.has(t);if(was)g.delete(t);else g.add(t);
  await putDoc(C.anliegen,{...a,gebetet:[...g].sort()}).catch(()=>{});refreshSheet();
}
async function prayAll(){
  const t=todayIso();const {list}=heuteListe();
  for(const a of list.filter(x=>!prayedToday(x)))await putDoc(C.anliegen,{...a,gebetet:[...new Set([...(a.gebetet||[]),t])].sort()}).catch(()=>{});
  toast('Amen.');
}
function setView(v){ui.view=VIEWS.includes(v)?v:'heute';ui.q='';$('#q').value='';if(location.hash.slice(1)!==ui.view)history.replaceState(null,'','#'+ui.view);render();window.scrollTo(0,0);}
function applyHash(){const h=location.hash.slice(1);if(VIEWS.includes(h))ui.view=h;}
window.addEventListener('hashchange',()=>{applyHash();render();});

document.addEventListener('click',async e=>{
  const t=e.target.closest('[data-act],[data-new],[data-view]');
  if(!t){if(!e.target.closest('#fab'))$('#fabMenu').hidden=true;return;}
  if(t.dataset.view){setView(t.dataset.view);return;}
  if(t.dataset.new){$('#fabMenu').hidden=true;$('#fabBtn').setAttribute('aria-expanded','false');openForm(t.dataset.new);return;}
  const act=t.dataset.act,id=t.dataset.id,v=t.dataset.v;
  if(t.tagName==='INPUT'&&t.type!=='button')return; // Eingaben über change-Ereignis
  switch(act){
    case 'open-anliegen':openAnliegen(id);break;
    case 'open-vers':openRead('vers',id);break;
    case 'open-gebet':openRead('gebet',id);break;
    case 'open-gedanke':openRead('gedanke',id);break;
    case 'pray':e.stopPropagation();await togglePray(id);break;
    case 'pray-all':await prayAll();break;
    case 'more':ui.heuteExtra++;render();break;
    case 'tag':e.stopPropagation();closeSheet();ui.q='#'+v;$('#q').value=ui.q;render();window.scrollTo(0,0);break;
    case 'q-clear':ui.q='';$('#q').value='';render();break;
    case 'a-status':ui.aStatus=v;saveUi();render();break;
    case 'a-kat':ui.aKat=v;render();break;
    case 'a-person':ui.aPerson=v;if(v)ui.aStatus='alle';setView('anliegen');break;
    case 'a-person-go':closeSheet();ui.aPerson=v;ui.aStatus='alle';setView('anliegen');break;
    case 'e-filter':ui.eFilter=v;render();break;
    case 'sheet-close':closeSheet();break;
    case 'sheet-back':backSheet();break;
    case 'edit':openForm(t.dataset.t,id);break;
    case 'fav':{const g=byId(gebete,id);if(g)await putDoc(C.gebet,{...g,favorit:!g.favorit}).catch(()=>{});refreshSheet();break;}
    case 'del':formState.confirmDel=true;redrawFoot();break;
    case 'del-no':formState.confirmDel=false;redrawFoot();break;
    case 'del-ok':{const coll=FORMS[formState.type].coll,fid=formState.id;
      sheetStack.pop();
      try{await delDoc(coll,fid);}catch(err){drawSheet();break;}
      while(sheetStack.length&&sheetStack[sheetStack.length-1].exists&&!sheetStack[sheetStack.length-1].exists())sheetStack.pop();
      drawSheet();toast('Gelöscht');break;}
    case 'sugg':{const inp=$('#f-'+t.dataset.k);const cur=splitList(inp.value);if(!cur.includes(v))cur.push(v);inp.value=cur.join(', ');t.remove();break;}
    case 'answer-edit':detailUi.answer=true;drawSheet();setTimeout(()=>{const f=$('#ansForm');if(f)f.scrollIntoView({block:'nearest',behavior:'smooth'});},30);break;
    case 'answer-cancel':detailUi.answer=false;drawSheet();break;
    case 'answer-save':{const a=byId(anliegen,id);if(!a)break;const st=(document.querySelector('input[name="ans-st"]:checked')||{}).value||'erhoert';
      detailUi.answer=false;await putDoc(C.anliegen,{...a,status:st,antwort:{datum:$('#ans-datum').value||todayIso(),text:$('#ans-text').value.trim()}}).catch(()=>{});
      drawSheet();toast(st==='erhoert'?'Gott sei Dank!':'Gespeichert');break;}
    case 'reactivate':{const a=byId(anliegen,id);if(a)await putDoc(C.anliegen,{...a,status:'aktiv'}).catch(()=>{});drawSheet();break;}
    case 'log-new':detailUi.log=true;drawSheet();setTimeout(()=>{const x=$('#log-text');if(x)x.focus();},30);break;
    case 'log-cancel':detailUi.log=false;drawSheet();break;
    case 'log-save':{const a=byId(anliegen,id);const txt=$('#log-text').value.trim();if(!a||!txt)break;
      detailUi.log=false;await putDoc(C.anliegen,{...a,verlauf:[...(a.verlauf||[]),{id:uid(),datum:$('#log-datum').value||todayIso(),text:txt}]}).catch(()=>{});drawSheet();break;}
    case 'log-del':{const a=byId(anliegen,id);if(!a)break;if(!confirm('Diesen Verlaufseintrag entfernen?'))break;
      await putDoc(C.anliegen,{...a,verlauf:(a.verlauf||[]).filter(x=>x.id!==v)}).catch(()=>{});drawSheet();break;}
    case 'link-new':openForm(t.dataset.t,null,{anliegen:[id]});break;
    case 's-modus':settings.heuteModus=v;saveSettings();render();break;
    case 'k-add':{const ks=kats().slice();ks.push({id:'k'+uid(),name:'Neue Kategorie',farbe:PALETTE[ks.length%PALETTE.length]});settings.kategorien=ks;saveSettings();render();
      const ins=document.querySelectorAll('[data-act="k-name"]');const last=ins[ins.length-1];if(last){last.focus();last.select();}break;}
    case 'k-del':{const ks=kats().slice();if(ks.length<2)break;const k=ks[Number(t.dataset.i)];
      const n=anliegen.filter(a=>a.kategorie===k.id).length;
      if(n&&!confirm(`${n} Anliegen gehören zu „${k.name}“. Kategorie trotzdem entfernen?`))break;
      ks.splice(Number(t.dataset.i),1);settings.kategorien=ks;saveSettings();render();break;}
    case 'look-theme':look.theme=v;applyLook();render();break;
    case 'look-size':look.size=v;applyLook();render();break;
    case 'export':exportData();break;
    case 'import':$('#importFile').click();break;
    case 'import-no':pendingImport=null;render();break;
    case 'import-ok':{const rows=pendingImport.rows;pendingImport=null;
      try{await store.putMany(rows);await loadAll();toast('Import abgeschlossen');}catch(err){setBanner('Import fehlgeschlagen ('+(err.message||err)+').');}render();break;}
    case 'logout':confirmLogout=true;render();break;
    case 'logout-no':confirmLogout=false;render();break;
    case 'logout-ok':confirmLogout=false;await store.signOut();break;
  }
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&sheetStack.length){backSheet();return;}
  if((e.key==='Enter'||e.key===' ')&&e.target.matches('[role="button"][data-act]')){e.preventDefault();e.target.click();}
});
document.addEventListener('change',e=>{
  const t=e.target;const act=t.dataset&&t.dataset.act;
  if(t.name==='ans-st'){const h=$('#ansHint');if(h)h.textContent=STATUS_HINT[t.value];return;}
  if(!act)return;
  if(act==='p-alle'){ui.pAlle=t.checked;saveUi();render();}
  if(act==='s-anzahl'){settings.heuteAnzahl=Math.min(50,Math.max(1,Number(t.value)||5));saveSettings();}
  if(act==='s-wp'){const wp={...(settings.wochenplan||{})};const d=t.dataset.d;const s=new Set(wp[d]||[]);t.checked?s.add(t.dataset.k):s.delete(t.dataset.k);wp[d]=[...s];settings.wochenplan=wp;saveSettings();}
  if(act==='k-name'){const ks=kats().slice();const i=Number(t.dataset.i);ks[i]={...ks[i],name:t.value.trim()||ks[i].name};settings.kategorien=ks;saveSettings();}
  if(act==='k-farbe'){const ks=kats().slice();const i=Number(t.dataset.i);ks[i]={...ks[i],farbe:t.value};settings.kategorien=ks;saveSettings();render();}
});
$('#shade').addEventListener('click',e=>{if(e.target.id==='shade')closeSheet();});
$('#fabBtn').addEventListener('click',()=>{const m=$('#fabMenu');m.hidden=!m.hidden;$('#fabBtn').setAttribute('aria-expanded',String(!m.hidden));});
let qTimer=null;
$('#q').addEventListener('input',e=>{clearTimeout(qTimer);qTimer=setTimeout(()=>{ui.q=e.target.value;render();},150);});
$('#qClear').addEventListener('click',()=>{ui.q='';$('#q').value='';render();$('#q').focus();});

/* ======================= Export / Import ======================= */
function exportData(){
  const rows=[...anliegen.map(x=>[C.anliegen,x]),...verse.map(x=>[C.vers,x]),...gebete.map(x=>[C.gebet,x]),...gedanken.map(x=>[C.gedanke,x])]
    .map(([coll,x])=>{const d={...x};delete d.id;return {coll,id:x.id,data:d};});
  rows.push({coll:C.config,id:'einstellungen',data:settings});
  const blob=new Blob([JSON.stringify({format:'gebetsbuch-export',version:1,exportiert:todayIso(),rows},null,1)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`gebetsbuch-export-${todayIso()}.json`;
  document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);
}
$('#importFile').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{
    const d=JSON.parse(await f.text());
    if(!d||d.format!=='gebetsbuch-export'||!Array.isArray(d.rows))throw new Error('Das ist keine Export-Datei des Gebetsbuchs.');
    const rows=d.rows.filter(r=>r&&typeof r.id==='string'&&Object.values(C).includes(r.coll)&&r.data&&typeof r.data==='object');
    const n=c=>rows.filter(r=>r.coll===c).length;
    pendingImport={rows,text:`${n(C.anliegen)} Anliegen, ${n(C.vers)} Verse, ${n(C.gebet)} Gebete, ${n(C.gedanke)} Gedanken`};
    setView('einstellungen');
  }catch(err){setBanner('Import nicht möglich: '+(err.message||err));}
});

/* ======================= Demo-Daten ======================= */
function seedDemo(){
  const t=todayIso();const back=n=>{const d=new Date();d.setDate(d.getDate()-n);return isoOf(d);};
  const rows=[
    {coll:C.anliegen,id:'a1',data:{titel:'Genesung für Oma',text:'Nach der Hüft-OP gut heilen und wieder laufen können.',personen:['Oma'],kategorie:'familie',tags:['Gesundheit'],taeglich:true,status:'aktiv',erstellt:back(20),gebetet:[back(3),back(1)],verlauf:[{id:'v1',datum:back(10),text:'OP ist gut verlaufen.'}],antwort:null}},
    {coll:C.anliegen,id:'a2',data:{titel:'Weisheit für die Entscheidung im Job',text:'',personen:[],kategorie:'arbeit',tags:[],taeglich:false,status:'aktiv',erstellt:back(40),gebetet:[back(9)],verlauf:[],antwort:null}},
    {coll:C.anliegen,id:'a3',data:{titel:'Jugendfreizeit im Sommer',text:'Bewahrung und offene Herzen.',personen:['Jugendgruppe'],kategorie:'gemeinde',tags:[],taeglich:false,status:'aktiv',erstellt:back(5),gebetet:[],verlauf:[],antwort:null}},
    {coll:C.anliegen,id:'a4',data:{titel:'Wohnung für Lena',text:'',personen:['Lena'],kategorie:'freunde',tags:[],taeglich:false,status:'erhoert',erstellt:back(120),gebetet:[back(100),back(80)],verlauf:[],antwort:{datum:back(30),text:'Sie hat eine Wohnung ganz in der Nähe ihrer Arbeit bekommen – sogar mit Garten.'}}},
    {coll:C.vers,id:'v1',data:{stelle:'Psalm 23,1',text:'Der HERR ist mein Hirte, mir wird nichts mangeln.',datum:t,notiz:'Ich muss heute nicht alles selbst in der Hand haben.',tags:[],anliegen:['a2']}},
    {coll:C.gebet,id:'g1',data:{titel:'Vaterunser',text:'Vater unser im Himmel,\ngeheiligt werde dein Name.\nDein Reich komme.\nDein Wille geschehe,\nwie im Himmel, so auf Erden.\nUnser tägliches Brot gib uns heute.\nUnd vergib uns unsere Schuld,\nwie auch wir vergeben unsern Schuldigern.\nUnd führe uns nicht in Versuchung,\nsondern erlöse uns von dem Bösen.\nDenn dein ist das Reich und die Kraft\nund die Herrlichkeit in Ewigkeit.\nAmen.',quelle:'Matthäus 6,9–13',favorit:true,tags:[]}},
    {coll:C.gedanke,id:'d1',data:{datum:back(2),titel:'Stille am Morgen',text:'Heute früh zehn Minuten nur still gewesen. Es tut gut, nicht gleich mit Bitten anzufangen.',tags:['Stille'],anliegen:[]}}
  ];
  memoryStore.putMany(rows);
}

boot();
})();
