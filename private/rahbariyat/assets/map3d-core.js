'use strict';
/*
 * Rahbariyat dashboardi — sof mantiq (DOM va three.js'siz), Node'da test qilinadi.
 * - hudud / muassasa turini aniqlash
 * - KPI, QR, murojaat va hisobot qatorlarini muassasaga bog'lash
 * - dashboard ko'rsatkichlari: taqsimot, hudud reytingi, ogohlantirishlar, dinamika, kunlik oqim
 * - muassasalarni o'z tumani chegarasi ichida teng yoyib joylashtirish
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.Map3dCore=factory();
})(typeof self!=='undefined'?self:this,function(){

const norm=s=>String(s??'').toLowerCase().replace(/[‘’ʻʼ`´]/g,"'").replace(/[^a-z0-9а-яёўқғҳ' ]/gi,' ').replace(/\s+/g,' ').trim();
const same=(a,b)=>norm(a)===norm(b);

const DISTRICTS={olot:'Olot',jondor:'Jondor',peshku:'Peshku',qorovulbozor:'Qorovulbozor',romitan:'Romitan',vobkent:'Vobkent',shofirkon:'Shofirkon',gijduvon:"G'ijduvon",qorakol:"Qorako'l",buxoro:'Buxoro',kogon:'Kogon'};
const CITY_RE=/shahri|shahar|shaxar/;

function districtBase(value){
  return norm(value).replace(/\b(tumani|tuman|shahri|shahar|shaxar)\b/g,' ').replace(/'/g,'').replace(/\s+/g,' ').trim();
}

/** Hudud kaliti: Olot, Jondor, ..., "Buxoro tumani", "Buxoro shahri", "Kogon tumani", "Kogon shahri". */
function districtKey(district,name){
  const raw=norm(district);
  const base=districtBase(district);
  let found=DISTRICTS[base];
  if(!found){
    for(const k of Object.keys(DISTRICTS)){if(base.includes(k)){found=DISTRICTS[k];break}}
  }
  if(!found)return null;
  if(found==='Buxoro'||found==='Kogon'){
    const nm=norm(name);
    const city=CITY_RE.test(raw)||(!/tuman/.test(raw)&&(CITY_RE.test(nm)||/\bshtb\b/.test(nm)));
    return found+(city?' shahri':' tumani');
  }
  return found;
}

/** Muassasa turi: DPM | TTB | SHTB | OP | OShP | X (boshqa). */
function typeKey(type,name){
  for(const text of [norm(type),norm(name)]){
    if(!text)continue;
    if(/\bshtb\b|shahar tibbiyot birlashma/.test(text))return 'SHTB';
    if(/\bttb\b|tuman tibbiyot birlashma/.test(text))return 'TTB';
    if(/\boshp\b|shifokorlik punkt/.test(text))return 'OShP';
    if(/\bop\b|oilaviy poliklinika/.test(text))return 'OP';
    if(/\bdpm\b/.test(text))return 'DPM';
  }
  return 'X';
}

function scoreClass(score){
  if(score===null||score===undefined||score===''||Number.isNaN(Number(score)))return 'none';
  const n=Number(score);
  return n<65?'bad':n<80?'warn':'good';
}

const TYPE_ORDER=['SHTB','TTB','DPM','OP','OShP','X'];
const CLASSES=['good','warn','bad','none'];
/** Muassasa hisobotining bo'limlari (public/kabinet.js dagi SECTION_DEFS bilan bir xil). */
const REPORT_SECTIONS=['umumiy','kadrlar','it-infratuzilma'];
/** KPI yo'nalishlari: ko'rsatiladigan nom va (manba bermasa) standart vazn. */
const PARTS=[
  {key:'ijro',label:'Ijro intizomi',weight:10.3},
  {key:'birlamchi',label:'Birlamchi yordam',weight:29.4},
  {key:'statsionar',label:'Statsionar',weight:23.5},
  {key:'raqam',label:'Raqamlashtirish',weight:13.3},
  {key:'moliya',label:'Moliya',weight:23.5}
];
/** "Keskin pasayish" ogohlantirishi: oldingi oyga nisbatan shuncha va undan ko'p ball. */
const DROP_POINTS=10;

const num=v=>{const n=Number(v);return Number.isFinite(n)?n:0};
const roundTo=(v,d=1)=>v===null||v===undefined||!Number.isFinite(Number(v))?null:Math.round(Number(v)*10**d)/10**d;

/** /api/reports qatorlarini muassasa bo'yicha yig'adi. unique(institution_id,period,section) — takrorlar e'tiborsiz. */
function indexReports(rows){
  const m=new Map();
  for(const r of Array.isArray(rows)?rows:[]){
    const id=String(r?.institution_id??'');if(!id)continue;
    const sec=String(r.section||'');if(!sec)continue;
    let e=m.get(id);if(!e){e={submitted:0,draft:0,complete:false,sections:{}};m.set(id,e)}
    if(e.sections[sec])continue;
    const st=r.status==='submitted'?'submitted':'draft';
    const p=r.payload&&typeof r.payload==='object'&&!Array.isArray(r.payload)?r.payload:{};
    e.sections[sec]={status:st,metric:String(p.metric??'').slice(0,200),note:String(p.note??'').slice(0,400),at:r.submitted_at||r.updated_at||null};
    if(REPORT_SECTIONS.includes(sec)){if(st==='submitted')e.submitted++;else e.draft++}
  }
  for(const e of m.values())e.complete=REPORT_SECTIONS.every(s=>e.sections[s]?.status==='submitted');
  return m;
}

/** Reyestr + KPI + QR + murojaat (+ hisobot) qatorlarini bitta muassasa ro'yxatiga birlashtiradi. */
function buildModel({institutions=[],kpi=null,qr=null,appeals=null,reports=null}={}){
  const kRows=Array.isArray(kpi?.rows)?kpi.rows:[];
  const qRows=Array.isArray(qr?.rows)?qr.rows:[];
  const aRows=Array.isArray(appeals?.rows)?appeals.rows:[];
  const rRows=Array.isArray(reports)?reports:Array.isArray(reports?.rows)?reports.rows:null;
  const rIndex=rRows?indexReports(rRows):null;
  const kById=new Map(kRows.map(r=>[String(r.id),r]));
  const kByName=new Map();
  for(const r of kRows){const k=norm(r.name);if(k&&!kByName.has(k))kByName.set(k,r)}
  const base=Array.isArray(institutions)&&institutions.length?institutions:kRows;
  const items=base.map(r=>{
    const id=String(r.id);
    const k=kById.get(id)||kByName.get(norm(r.name))||null;
    const district=r.district||k?.district||'';
    const key=districtKey(district,r.name);
    const q=qRows.find(x=>same(x.name,r.name)&&(!x.district||!district||districtKey(x.district,x.name)===key))||qRows.find(x=>same(x.name,r.name))||null;
    const a=aRows.find(x=>x.institution_id!=null&&String(x.institution_id)===id)||aRows.find(x=>same(x.institution_name||x.name,r.name))||null;
    const score=k&&k.score!==null&&k.score!==undefined?Number(k.score):null;
    const rep=rIndex?(rIndex.get(id)||{submitted:0,draft:0,complete:false,sections:{}}):null;
    return {id,name:String(r.name||''),district:String(district||''),key,type:typeKey(r.type||k?.type,r.name),parentId:r.parent_id==null?null:String(r.parent_id),score,cls:scoreClass(score),parts:k?.parts||null,evaluations:k?.evaluations??null,qr:q,appeals:a,reports:rep};
  });
  return {items,weights:kpi?.weights||null};
}

const avg=list=>{const v=list.filter(x=>x.score!==null);return v.length?v.reduce((s,x)=>s+x.score,0)/v.length:null};

function summarize(items){
  const byType={},byClass={good:0,warn:0,bad:0,none:0};
  for(const i of items){byType[i.type]=(byType[i.type]||0)+1;byClass[i.cls]++}
  return {count:items.length,avg:avg(items),byType,byClass,
    qr:items.reduce((s,i)=>s+Number(i.qr?.count||0),0),
    appeals:items.reduce((s,i)=>s+Number(i.appeals?.total||0),0)};
}

function districtStats(items,keys){
  const out={};
  for(const k of keys)out[k]=summarize(items.filter(i=>i.key===k));
  return out;
}

/* ---------- dashboard tahlili ---------- */

/** Kontekst bo'yicha muassasalar: muassasa > hudud (aniq kalit) > butun viloyat. */
function scopeItems(items,{district=null,inst=null}={}){
  if(inst!==null&&inst!==undefined&&inst!==''){const it=items.find(i=>i.id===String(inst));return it?[it]:[]}
  if(district)return items.filter(i=>i.key===district);
  return items;
}

/** KPI holati bo'yicha taqsimot. */
function distribution(items){
  const d={good:0,warn:0,bad:0,none:0};
  for(const i of items)d[i.cls]=(d[i.cls]||0)+1;
  return {...d,total:items.length,evaluated:items.length-d.none};
}

function typeStats(items){
  const out=[];
  for(const t of TYPE_ORDER){
    const list=items.filter(i=>i.type===t);
    if(list.length)out.push({type:t,count:list.length,avg:avg(list),dist:distribution(list)});
  }
  return out;
}

/** QR: o'rtacha baho baholashlar soniga ko'ra tortilgan (oddiy o'rtachalarning o'rtachasi emas). */
function qrTotals(items){
  let count=0,complaints=0,sumRating=0,rated=0,linked=0;
  for(const i of items){
    const q=i.qr;if(!q)continue;linked++;
    const n=num(q.count);count+=n;complaints+=num(q.complaints);
    const a=Number(q.average);
    if(n>0&&q.average!==null&&q.average!==undefined&&Number.isFinite(a)){sumRating+=a*n;rated+=n}
  }
  return {count,complaints,avg:rated?sumRating/rated:null,linked,complaintPct:count?complaints/count*100:null};
}

/** Murojaatlar: `fresh` = jami − hal qilingan − jarayonda (manbada alohida maydon yo'q). `overdue` — 48 soatdan oshgan. */
function appealsTotals(items){
  let total=0,resolved=0,inProgress=0,overdue=0,linked=0;
  for(const i of items){
    const a=i.appeals;if(!a)continue;linked++;
    total+=num(a.total);resolved+=num(a.resolved);inProgress+=num(a.in_progress);overdue+=num(a.overdue48);
  }
  return {total,resolved,inProgress,fresh:Math.max(0,total-resolved-inProgress),overdue,linked,resolvedPct:total?resolved/total*100:null};
}

/** Hisobotlar: to'liq (hamma bo'lim topshirilgan) / qisman (boshlangan) / boshlanmagan. Manba ulanmagan bo'lsa known=0. */
function reportTotals(items){
  const known=items.filter(i=>i.reports);
  let complete=0,partial=0,none=0;
  for(const i of known){
    if(i.reports.complete)complete++;
    else if(i.reports.submitted>0||i.reports.draft>0)partial++;
    else none++;
  }
  return {known:known.length,complete,partial,none,completePct:known.length?complete/known.length*100:null};
}

/** Hududlar reytingi (o'rtacha KPI bo'yicha kamayish tartibida; teng ballar bir xil o'rin oladi). */
function rankDistricts(items,keys){
  const rows=[];
  for(const key of keys){
    const list=items.filter(i=>i.key===key);
    if(!list.length)continue;
    const a=avg(list),ap=appealsTotals(list),q=qrTotals(list);
    rows.push({key,count:list.length,avg:a,cls:scoreClass(a),dist:distribution(list),overdue:ap.overdue,complaints:q.complaints,appeals:ap.total,qr:q.count});
  }
  rows.sort((x,y)=>(y.avg??-1)-(x.avg??-1)||y.count-x.count||x.key.localeCompare(y.key));
  let prev=null,pos=0;
  rows.forEach((r,i)=>{
    if(r.avg===null){r.rank=null;return}
    const v=roundTo(r.avg,1);
    if(v!==prev){pos=i+1;prev=v}
    r.rank=pos;
  });
  return rows;
}

/** Eng past va eng yuqori KPI muassasalar; ikki ro'yxat hech qachon kesishmaydi. */
function topBottom(items,n=5){
  const ev=items.filter(i=>i.score!==null);
  const k=Math.min(n,Math.floor(ev.length/2));
  const byName=(a,b)=>a.name.localeCompare(b.name);
  const asc=ev.slice().sort((a,b)=>a.score-b.score||byName(a,b));
  const desc=ev.slice().sort((a,b)=>b.score-a.score||byName(a,b));
  return {bottom:asc.slice(0,k),top:desc.slice(0,k),evaluated:ev.length};
}

function rankIn(pool,it){
  if(!it||it.score===null)return null;
  const ev=pool.filter(x=>x.score!==null);
  const v=roundTo(it.score,1);
  return {pos:ev.filter(x=>roundTo(x.score,1)>v).length+1,of:ev.length};
}
/** Muassasaning o'rni: viloyatda, o'z hududida, o'z turi bo'yicha. */
function ranks(items,it){
  if(!it)return null;
  return {province:rankIn(items,it),district:it.key?rankIn(items.filter(x=>x.key===it.key),it):null,type:rankIn(items.filter(x=>x.type===it.type),it)};
}
/** Muassasa KPI'sini hudud, tur va viloyat o'rtachasi bilan solishtirish. */
function compare(items,it){
  if(!it)return [];
  return [
    {id:'self',value:it.score},
    {id:'district',value:it.key?avg(items.filter(x=>x.key===it.key)):null},
    {id:'type',value:avg(items.filter(x=>x.type===it.type))},
    {id:'province',value:avg(items)}
  ];
}

/** KPI yo'nalishlari: olingan ball, vazn, ulush va holat (N/A — baholanmagan yoki chiqarib tashlangan). */
function partsView(it,weights){
  if(!it)return [];
  const w=weights||{};
  return PARTS.map(p=>{
    const weight=Number.isFinite(Number(w[p.key]))&&w[p.key]!==null?Number(w[p.key]):p.weight;
    const raw=it.parts?it.parts[p.key]:null;
    const earned=raw===null||raw===undefined||raw===''?null:Number(raw);
    const na=earned===null||!Number.isFinite(earned);
    const pct=na||!weight?null:earned/weight*100;
    return {key:p.key,label:p.label,weight,earned:na?null:earned,pct:pct===null?null:roundTo(pct,0),cls:scoreClass(pct),na};
  });
}

/* Ogohlantirishlar. test(item,ctx) — muassasa shartga tushadimi; weight — tartiblash/yig'indi uchun. */
const ALERT_DEFS=[
  {id:'overdue',level:'bad',test:i=>num(i.appeals?.overdue48)>0,weight:i=>num(i.appeals?.overdue48)},
  {id:'bad',level:'bad',test:i=>i.cls==='bad',weight:i=>100-num(i.score)},
  {id:'drop',level:'warn',test:(i,x)=>{const p=x&&x.prev?x.prev.get(i.id):null;return p!==null&&p!==undefined&&i.score!==null&&i.score-p<=-DROP_POINTS},weight:(i,x)=>x.prev.get(i.id)-i.score},
  {id:'complaints',level:'warn',test:i=>num(i.qr?.complaints)>0,weight:i=>num(i.qr.complaints)},
  {id:'noreport',level:'info',test:i=>Boolean(i.reports)&&i.reports.submitted===0&&i.reports.draft===0,weight:()=>0},
  {id:'none',level:'info',test:i=>i.cls==='none',weight:()=>0},
  {id:'nodistrict',level:'info',test:i=>!i.key,weight:()=>0}
];
const ALERT_IDS=ALERT_DEFS.map(d=>d.id);
const LEVEL_ORDER={bad:0,warn:1,info:2};
/** ctx.prev — oldingi oy balli: Map(id → score) yoki null. */
function alertList(items,ctx={}){
  const out=[];
  for(const d of ALERT_DEFS){
    const hit=items.filter(i=>d.test(i,ctx));
    if(hit.length)out.push({id:d.id,level:d.level,count:hit.length,sum:hit.reduce((s,i)=>s+d.weight(i,ctx),0)});
  }
  return out.sort((a,b)=>LEVEL_ORDER[a.level]-LEVEL_ORDER[b.level]||b.count-a.count);
}
function matchAlert(items,id,ctx={}){
  const d=ALERT_DEFS.find(q=>q.id===id);if(!d)return [];
  return items.filter(i=>d.test(i,ctx)).sort((a,b)=>d.weight(b,ctx)-d.weight(a,ctx)||(a.score??999)-(b.score??999)||a.name.localeCompare(b.name));
}

/** Oylik dinamika. history: xronologik [{month, items}] (items null — oy hali yuklanmagan). */
function monthSeries(history,scope){
  return history.map(h=>{
    if(!h||!h.items)return {month:h?.month||'',value:null,count:0};
    const ev=scopeItems(h.items,scope).filter(i=>i.score!==null);
    return {month:h.month,value:ev.length?roundTo(avg(ev),1):null,count:ev.length};
  });
}
/** Oxirgi oy va undan oldingi (qo'shni) oy farqi; qo'shni oy bo'lmasa null. */
function lastDelta(series){
  const n=series.length;if(n<2)return null;
  const a=series[n-1],b=series[n-2];
  if(a.value===null||b.value===null)return null;
  return {delta:roundTo(a.value-b.value,1),from:b.month,to:a.month};
}

/* ---------- kunlik oqim (mahalliy baza: /api/qr, /api/appeals) ---------- */
const TZ_MS=5*3600e3; // Asia/Toshkent (UTC+5, yozgi vaqt yo'q)
function dayKey(ts){
  const t=ts instanceof Date?ts.getTime():typeof ts==='number'?ts:Date.parse(ts);
  return Number.isFinite(t)?new Date(t+TZ_MS).toISOString().slice(0,10):null;
}
/**
 * Oxirgi `days` kun bo'yicha QR baholar va murojaatlar. API eng so'nggi 200/300 yozuvni qaytaradi:
 * agar limitga yetgan bo'lsa, eng eski kun to'liq emas (partial), undan oldingi kunlar noma'lum (null).
 */
function dailyFeed({qr=null,appeals=null}={},{now=Date.now(),days=14,limits={qr:200,appeals:300},ids=null}={}){
  const keys=[];for(let i=days-1;i>=0;i--)keys.push(dayKey(now-i*86400e3));
  const inScope=r=>!ids||ids.has(String(r?.institution_id??''));
  const have={qr:Array.isArray(qr),appeals:Array.isArray(appeals)};
  const qRows=have.qr?qr:[],aRows=have.appeals?appeals:[];
  const oldestDay=rows=>{let m=Infinity;for(const r of rows){const t=Date.parse(r?.created_at);if(Number.isFinite(t)&&t<m)m=t}return Number.isFinite(m)?dayKey(m):null};
  const qFrom=qRows.length>=limits.qr?oldestDay(qRows):null;
  const aFrom=aRows.length>=limits.appeals?oldestDay(aRows):null;
  const mk=()=>new Map(keys.map(k=>[k,{n:0,sum:0}]));
  const qc=mk(),ac=mk(),rc=mk();
  for(const r of qRows){if(!inScope(r))continue;const e=qc.get(dayKey(r.created_at));if(e){e.n++;e.sum+=num(r.rating)}}
  for(const r of aRows){
    if(!inScope(r))continue;
    const e=ac.get(dayKey(r.created_at));if(e)e.n++;
    const er=r.resolved_at?rc.get(dayKey(r.resolved_at)):null;if(er)er.n++;
  }
  const known=(from,k)=>from===null||k>=from;
  const part=(from,k)=>from!==null&&k===from;
  const out=keys.map(k=>({
    day:k,
    qr:have.qr&&known(qFrom,k)?{count:qc.get(k).n,avg:qc.get(k).n?qc.get(k).sum/qc.get(k).n:null,partial:part(qFrom,k)}:null,
    created:have.appeals&&known(aFrom,k)?{count:ac.get(k).n,partial:part(aFrom,k)}:null,
    // hal qilingan: ro'yxatdan chiqib ketgan eski murojaatlar ham shu kuni yopilgan bo'lishi mumkin → limit to'lganda har kun "kamida"
    resolved:have.appeals&&known(aFrom,k)?{count:rc.get(k).n,partial:aFrom!==null}:null
  }));
  const t=out[out.length-1];
  return {today:keys[keys.length-1],days:out,loaded:have,qrCapped:qFrom!==null,appealsCapped:aFrom!==null,
    todayQr:t.qr,todayCreated:t.created,todayResolved:t.resolved};
}

/** Ona-bola: manba ulangan bo'lsagina; key berilsa — shu hudud satri (nomi bo'yicha moslanadi). */
function onaView(ona,key=null){
  if(!ona||!ona.statsConnected||!ona.stats)return null;
  const rows=(Array.isArray(ona.stats.districts)?ona.stats.districts:[]).map(r=>({...r,key:districtKey(r.name,r.name)}));
  return {cards:ona.stats.cards||{},rows,row:key?rows.find(r=>r.key===key)||null:null};
}

const SOURCE_ORDER=['kpi','qr','appeals','reports','feed','ona'];

/**
 * Dashboard uchun tayyor ko'rsatkichlar. Kontekst: butun viloyat | hudud (aniq kalit) | muassasa.
 * opts: {district, inst, geoKeys, history[{month,items}], ona, feed{qr,appeals}, now, status{kpi,qr,...}, topN}
 */
function dashboard(model,opts={}){
  const {district=null,inst=null,geoKeys=[],history=[],ona=null,feed=null,now=Date.now(),status={},topN=5}=opts;
  const all=model?.items||[];
  const picked=inst!==null&&inst!==undefined&&inst!==''?all.find(i=>i.id===String(inst))||null:null;
  const level=picked?'inst':district?'district':'province';
  const scope=picked?{inst:picked.id}:level==='district'?{district}:{};
  const items=scopeItems(all,scope);
  const prevH=history.length>1?history[history.length-2]:null;
  const prev=prevH&&prevH.items?new Map(prevH.items.map(i=>[i.id,i.score])):null;
  const series=monthSeries(history,scope);
  const a=avg(items);
  return {
    level,district:level==='province'?null:(picked?picked.key:district),instId:picked?picked.id:null,item:picked,
    items,count:items.length,
    kpi:{avg:a,cls:scoreClass(a),evaluated:items.filter(i=>i.score!==null).length,series,delta:lastDelta(series)},
    dist:distribution(items),
    types:typeStats(items),
    districts:level==='province'?rankDistricts(all,geoKeys):null,
    lists:level==='inst'?null:topBottom(items,topN),
    alerts:alertList(items,{prev}),
    alertCtx:{prev},
    qr:qrTotals(items),appeals:appealsTotals(items),reports:reportTotals(items),
    feed:feed?dailyFeed(feed,{now,ids:level==='province'?null:new Set(items.map(i=>i.id))}):null,
    ona:onaView(ona,level==='province'?null:(picked?picked.key:district)),
    prevMonth:prevH?prevH.month:null,
    detail:picked?{
      ranks:ranks(all,picked),compare:compare(all,picked),parts:partsView(picked,model.weights),
      parent:picked.parentId?all.find(i=>i.id===picked.parentId)||null:null,
      children:all.filter(i=>i.parentId===picked.id),
      reports:{known:Boolean(picked.reports),complete:Boolean(picked.reports?.complete),
        sections:REPORT_SECTIONS.map(id=>({id,...(picked.reports?.sections[id]||{status:'missing',metric:'',note:'',at:null})}))}
    }:null,
    sources:SOURCE_ORDER.filter(id=>status[id]!==undefined).map(id=>({id,ok:status[id]?.ok===true?true:status[id]?.ok===false?false:null,error:status[id]?.error||null}))
  };
}

/* ---------- geometriya ---------- */

function inPoly(x,y,rings){
  let c=false;
  for(const r of rings){
    const n=r.length/2;
    for(let i=0,j=n-1;i<n;j=i++){
      const xi=r[2*i],yi=r[2*i+1],xj=r[2*j],yj=r[2*j+1];
      if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c;
    }
  }
  return c;
}
function bbox(rings){
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
  for(const r of rings)for(let i=0;i<r.length;i+=2){x0=Math.min(x0,r[i]);x1=Math.max(x1,r[i]);y0=Math.min(y0,r[i+1]);y1=Math.max(y1,r[i+1])}
  return [x0,x1,y0,y1];
}
function hashString(s){let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}}

/** Hudud ichida bo'lish qoidasi: Buxoro tumani shaharni o'z ichiga olmaydi, Kogon tumani chegarasi Kogon shahri bilan umumiy. */
function makeRegions(geo){
  const polys={};for(const g of geo)polys[g.key]=g.r;
  const kogon=(polys['Kogon shahri']||[]).concat(polys['Kogon tumani']||[]);
  const ok=(key,x,y)=>{
    if(key==='Kogon shahri'||key==='Kogon tumani')return inPoly(x,y,kogon);
    if(key==='Buxoro tumani')return inPoly(x,y,polys[key])&&!inPoly(x,y,polys['Buxoro shahri']||[]);
    return polys[key]?inPoly(x,y,polys[key]):false;
  };
  const rings=key=>key==='Kogon shahri'||key==='Kogon tumani'?kogon:polys[key]||[];
  return {polys,ok,rings};
}

const PARENT_TYPES=new Set(['TTB','SHTB']);
const FALLBACK_KEY='Buxoro shahri';

/**
 * Har bir muassasa o'z hududi (tuman/shahar) chegarasi ichiga qo'yiladi va hudud bo'ylab teng taqsimlanadi.
 * Aniq koordinata ishlatilmaydi. Natija deterministik: bir xil ro'yxat — bir xil joylashuv.
 * Qaytaradi: {pos:Map(id→{x,y,key}), unmapped:[items]}
 */
function layout(items,geo){
  const R=makeRegions(geo);
  const pos=new Map(),placed=[],unmapped=[];
  const groups=new Map();
  for(const it of items){
    let key=it.key;
    if(!key||!R.polys[key]){unmapped.push(it);key=FALLBACK_KEY}
    const g=key==='Kogon tumani'?'Kogon shahri':key;
    if(!groups.has(g))groups.set(g,[]);
    groups.get(g).push({it,key});
  }
  const far=(x,y)=>{let m=99;for(const p of placed){const d=Math.hypot(x-p[0],y-p[1]);if(d<m)m=d}return m};
  for(const [g,list] of [...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
    const regionKey=g==='Kogon shahri'?'Kogon shahri':g;
    const rings=R.rings(regionKey);
    const [x0,x1,y0,y1]=bbox(rings);
    const rand=rng(hashString(g));
    const margin=/shahri$/.test(g)?.5:1;
    const okm=(x,y,m)=>[[0,0],[1,0],[-1,0],[0,1],[0,-1]].every(d=>R.ok(g,x+d[0]*m,y+d[1]*m));
    const sample=m=>{for(let n=0;n<4000;n++){const x=x0+rand()*(x1-x0),y=y0+rand()*(y1-y0);if(okm(x,y,m))return [x,y]}for(let n=0;n<4000;n++){const x=x0+rand()*(x1-x0),y=y0+rand()*(y1-y0);if(R.ok(g,x,y))return [x,y]}return [(x0+x1)/2,(y0+y1)/2]};
    const geoItem=geo.find(q=>q.key===g)||geo[0];
    let center=geoItem.c.slice();
    if(!okm(center[0],center[1],margin)){
      let best=null;
      for(let n=0;n<3000;n++){const p=sample(margin);const d=Math.hypot(p[0]-center[0],p[1]-center[1]);if(!best||d<best[0])best=[d,p]}
      center=best[1];
    }
    const sorted=list.slice().sort((a,b)=>{
      const pa=PARENT_TYPES.has(a.it.type)?0:1,pb=PARENT_TYPES.has(b.it.type)?0:1;
      return pa-pb||String(a.it.id).localeCompare(String(b.it.id),undefined,{numeric:true});
    });
    let parents=0;
    for(const {it,key} of sorted){
      let p;
      if(PARENT_TYPES.has(it.type)){
        if(parents===0)p=center;
        else{
          let best=null;
          for(let n=0;n<200;n++){
            const a=rand()*6.283,r=3+rand()*4,q=[center[0]+Math.cos(a)*r,center[1]+Math.sin(a)*r];
            if(!okm(q[0],q[1],.4))continue;
            const s=far(q[0],q[1]);if(!best||s>best[0])best=[s,q];
          }
          p=best?best[1]:sample(margin);
        }
        parents++;
      }else{
        let best=null;
        for(let n=0;n<70;n++){const q=sample(margin);const s=far(q[0],q[1]);if(!best||s>best[0])best=[s,q]}
        p=best[1];
      }
      placed.push(p);
      pos.set(it.id,{x:p[0],y:p[1],key});
    }
  }
  return {pos,unmapped};
}

return {norm,same,districtKey,typeKey,scoreClass,buildModel,summarize,districtStats,avg,inPoly,bbox,layout,makeRegions,hashString,rng,
  TYPE_ORDER,CLASSES,REPORT_SECTIONS,PARTS,DROP_POINTS,ALERT_IDS,SOURCE_ORDER,roundTo,indexReports,
  scopeItems,distribution,typeStats,qrTotals,appealsTotals,reportTotals,rankDistricts,topBottom,ranks,compare,partsView,
  alertList,matchAlert,monthSeries,lastDelta,dayKey,dailyFeed,onaView,dashboard};
});
