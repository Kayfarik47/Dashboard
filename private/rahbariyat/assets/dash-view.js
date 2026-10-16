'use strict';
/*
 * Rahbariyat dashboardi — ko'rinish qatlami (faqat DOM, three.js'siz).
 * Hisob-kitob map3d-core.js dagi dashboard() da; bu yerda faqat chizish.
 *  - Muassasa nomlari tashqi manbadan keladi: matn hamma joyda textContent orqali qo'yiladi (innerHTML yo'q).
 *  - CSP: inline skript/handler yo'q, hodisalar `data-act` bo'yicha delegatsiya qilinadi.
 *  - Har grafikning jadval ko'rinishi bor; qiymatlar tooltip'siz ham ko'rinadi (tooltip faqat qo'shimcha).
 */
(function(root){
const C=root.Map3dCore;
const NS='http://www.w3.org/2000/svg';

/* ---------- DOM yordamchilari ---------- */
function add(el,kids){for(const k of kids.flat(Infinity)){if(k===null||k===undefined||k===false)continue;el.appendChild(k instanceof Node?k:document.createTextNode(String(k)))}}
function h(tag,attrs,...kids){
  const el=document.createElement(tag);
  if(attrs)for(const k in attrs){
    const v=attrs[k];if(v===null||v===undefined||v===false)continue;
    if(k==='class')el.className=v;
    else if(k==='data'){for(const d in v)if(v[d]!==null&&v[d]!==undefined)el.dataset[d]=String(v[d])}
    else if(k==='style'){for(const p in v)el.style.setProperty(p,String(v[p]))}
    else el.setAttribute(k,v===true?'':String(v));
  }
  add(el,kids);return el;
}
function s(tag,attrs,...kids){
  const el=document.createElementNS(NS,tag);
  if(attrs)for(const k in attrs){const v=attrs[k];if(v!==null&&v!==undefined&&v!==false)el.setAttribute(k,String(v))}
  add(el,kids);return el;
}

const ICON={
  good:[['circle',{cx:8,cy:8,r:6.5}],['path',{d:'M5 8.3l2 2 4-4.4'}]],
  warn:[['path',{d:'M8 2.2l6.2 11H1.8z'}],['path',{d:'M8 6.6v3.2M8 11.8v.1'}]],
  bad:[['circle',{cx:8,cy:8,r:6.5}],['path',{d:'M5.7 5.7l4.6 4.6M10.3 5.7l-4.6 4.6'}]],
  none:[['circle',{cx:8,cy:8,r:6.5}],['path',{d:'M5.3 8h5.4'}]],
  info:[['circle',{cx:8,cy:8,r:6.5}],['path',{d:'M8 7.3v3.5M8 5.1v.1'}]],
  table:[['rect',{x:2,y:3,width:12,height:10,rx:1.5}],['path',{d:'M2 6.4h12M2 9.7h12M6.3 3v10'}]],
  chart:[['path',{d:'M3 13V7.5M6.7 13V3M10.4 13V9M14 13H2'}]],
  back:[['path',{d:'M9.8 3.2L5 8l4.8 4.8'}]],
  chev:[['path',{d:'M6 3.5L10.5 8 6 12.5'}]],
  up:[['path',{d:'M8 13V3.5M3.8 7.4L8 3.2l4.2 4.2'}]],
  down:[['path',{d:'M8 3v9.5M3.8 8.6L8 12.8l4.2-4.2'}]],
  flat:[['path',{d:'M3 8h10M10 5l3 3-3 3'}]],
  full:[['path',{d:'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10'}]],
  play:[['path',{d:'M5 3.2l7.6 4.8L5 12.8z'}]],
  pause:[['path',{d:'M5.3 3v10M10.7 3v10'}]],
  rot:[['path',{d:'M13.2 8a5.2 5.2 0 1 1-1.7-3.9M13.2 2.6v3.1H10'}]],
  home:[['path',{d:'M2.5 7.6L8 2.8l5.5 4.8M4 6.8v6.2h8V6.8'}]],
  refresh:[['path',{d:'M13.2 8a5.2 5.2 0 1 1-1.7-3.9M13.2 2.6v3.1H10'}]],
  link:[['path',{d:'M6.5 3.5H3.5v9h9v-3M9 2.5h4.5V7M13.5 2.5L7.5 8.5'}]]
};
function icon(name,cls){
  const svg=s('svg',{viewBox:'0 0 16 16',width:16,height:16,'aria-hidden':'true',focusable:'false',class:'ic'+(cls?' '+cls:'')});
  for(const [t,a] of ICON[name]||[])svg.appendChild(s(t,a));
  return svg;
}

/* ---------- formatlar ---------- */
const blank=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v));
const nf=(v,d=1)=>blank(v)?'—':Number(v).toLocaleString('uz-UZ',{maximumFractionDigits:d});
/* qat'iy kasr xonalari: ball va baho ustunlari ostma-ost tekis turishi uchun (71.0, 4.00) */
const fx=(v,d)=>blank(v)?'—':Number(v).toLocaleString('uz-UZ',{minimumFractionDigits:d,maximumFractionDigits:d});
const kf=v=>fx(v,1);
const pct=(v,d=0)=>blank(v)?'—':nf(v,d)+'%';
const signed=(v,d=1)=>blank(v)?'—':(v>0?'+':v<0?'−':'±')+fx(Math.abs(v),d);
const MONTHS=['Yanvar','Fevral','Mart','Aprel','May','Iyun','Iyul','Avgust','Sentabr','Oktabr','Noyabr','Dekabr'];
const MON_S=['Yan','Fev','Mar','Apr','May','Iyn','Iyl','Avg','Sen','Okt','Noy','Dek'];
const monthLabel=m=>m&&/^\d{4}-\d{2}$/.test(m)?`${MONTHS[+m.slice(5)-1]} ${m.slice(0,4)}`:'';
const monthShort=m=>m&&/^\d{4}-\d{2}$/.test(m)?MON_S[+m.slice(5)-1]:'';
const dayLabel=k=>k?`${+k.slice(8)}-${MONTHS[+k.slice(5,7)-1].toLowerCase()}`:'';
const dayShort=k=>k?`${+k.slice(8)}-${MON_S[+k.slice(5,7)-1].toLowerCase()}`:'';
const hhmm=t=>t instanceof Date?new Intl.DateTimeFormat('uz-UZ',{timeZone:'Asia/Tashkent',hour:'2-digit',minute:'2-digit',hour12:false}).format(t):'';

const ST={good:{icon:'good',label:'Yaxshi'},warn:{icon:'warn',label:'O‘rtacha'},bad:{icon:'bad',label:'Past'},none:{icon:'none',label:'Baholanmagan'}};
const LEVEL_ICON={bad:'bad',warn:'warn',info:'info'};
const SRC_LABEL={kpi:'KPI',qr:'QR baholash',appeals:'Murojaatlar',reports:'Hisobotlar',feed:'Kunlik oqim',ona:'Ona-bola'};
const SRC_ERR={AUTH_REQUIRED:'ulanmagan (kirish kerak)',SOURCE_UNAVAILABLE:'vaqtincha ishlamayapti',SCHEMA_CHANGED:'format o‘zgargan'};
const ALERT_TXT={
  overdue:{t:'48 soatdan oshgan murojaatlar'},
  bad:{t:'KPI past (65 balldan kam)'},
  drop:{t:`KPI kamida ${C.DROP_POINTS} ball pasaygan`,sub:'o‘tgan oyga nisbatan'},
  complaints:{t:'QR shikoyatlari bor'},
  noreport:{t:'Hisobot boshlanmagan'},
  none:{t:'KPI baholanmagan'},
  nodistrict:{t:'Hududi aniqlanmagan',sub:'reyestrda hudud noaniq'}
};
const SECTION_TXT={umumiy:'Umumiy holat','kadrlar':'Kadrlar','it-infratuzilma':'IT va infratuzilma'};
const SECTION_STATE={submitted:{cls:'good',label:'Topshirilgan'},draft:{cls:'warn',label:'Qoralama'},missing:{cls:'none',label:'Boshlanmagan'}};

function create(o){
  const {els,TY,geoName,iconURL,on}=o;
  const vs={tables:new Set(),tb:'bottom',tab:'L'};
  let last=null,lastCtx='';

  /* ---------- tooltip ---------- */
  const tipEl=els.tip;
  function tipAt(x,y,head,rows){
    tipEl.replaceChildren(h('div',{class:'th'},head),...(rows||[]).map(([l,v])=>h('div',{class:'tr'},h('b',null,v),h('span',null,l))));
    tipEl.style.visibility='hidden';tipEl.style.display='block';
    const w=tipEl.offsetWidth,hh=tipEl.offsetHeight;
    let left=x+14,top=y+14;
    if(left+w>innerWidth-8)left=Math.max(8,x-w-14);
    if(top+hh>innerHeight-8)top=Math.max(8,y-hh-14);
    tipEl.style.left=left+'px';tipEl.style.top=top+'px';tipEl.style.visibility='visible';
  }
  const tipHide=()=>{tipEl.style.display='none'};
  function withTip(el,get,leave){
    const show=(x,y)=>{const t=get();if(t)tipAt(x,y,t.head,t.rows)};
    const hide=()=>{tipHide();if(leave)leave()};
    el.addEventListener('pointermove',e=>show(e.clientX,e.clientY));
    el.addEventListener('pointerleave',hide);
    el.addEventListener('focus',()=>{const r=el.getBoundingClientRect();show(r.left+r.width/2,r.top)});
    el.addEventListener('blur',hide);
    return el;
  }

  /* ---------- umumiy bo'laklar ---------- */
  const badge=(cls,text)=>h('span',{class:'st '+cls},icon(ST[cls].icon),h('span',null,text??ST[cls].label));
  const shortName=key=>{
    const n=geoName(key)||key;
    if(key==='Buxoro tumani')return 'Buxoro t.';
    return n.replace(/ tumani$/,'').replace(/ shahri$/,' sh.');
  };
  const typeMeta=t=>TY[t]||TY.X;
  const typeMark=t=>h('img',{class:'tm',alt:'',src:iconURL[t]||iconURL.X,width:18,height:18});
  const srcDown=(d,id)=>d.sources.some(x=>x.id===id&&x.ok===false);

  function card(id,title,{sub=null,table=null,body,cls=''}){
    const showTable=Boolean(table)&&vs.tables.has(id);
    const head=h('header',null,h('h3',null,title),sub?h('small',{title:sub},sub):null,
      table?h('button',{type:'button',class:'tgl',data:{act:'table',card:id},'aria-pressed':showTable?'true':'false',
        title:showTable?'Grafik ko‘rinishi':'Jadval ko‘rinishi','aria-label':(showTable?'Grafik ko‘rinishi: ':'Jadval ko‘rinishi: ')+title},icon(showTable?'chart':'table')):null);
    const content=showTable?table():body();
    return content?h('section',{class:'card '+cls,data:{card:id}},head,h('div',{class:'cb'},content)):null;
  }
  function dataTable(cols,rows){
    return h('div',{class:'tw'},h('table',{class:'tbl'},
      h('thead',null,h('tr',null,cols.map((c,i)=>h('th',{scope:'col',class:i?'n':''},c)))),
      h('tbody',null,rows.map(r=>h('tr',null,r.map((v,i)=>h(i?'td':'th',{class:i?'n':'',scope:i?null:'row'},v)))))));
  }
  const note=(text,cls)=>h('p',{class:'note'+(cls?' '+cls:'')},text);

  /* ---------- grafik elementlari ---------- */
  function stack(segs,{label,act}){
    const total=segs.reduce((a,x)=>a+x.value,0);
    const wrap=h('div',{class:'stack'+(total?'':' empty'),role:'group','aria-label':label});
    for(const sg of segs){
      if(!sg.value)continue;
      const share=total?sg.value/total*100:0;
      const b=h(act?'button':'div',{type:act?'button':null,class:'seg '+sg.cls,'aria-pressed':act?String(Boolean(sg.pressed)):null,
        'aria-label':`${sg.label}: ${nf(sg.value,0)} (${pct(share)})`,tabindex:act?null:'0',data:{act,v:sg.id},style:{flex:`${sg.value} 1 0`}});
      withTip(b,()=>({head:sg.label,rows:[[`jami ${nf(total,0)} dan`,nf(sg.value,0)+' · '+pct(share)]]}));
      wrap.appendChild(b);
    }
    return wrap;
  }
  function legend(items,{act}={}){
    const total=items.reduce((a,x)=>a+x.value,0);
    return h('div',{class:'lgd'},items.map(it=>h(act?'button':'div',{type:act?'button':null,class:'lr'+(it.pressed?' on':''),data:{act,v:it.id},'aria-pressed':act?String(Boolean(it.pressed)):null},
      h('span',{class:'st '+it.cls},icon(it.icon||ST[it.cls].icon)),
      h('span',{class:'ln'},it.label),h('b',null,nf(it.value,0)),h('em',null,total?pct(it.value/total*100):'—'))));
  }
  function hrow({label,mark,value,valueText,max,meta,act,data,on:isOn,cls,tip,color}){
    const el=h(act?'button':'div',{type:act?'button':null,class:'hb'+(isOn?' on':'')+(cls?' '+cls:''),data:Object.assign({act},data),'aria-pressed':act&&isOn!==undefined?String(Boolean(isOn)):null},
      h('span',{class:'hl'},mark||null,h('span',{class:'hn'},label)),
      h('span',{class:'ht'},h('i',{class:'hf',style:Object.assign({'--p':max&&value!==null?Math.max(0,Math.min(1,value/max)):0},color?{'--c':color}:null)}),h('b',null,valueText)),
      meta?h('em',{class:'hm'},meta):h('em',{class:'hm'}));
    return tip?withTip(el,tip):el;
  }
  function meter(pctVal,cls){
    return h('span',{class:'mt '+(cls||'none'),role:'img','aria-label':pctVal===null?'ma’lumot yo‘q':`${nf(pctVal,0)}%`},
      h('i',{style:{'--p':pctVal===null?0:Math.max(0,Math.min(1,pctVal/100))}}));
  }
  function deltaNode(delta,loading){
    if(!delta)return h('span',{class:'dl flat'},loading?'oldingi oylar yuklanmoqda…':'o‘tgan oy bilan taqqoslash yo‘q');
    const dir=delta.delta>0?'up':delta.delta<0?'down':'flat';
    return h('span',{class:'dl '+dir,title:'Oldingi oyga nisbatan o‘zgarish (ball)'},icon(dir),h('b',null,signed(delta.delta,1)),h('span',null,' ball'),h('span',{class:'dt2'},' · oldingi oyga nisbatan'));
  }
  function sparkline(series,w=104,hh=34){
    const pts=series.map((p,i)=>({i,v:p.value})).filter(p=>p.v!==null);
    if(pts.length<2)return null;
    let lo=Math.min(...pts.map(p=>p.v)),hi=Math.max(...pts.map(p=>p.v));
    if(hi-lo<2){lo-=1;hi+=1}
    const X=i=>5+(w-10)*i/(series.length-1),Y=v=>5+(hh-10)*(1-(v-lo)/(hi-lo));
    const svg=s('svg',{viewBox:`0 0 ${w} ${hh}`,class:'spark',role:'img','aria-label':`Dinamika: ${pts.map(p=>kf(p.v)).join(' → ')}`});
    svg.appendChild(s('path',{class:'sl',d:'M'+pts.map(p=>X(p.i).toFixed(1)+' '+Y(p.v).toFixed(1)).join(' L')}));
    const e=pts[pts.length-1];
    svg.appendChild(s('circle',{class:'sd',cx:X(e.i),cy:Y(e.v),r:4}));
    return svg;
  }
  /* y o'qi: 0–100 shkala ichida, chegaralar qadamga karrali (60 / 65 / 70 / 75), 2–4 oraliq */
  function niceAxis(minV,maxV){
    const pad=Math.max(2,(maxV-minV)*.25);
    for(const step of [5,10,20,25,50]){
      let lo=Math.max(0,Math.floor((minV-pad)/step)*step),hi=Math.min(100,Math.ceil((maxV+pad)/step)*step);
      if(hi-lo<step*2){hi=Math.min(100,lo+step*2);lo=Math.max(0,hi-step*2)}
      if((hi-lo)/step<=4){const ticks=[];for(let v=lo;v<=hi+1e-9;v+=step)ticks.push(v);return {lo,hi,ticks}}
    }
    return {lo:0,hi:100,ticks:[0,25,50,75,100]};
  }
  function lineChart(series,{name,decimals=1}){
    const W=300,H=128,m={l:28,r:36,t:12,b:22},iw=W-m.l-m.r,ih=H-m.t-m.b;
    const pts=series.map((p,i)=>({...p,i})).filter(p=>p.value!==null);
    if(pts.length<2)return null;
    const {lo,hi,ticks}=niceAxis(Math.min(...pts.map(p=>p.value)),Math.max(...pts.map(p=>p.value)));
    const n=series.length,X=i=>m.l+iw*i/(n-1),Y=v=>m.t+ih*(1-(v-lo)/(hi-lo));
    const svg=s('svg',{viewBox:`0 0 ${W} ${H}`,class:'lc',role:'img','aria-label':`${name}: ${pts.map(p=>monthShort(p.month)+' '+fx(p.value,decimals)).join(', ')}`});
    for(const t of ticks){
      svg.appendChild(s('line',{x1:m.l,x2:W-m.r,y1:Y(t),y2:Y(t),class:'gl'}));
      svg.appendChild(s('text',{x:m.l-6,y:Y(t)+3.5,class:'ax','text-anchor':'end'},nf(t,0)));
    }
    series.forEach((p,i)=>svg.appendChild(s('text',{x:X(i),y:H-6,class:'ax','text-anchor':'middle'},monthShort(p.month))));
    let run=[];const runs=[];
    series.forEach((p,i)=>{if(p.value===null){if(run.length)runs.push(run);run=[]}else run.push([X(i),Y(p.value)])});
    if(run.length)runs.push(run);
    for(const r of runs)if(r.length>1)svg.appendChild(s('path',{class:'ln',d:'M'+r.map(q=>q[0].toFixed(1)+' '+q[1].toFixed(1)).join(' L')}));
    const e=pts[pts.length-1];
    svg.appendChild(s('circle',{class:'ed',cx:X(e.i),cy:Y(e.value),r:4}));
    svg.appendChild(s('text',{class:'ev',x:X(e.i)+8,y:Y(e.value)+4},fx(e.value,decimals)));
    const cross=s('line',{class:'cx',y1:m.t,y2:m.t+ih,visibility:'hidden'}),hot=s('circle',{class:'hd',r:5,visibility:'hidden'});
    svg.append(cross,hot);
    const off=()=>{cross.setAttribute('visibility','hidden');hot.setAttribute('visibility','hidden')};
    for(const p of pts){
      const hit=s('circle',{class:'hit',cx:X(p.i),cy:Y(p.value),r:13,tabindex:'0','aria-label':`${monthLabel(p.month)}: ${fx(p.value,decimals)}`});
      withTip(hit,()=>{
        cross.setAttribute('x1',X(p.i));cross.setAttribute('x2',X(p.i));cross.setAttribute('visibility','visible');
        hot.setAttribute('cx',X(p.i));hot.setAttribute('cy',Y(p.value));hot.setAttribute('visibility','visible');
        const pv=series[p.i-1],dl=pv&&pv.value!==null?p.value-pv.value:null;
        return {head:monthLabel(p.month),rows:[[name,fx(p.value,decimals)],...(dl!==null?[['oldingi oyga nisbatan',signed(dl,decimals)]]:[]),['baholangan muassasa',nf(p.count,0)]]};
      },off);
      svg.appendChild(hit);
    }
    return svg;
  }
  function columns(days,pick,{name,today}){
    const W=300,H=96,m={l:4,r:4,t:18,b:18},iw=W-m.l-m.r,ih=H-m.t-m.b;
    const n=days.length,slot=iw/n,bw=Math.min(14,slot-5);
    const counts=days.map(d=>{const v=pick(d);return v?v.count:null});
    const max=Math.max(1,...counts.filter(v=>v!==null));
    const svg=s('svg',{viewBox:`0 0 ${W} ${H}`,class:'cc',role:'img','aria-label':`${name}: ${days.map((d,i)=>dayShort(d.day)+' '+(counts[i]===null?'noma’lum':counts[i])).join(', ')}`});
    svg.appendChild(s('line',{x1:m.l,x2:W-m.r,y1:m.t+ih,y2:m.t+ih,class:'gl'}));
    days.forEach((d,i)=>{
      const v=pick(d),x0=m.l+slot*i,x=x0+(slot-bw)/2,isToday=d.day===today;
      if(v&&v.count>0){
        const hh=Math.max(2,ih*v.count/max),y=m.t+ih-hh,r=Math.min(4,hh,bw/2);
        svg.appendChild(s('path',{class:'cl'+(isToday?' now':'')+(v.partial?' part':''),d:`M${x} ${y+hh}V${y+r}Q${x} ${y} ${x+r} ${y}H${x+bw-r}Q${x+bw} ${y} ${x+bw} ${y+r}V${y+hh}Z`}));
      }
      if(isToday&&v)svg.appendChild(s('text',{class:'ev',x:x+bw/2,y:v.count>0?m.t+ih-Math.max(2,ih*v.count/max)-5:m.t+ih-5,'text-anchor':'middle'},(v.partial?'≥':'')+nf(v.count,0)));
      const hit=s('rect',{class:'hit',x:x0,y:m.t-6,width:slot,height:ih+10,tabindex:'0','aria-label':`${dayLabel(d.day)}: ${v?nf(v.count,0):'ma’lumot yo‘q'}`});
      withTip(hit,()=>({head:dayLabel(d.day)+(isToday?' (bugun)':''),rows:v?[[name+(v.partial?' (kamida)':''),nf(v.count,0)]]:[['ma’lumot yo‘q','—']]}));
      svg.appendChild(hit);
    });
    const lab=(i,anchor)=>svg.appendChild(s('text',{class:'ax',x:Math.min(W-m.r,Math.max(m.l,m.l+slot*i+slot/2)),y:H-5,'text-anchor':anchor},i===n-1?'bugun':dayShort(days[i].day)));
    lab(0,'start');lab(Math.floor(n/2),'middle');lab(n-1,'end');
    return svg;
  }

  /* ---------- kartalar ---------- */
  function cardDist(d,x){
    const dist=d.dist;
    const segs=C.CLASSES.map(k=>({id:k,label:ST[k].label,value:dist[k],cls:k,pressed:x.focus.kind==='cls'&&x.focus.id===k}));
    return card('dist','KPI holati',{sub:`${nf(dist.evaluated,0)} / ${nf(dist.total,0)} baholangan`,
      body:()=>h('div',null,stack(segs,{label:'KPI holati taqsimoti',act:'cls'}),legend(segs,{act:'cls'}),
        note('Chegaralar: 80 va undan yuqori — yaxshi, 65–79,9 — o‘rtacha, 65 dan past — past.')),
      table:()=>dataTable(['Holat','Muassasalar','Ulushi'],segs.map(sg=>[sg.label,nf(sg.value,0),dist.total?pct(sg.value/dist.total*100,1):'—']))});
  }
  function cardTypes(d,x){
    if(!d.types.length)return null;
    const max=Math.max(...d.types.map(t=>t.count));
    return card('types','Muassasa turlari',{sub:'soni · o‘rtacha KPI',
      body:()=>h('div',{class:'hbs'},d.types.map(t=>hrow({label:typeMeta(t.type).name,mark:typeMark(t.type),value:t.count,max,valueText:nf(t.count,0),meta:t.avg===null?'—':kf(t.avg),
        act:'type',data:{v:t.type},on:!x.off.has(t.type),color:`var(--t-${t.type.toLowerCase()})`,
        tip:()=>({head:typeMeta(t.type).full,rows:[['muassasa',nf(t.count,0)],['o‘rtacha KPI',kf(t.avg)],['yaxshi / o‘rtacha / past',`${t.dist.good} / ${t.dist.warn} / ${t.dist.bad}`]]})}))),
      table:()=>dataTable(['Tur','Soni','O‘rtacha KPI'],d.types.map(t=>[typeMeta(t.type).full,nf(t.count,0),kf(t.avg)]))});
  }
  function cardTrend(d,x){
    const name=d.level==='inst'?'KPI bali':'O‘rtacha KPI';
    const ready=d.kpi.series.filter(p=>p.value!==null).length>=2;
    return card('trend','KPI dinamikasi',{sub:`so‘nggi ${d.kpi.series.length} oy`,
      body:()=>ready?lineChart(d.kpi.series,{name}):note(x.trendLoading?'Oldingi oylar yuklanmoqda…':'Dinamika uchun oldingi oylar ma’lumoti yo‘q.'),
      table:()=>dataTable(['Oy',name,'Baholangan'],d.kpi.series.map(p=>[monthLabel(p.month),kf(p.value),nf(p.count,0)]))});
  }
  function cardSources(d,x){
    if(!d.sources.length)return null;
    return card('sources','Ma’lumot manbalari',{sub:x.updatedAt?'yangilandi '+hhmm(x.updatedAt):null,
      body:()=>h('div',{class:'srcs'},d.sources.map(sr=>{
        const cls=sr.ok===true?'good':sr.ok===false?'bad':'none';
        const text=SRC_LABEL[sr.id]+(sr.ok===false?' — '+(SRC_ERR[sr.error]||'ulanmagan'):sr.ok===null?' — sozlanmagan':'');
        return h('span',{class:'src '+cls,title:text},icon(sr.ok===true?'good':sr.ok===false?'bad':'none',cls),h('span',null,text));
      })),
      table:()=>dataTable(['Manba','Holat'],d.sources.map(sr=>[SRC_LABEL[sr.id],sr.ok===true?'ulangan':sr.ok===false?(SRC_ERR[sr.error]||'ulanmagan'):'sozlanmagan']))});
  }
  function listRows(items,x,limit=120){
    const rows=items.slice(0,limit).map(i=>h('button',{type:'button',class:'row'+(x.sel===i.id?' act':''),data:{act:'inst',id:i.id}},
      h('span',{class:'st '+i.cls,title:ST[i.cls].label},icon(ST[i.cls].icon)),
      h('span',{class:'rn'},h('b',null,i.name),h('small',null,typeMeta(i.type).name+(i.district?' · '+i.district:''))),
      h('em',null,i.score===null?'—':kf(i.score))));
    if(items.length>limit)rows.push(note(`Yana ${nf(items.length-limit,0)} ta muassasa bor — hududni tanlab ro‘yxatni toraytiring.`));
    return h('div',{class:'lst'},rows);
  }
  function sortedList(d,x){
    const base=x.focus.items?x.focus.items:d.items.slice().sort((a,b)=>(a.score??999)-(b.score??999)||a.name.localeCompare(b.name));
    return base.filter(i=>!x.off.has(i.type));
  }
  function cardList(d,x){
    const list=sortedList(d,x);
    const title=x.focus.kind?x.focus.label:(d.level==='district'?'Muassasalar':'Muassasalar ro‘yxati');
    return card('list',title,{sub:nf(list.length,0)+' ta',cls:x.focus.kind?'focus':'',
      body:()=>h('div',null,x.focus.kind?h('button',{type:'button',class:'chipx',data:{act:'clear'}},icon('bad'),'Filtrni tozalash'):null,
        list.length?listRows(list,x):note('Bu shartga mos muassasa yo‘q.'))});
  }
  function cardDistricts(d,x){
    if(!d.districts||!d.districts.length)return null;
    const mk=r=>h('span',{class:'rk'},r.rank===null?'–':String(r.rank));
    return card('districts','Hududlar reytingi',{sub:'o‘rtacha KPI',
      body:()=>h('div',{class:'hbs'},d.districts.map(r=>hrow({label:shortName(r.key),mark:[mk(r),h('span',{class:'st '+r.cls,title:ST[r.cls].label},icon(ST[r.cls].icon))],
        value:r.avg,max:100,valueText:kf(r.avg),act:'district',data:{key:r.key},cls:'dist',
        tip:()=>({head:geoName(r.key)||r.key,rows:[['o‘rtacha KPI',kf(r.avg)],['muassasa',nf(r.count,0)],['yaxshi / o‘rtacha / past',`${r.dist.good} / ${r.dist.warn} / ${r.dist.bad}`],['48+ soat murojaat',nf(r.overdue,0)]]})}))),
      table:()=>dataTable(['O‘rin','Hudud','O‘rtacha KPI','Muassasa','Past KPI','48+ soat'],d.districts.map(r=>[r.rank===null?'–':r.rank,geoName(r.key)||r.key,kf(r.avg),nf(r.count,0),nf(r.dist.bad,0),nf(r.overdue,0)]))});
  }
  function cardAlerts(d,x){
    const single=d.level==='inst';
    const rows=d.alerts.map(a=>{
      const t=ALERT_TXT[a.id]||{t:a.id};
      const detail=a.id==='overdue'?`jami ${nf(a.sum,0)} ta murojaat`:a.id==='complaints'?`jami ${nf(a.sum,0)} ta shikoyat`:t.sub||null;
      const on=x.focus.kind==='alert'&&x.focus.id===a.id;
      const inner=[h('span',{class:'st '+(a.level==='info'?'none':a.level),title:a.level},icon(LEVEL_ICON[a.level])),
        h('span',{class:'rn'},h('b',null,t.t),detail?h('small',null,detail):null),
        single?null:h('em',null,nf(a.count,0)+' ta'),single?null:icon('chev','go')];
      return single?h('div',{class:'row al'},inner):h('button',{type:'button',class:'row al'+(on?' act':''),'aria-pressed':String(on),data:{act:'alert',v:a.id}},inner);
    });
    return card('alerts','Ogohlantirishlar',{sub:d.alerts.length?nf(d.alerts.length,0)+' ta signal':null,
      body:()=>rows.length?h('div',{class:'lst'},rows):h('div',{class:'ok'},icon('good','good'),h('span',null,'Ogohlantirish yo‘q')),
      table:()=>dataTable(['Signal','Muassasa','Yig‘indi'],d.alerts.map(a=>[(ALERT_TXT[a.id]||{t:a.id}).t,nf(a.count,0),a.id==='overdue'||a.id==='complaints'?nf(a.sum,0):'—']))});
  }
  function cardTopBottom(d,x){
    const L=d.lists;if(!L||!(L.top.length||L.bottom.length))return null;
    const rows=(vs.tb==='bottom'?L.bottom:L.top).map((i,k)=>h('button',{type:'button',class:'row',data:{act:'inst',id:i.id}},
      h('span',{class:'rk'},String(k+1)),
      h('span',{class:'rn'},h('b',null,i.name),h('small',null,typeMeta(i.type).name+(d.level==='province'&&i.district?' · '+i.district:''))),
      h('em',{class:'sv'},h('span',{class:'st '+i.cls},icon(ST[i.cls].icon)),kf(i.score))));
    const seg=h('div',{class:'segc',role:'group','aria-label':'Reyting turi'},
      h('button',{type:'button',class:vs.tb==='bottom'?'on':'',data:{act:'tb',v:'bottom'},'aria-pressed':String(vs.tb==='bottom')},'Eng past'),
      h('button',{type:'button',class:vs.tb==='top'?'on':'',data:{act:'tb',v:'top'},'aria-pressed':String(vs.tb==='top')},'Eng yuqori'));
    return card('tb','Muassasalar reytingi',{sub:`${nf(L.evaluated,0)} ta baholangan`,
      body:()=>h('div',null,seg,h('div',{class:'lst'},rows)),
      table:()=>dataTable(['O‘rin','Muassasa','Tur','KPI'],[...L.bottom.map((i,k)=>['Past '+(k+1),i.name,typeMeta(i.type).name,kf(i.score)]),...L.top.map((i,k)=>['Yuqori '+(k+1),i.name,typeMeta(i.type).name,kf(i.score)])])});
  }
  function cardAppeals(d,x){
    const a=d.appeals,ml=monthLabel(x.month);
    if(srcDown(d,'appeals'))return card('appeals','Murojaatlar',{sub:ml,body:()=>note('Murojaatlar manbasi ulanmagan.','warn')});
    const segs=[{id:'resolved',label:'Hal qilingan',value:a.resolved,cls:'good',icon:'good'},{id:'progress',label:'Jarayonda',value:a.inProgress,cls:'warn',icon:'warn'},{id:'fresh',label:'Yangi / boshqa',value:a.fresh,cls:'none',icon:'none'}];
    return card('appeals','Murojaatlar',{sub:ml,
      body:()=>a.total||a.linked?h('div',null,
        h('div',{class:'kpair'},h('div',null,h('b',null,nf(a.total,0)),h('span',null,'jami murojaat')),h('div',null,h('b',null,pct(a.resolvedPct)),h('span',null,'hal qilingan ulushi'))),
        stack(segs,{label:'Murojaatlar holati'}),legend(segs),
        a.overdue>0?h('div',{class:'callout bad'},icon('bad'),h('span',null,h('b',null,nf(a.overdue,0)),' ta murojaat 48 soatdan oshgan')):h('div',{class:'callout good'},icon('good'),h('span',null,'48 soatdan oshgan murojaat yo‘q'))):note('Bu oy uchun murojaat ma’lumoti yo‘q.'),
      table:()=>dataTable(['Ko‘rsatkich','Soni'],[['Jami',nf(a.total,0)],['Hal qilingan',nf(a.resolved,0)],['Jarayonda',nf(a.inProgress,0)],['Yangi / boshqa',nf(a.fresh,0)],['48 soatdan oshgan',nf(a.overdue,0)]])});
  }
  function cardQr(d,x){
    const q=d.qr,ml=monthLabel(x.month);
    if(srcDown(d,'qr'))return card('qr','QR baholash',{sub:ml,body:()=>note('QR manbasi ulanmagan.','warn')});
    return card('qr','QR baholash',{sub:ml,
      body:()=>q.linked?h('div',null,
        h('div',{class:'kpair'},h('div',null,h('b',null,nf(q.count,0)),h('span',null,'baholashlar')),h('div',null,h('b',null,q.avg===null?'—':fx(q.avg,2)),h('span',null,'o‘rtacha baho / 5'))),
        q.avg===null?null:h('div',{class:'hbs'},hrow({label:'Baho',value:q.avg,max:5,valueText:fx(q.avg,2)})),
        q.complaints>0?h('div',{class:'callout warn'},icon('warn'),h('span',null,h('b',null,nf(q.complaints,0)),' ta shikoyat'+(q.complaintPct===null?'':' ('+pct(q.complaintPct,1)+')'))):h('div',{class:'callout good'},icon('good'),h('span',null,'Shikoyat qayd etilmagan'))):note('Bu oy uchun QR ma’lumoti yo‘q.'),
      table:()=>dataTable(['Ko‘rsatkich','Qiymat'],[['Baholashlar',nf(q.count,0)],['O‘rtacha baho (5 dan)',fx(q.avg,2)],['Shikoyatlar',nf(q.complaints,0)],['Ma’lumotli muassasalar',nf(q.linked,0)]])});
  }
  function cardReports(d,x){
    const r=d.reports,ml=monthLabel(x.month);
    if(!r.known)return card('reports','Hisobotlar',{sub:ml,body:()=>note(srcDown(d,'reports')?'Hisobotlar manbasi ulanmagan.':'Hisobotlar ma’lumoti yuklanmadi.','warn')});
    const segs=[{id:'complete',label:'To‘liq topshirilgan',value:r.complete,cls:'good',icon:'good'},{id:'partial',label:'Qisman / qoralama',value:r.partial,cls:'warn',icon:'warn'},{id:'none',label:'Boshlanmagan',value:r.none,cls:'none',icon:'none'}];
    return card('reports','Hisobotlar',{sub:ml,
      body:()=>h('div',null,h('div',{class:'kpair'},h('div',null,h('b',null,nf(r.complete,0)+' / '+nf(r.known,0)),h('span',null,'to‘liq topshirgan')),h('div',null,h('b',null,pct(r.completePct)),h('span',null,'qamrov'))),
        stack(segs,{label:'Hisobot holati'}),legend(segs),note(`To‘liq — ${C.REPORT_SECTIONS.length} bo‘limning hammasi topshirilgan.`)),
      table:()=>dataTable(['Holat','Muassasalar'],segs.map(sg=>[sg.label,nf(sg.value,0)]))});
  }
  /* 14 kunlik ustunlar: hamma kun nol bo'lsa katta bo'sh maydon o'rniga bitta qator */
  function dayChart(f,title,name,pick){
    const any=f.days.some(dd=>{const v=pick(dd);return v&&v.count>0});
    const known=f.days.filter(dd=>pick(dd)).length;
    const none=known===f.days.length?'So‘nggi 14 kunda yozuv yo‘q.':known?`Ma’lumoti bor ${nf(known,0)} kunda yozuv yo‘q.`:'Kunlik ma’lumot yo‘q.';
    return h('div',{class:'ch'},h('h4',null,title),any?columns(f.days,pick,{name,today:f.today}):h('p',{class:'note'},none));
  }
  function cardToday(d,x){
    const f=d.feed;
    if(!f)return card('today','Bugun',{sub:dayLabel(C.dayKey(Date.now())),body:()=>note('Kunlik ma’lumot manbasi ulanmagan.','warn')});
    const val=(v,key)=>v?(v.partial?'≥':'')+nf(v.count,0):'—';
    return card('today','Bugun',{sub:dayLabel(f.today),
      body:()=>h('div',null,
        h('div',{class:'k3'},h('div',null,h('b',null,val(f.todayQr)),h('span',null,'QR baholar')),h('div',null,h('b',null,val(f.todayCreated)),h('span',null,'yangi murojaat')),h('div',null,h('b',null,val(f.todayResolved)),h('span',null,'hal qilingan'))),
        f.loaded.qr?dayChart(f,'QR baholar — 14 kun','QR baholar',dd=>dd.qr):null,
        f.loaded.appeals?dayChart(f,'Yangi murojaatlar — 14 kun','Yangi murojaatlar',dd=>dd.created):null,
        (f.qrCapped||f.appealsCapped)?note('API faqat eng so‘nggi 200 ta QR baho va 300 ta murojaatni beradi. Shuning uchun eng eski kun to‘liq emas, undan oldingi kunlar noma’lum; “≥” — kamida. Hal qilinganlar soni ham kamida bo‘lishi mumkin.'):null),
      table:()=>dataTable(['Kun','QR baholar','Yangi murojaat','Hal qilingan'],f.days.slice().reverse().map(dd=>[dayLabel(dd.day),dd.qr?nf(dd.qr.count,0):'—',dd.created?nf(dd.created.count,0):'—',dd.resolved?nf(dd.resolved.count,0):'—']))});
  }
  function cardOna(d,x){
    const v=d.ona;if(!v)return null;
    const c=v.cards||{};
    if(d.level!=='province'&&!v.row)return null;
    const src=d.level==='province'?c:v.row;
    return card('ona',d.level==='province'?'Ona-bola registri':'Ona-bola · '+(geoName(d.district)||''),{sub:x&&x.onaAt?'yangilandi '+hhmm(x.onaAt):null,
      body:()=>h('div',null,h('div',{class:'k3'},
        h('div',null,h('b',null,nf(src.registered,0)),h('span',null,'ro‘yxatda')),h('div',null,h('b',null,nf(src.active,0)),h('span',null,'kuzatuvda')),h('div',null,h('b',null,nf(src.births,0)),h('span',null,'tug‘ruqlar')))),
      table:()=>dataTable(['Hudud','Ro‘yxatda','Kuzatuvda','Tug‘ruqlar'],(d.level==='province'?v.rows:[v.row]).map(r=>[r.name,nf(r.registered,0),nf(r.active,0),nf(r.births,0)]))});
  }

  /* ----- muassasa kartalari ----- */
  function cardParts(d){
    const it=d.item,parts=d.detail.parts;
    const allNa=parts.every(p=>p.na);
    return card('parts','KPI tarkibi',{sub:it.evaluations===null?null:`${nf(it.evaluations,0)} ta baholash`,
      body:()=>allNa?note('Bu oy uchun KPI tafsilotlari yo‘q (muassasa baholanmagan).'):h('div',{class:'prts'},parts.map(p=>h('div',{class:'pr'+(p.na?' na':'')},
        h('span',{class:'pn'},p.label),
        meter(p.pct,p.cls==='good'?'acc':p.cls),
        h('b',null,p.na?'N/A':`${fx(p.earned,1)} / ${fx(p.weight,1)}`),
        p.na?h('small',null,'baholanmagan yoki chiqarib tashlangan'):null))),
      table:()=>dataTable(['Yo‘nalish','Olingan','Vazn','Ulush'],parts.map(p=>[p.label,p.na?'N/A':fx(p.earned,1),fx(p.weight,1),p.pct===null?'—':pct(p.pct)]))});
  }
  function cardRanks(d){
    const r=d.detail.ranks;if(!r||!r.province)return null;
    const t=(label,v)=>h('div',null,h('b',{'aria-label':v?`${nf(v.pos,0)} / ${nf(v.of,0)}`:null},v?[nf(v.pos,0),h('small',null,' / '+nf(v.of,0))]:'—'),h('span',null,label));
    return card('ranks','Reyting',{body:()=>h('div',{class:'k3'},t('viloyatda',r.province),t('hududida',r.district),t(typeMeta(d.item.type).name+'’lar ichida',r.type))});
  }
  function cardCompare(d){
    const it=d.item,cmp=d.detail.compare,tn=typeMeta(it.type).name;
    const labels={self:'Muassasa',district:'Hudud o‘rtachasi',type:tn+' o‘rtachasi',province:'Viloyat o‘rtachasi'};
    if(it.score===null)return null;
    return card('compare','KPI taqqoslash',{sub:'0–100 shkala',
      body:()=>h('div',{class:'hbs'},cmp.filter(c=>c.value!==null).map(c=>hrow({label:labels[c.id],value:c.value,max:100,valueText:kf(c.value),cls:c.id==='self'?'self':'ctx'}))),
      table:()=>dataTable(['Ko‘rsatkich','KPI'],cmp.map(c=>[labels[c.id],kf(c.value)]))});
  }
  function cardInstReports(d,x){
    const rp=d.detail.reports;
    if(!rp.known)return card('reports','Hisobotlar',{sub:monthLabel(x.month),body:()=>note(srcDown(d,'reports')?'Hisobotlar manbasi ulanmagan.':'Hisobotlar ma’lumoti yuklanmadi.','warn')});
    return card('reports','Hisobotlar',{sub:monthLabel(x.month),
      body:()=>h('div',{class:'rps'},rp.sections.map(sc=>{
        const st=SECTION_STATE[sc.status]||SECTION_STATE.missing;
        return h('div',{class:'rp'},h('div',{class:'rh'},h('b',null,SECTION_TXT[sc.id]||sc.id),h('span',{class:'st '+st.cls},icon(ST[st.cls].icon),h('span',null,st.label))),
          sc.metric?h('p',null,sc.metric):null,sc.note?h('p',{class:'mu'},sc.note):null);
      })),
      table:()=>dataTable(['Bo‘lim','Holat','Ko‘rsatkich'],rp.sections.map(sc=>[SECTION_TXT[sc.id]||sc.id,(SECTION_STATE[sc.status]||SECTION_STATE.missing).label,sc.metric||'—']))});
  }
  function cardRelated(d,x){
    const parent=d.detail.parent,kids=d.detail.children.slice().sort((a,b)=>(a.score??999)-(b.score??999)||a.name.localeCompare(b.name));
    if(!parent&&!kids.length)return null;
    const row=i=>h('button',{type:'button',class:'row',data:{act:'inst',id:i.id}},
      h('span',{class:'st '+i.cls},icon(ST[i.cls].icon)),h('span',{class:'rn'},h('b',null,i.name),h('small',null,typeMeta(i.type).name)),h('em',null,i.score===null?'—':kf(i.score)));
    return card('related','Bog‘liq muassasalar',{sub:kids.length?`${nf(kids.length,0)} ta quyi muassasa`:null,
      body:()=>h('div',{class:'lst'},parent?[h('h4',null,'Yuqori tashkilot'),row(parent)]:null,kids.length?[h('h4',null,'Quyi muassasalar'),kids.slice(0,12).map(row),kids.length>12?note(`Yana ${nf(kids.length-12,0)} ta.`):null]:null)});
  }

  /* ---------- panellar ---------- */
  /** Asosiy (KPI) manba ishlamay qolsa, ball va reytinglar jim bo'sh qolmasin: ustida aniq ogohlantirish.
      Boshqa manbalar (murojaat, QR, hisobot...) o'z kartasi va tasmadagi katagida "ulanmagan" deb ko'rsatiladi. */
  function sourceBanner(d){
    if(!d.sources.some(sr=>sr.id==='kpi'&&sr.ok===false))return null;
    return h('div',{class:'callout banner bad',role:'status'},icon('bad'),h('span',null,'KPI manbasi javob bermayapti — ball va reytinglar hisoblanmadi.'));
  }
  function ctxHead(d,x){
    const lvl=d.level==='province'?'VILOYAT':d.level==='district'?'HUDUD':typeMeta(d.item.type).full.toUpperCase();
    const name=d.level==='province'?'Buxoro viloyati':d.level==='district'?(geoName(d.district)||d.district):d.item.name;
    const sub=d.level==='province'?`${nf(d.count,0)} ta muassasa · ${monthLabel(x.month)}`:d.level==='district'?`${nf(d.count,0)} ta muassasa · ${monthLabel(x.month)}`:
      (d.item.district||'Hudud ko‘rsatilmagan');
    const back=d.level==='province'?null:h('button',{type:'button',class:'bk',data:{act:'up'}},icon('back'),d.level==='inst'?(d.district?(geoName(d.district)||d.district):'Viloyat'):'Butun viloyat');
    return h('div',{class:'chd'},back,h('div',{class:'eb'},lvl),h('h2',{class:'nm'},name),h('div',{class:'sub'},sub),
      d.level==='inst'?h('div',{class:'ib'},badge(d.item.cls,d.item.score===null?ST[d.item.cls].label:ST[d.item.cls].label+' · KPI '+kf(d.item.score))):null);
  }
  function fillPanel(el,nodes,ctxKey){
    const top=lastCtx===ctxKey?el.scrollTop:0;
    el.replaceChildren(...nodes.filter(Boolean));
    el.scrollTop=top;
  }
  function renderLeft(d,x){
    const nodes=[ctxHead(d,x),sourceBanner(d)];
    if(d.level==='inst'){
      nodes.push(cardParts(d),cardRanks(d),cardCompare(d),cardTrend(d,x));
    }else{
      nodes.push(cardDist(d,x));
      if(x.focus.kind||d.level==='district')nodes.push(cardList(d,x));
      nodes.push(cardTypes(d,x),cardTrend(d,x));
      if(d.level==='province')nodes.push(cardSources(d,x));
    }
    return nodes;
  }
  function renderRight(d,x){
    const nodes=[];
    if(d.level==='province')nodes.push(cardDistricts(d,x),cardAlerts(d,x),cardTopBottom(d,x),cardToday(d,x),cardAppeals(d,x),cardQr(d,x),cardReports(d,x),cardOna(d,x));
    else if(d.level==='district')nodes.push(cardAlerts(d,x),cardTopBottom(d,x),cardToday(d,x),cardAppeals(d,x),cardQr(d,x),cardReports(d,x),cardOna(d,x));
    else nodes.push(cardAlerts(d,x),cardToday(d,x),cardAppeals(d,x),cardQr(d,x),cardInstReports(d,x),cardRelated(d,x));
    nodes.push(h('div',{class:'lks'},h('a',{class:'lk',href:'/nazorat.html'},'To‘liq nazorat paneli',icon('link')),h('a',{class:'lk',href:'/dmed.html',title:'DMED Superset va Ona-bola registri (OneID sessiyasi bilan)'},'DMED va Ona-bola',icon('link'))));
    return nodes;
  }

  /* ---------- yuqori tasma (asosiy ko'rsatkichlar) ---------- */
  function tile({label,value,sub,subCls,cls}){
    return h('div',{class:'tile'+(cls?' '+cls:'')},h('span',{class:'tl'},label),h('b',{class:'tv'},value),sub?h('span',{class:'ts'+(subCls?' '+subCls:'')},sub):null);
  }
  function renderBand(d,x){
    const hero=h('div',{class:'tile hero'},
      h('span',{class:'tl'},d.level==='inst'?'KPI bali':'O‘rtacha KPI'),
      h('div',{class:'hv'},h('b',{class:'tv'},kf(d.kpi.avg)),h('small',null,'/ 100')),
      h('div',{class:'hst'},badge(d.kpi.cls),deltaNode(d.kpi.delta,x.trendLoading)),
      sparkline(d.kpi.series));
    const list=[hero];
    const q=d.qr,a=d.appeals,r=d.reports,f=d.feed;
    if(d.level==='inst'){
      const rk=d.detail.ranks;
      list.push(tile({label:'Viloyatda o‘rni',value:rk&&rk.province?`${nf(rk.province.pos,0)} / ${nf(rk.province.of,0)}`:'—',
        sub:rk&&rk.district?`hududida ${nf(rk.district.pos,0)} / ${nf(rk.district.of,0)}`:'baholanmagan'}));
    }else list.push(tile({label:'Muassasalar',value:nf(d.count,0),sub:`${nf(d.kpi.evaluated,0)} tasi baholangan`}));
    list.push(tile({label:'QR baholash',value:srcDown(d,'qr')?'—':nf(q.count,0),sub:srcDown(d,'qr')?'manba ulanmagan':q.linked?`o‘rtacha ${fx(q.avg,2)} / 5 · ${nf(q.complaints,0)} shikoyat`:'ma’lumot yo‘q',subCls:srcDown(d,'qr')?'warn':''}));
    list.push(tile({label:'Murojaatlar',value:srcDown(d,'appeals')?'—':nf(a.total,0),sub:srcDown(d,'appeals')?'manba ulanmagan':a.linked?`${pct(a.resolvedPct)} hal qilingan · ${nf(a.overdue,0)} ta 48+ soat`:'ma’lumot yo‘q',subCls:srcDown(d,'appeals')||a.overdue>0?'warn':''}));
    if(d.level==='inst'){
      const rp=d.detail.reports;
      list.push(tile({label:'Hisobot',value:rp.known?`${nf(d.item.reports.submitted,0)} / ${C.REPORT_SECTIONS.length}`:'—',sub:rp.known?'bo‘lim topshirilgan':'manba ulanmagan',subCls:rp.known?'':'warn'}));
    }else list.push(tile({label:'Hisobot topshirgan',value:r.known?`${nf(r.complete,0)} / ${nf(r.known,0)}`:'—',sub:r.known?`${pct(r.completePct)} to‘liq`:'manba ulanmagan',subCls:r.known?'':'warn'}));
    list.push(tile({label:'Bugungi QR baholar',value:f&&f.todayQr?(f.todayQr.partial?'≥':'')+nf(f.todayQr.count,0):'—',
      sub:f?`${f.todayCreated?(f.todayCreated.partial?'≥':'')+nf(f.todayCreated.count,0):'—'} yangi murojaat`:'manba ulanmagan',subCls:f?'':'warn',cls:'today'}));
    els.band.replaceChildren(...list);
  }
  function renderCrumbs(d){
    const nodes=[h('button',{type:'button',class:'cr'+(d.level==='province'?' cur':''),data:{act:'home'},'aria-current':d.level==='province'?'location':null},'Buxoro viloyati')];
    if(d.level!=='province'){
      const dn=geoName(d.district)||d.district||'Hududi noma’lum';
      nodes.push(icon('chev','sep'),h('button',{type:'button',class:'cr'+(d.level==='district'?' cur':''),data:{act:'district',key:d.district},'aria-current':d.level==='district'?'location':null,disabled:!d.district},dn));
    }
    if(d.level==='inst')nodes.push(icon('chev','sep'),h('span',{class:'cr cur','aria-current':'location'},d.item.name));
    els.crumbs.replaceChildren(...nodes);
  }

  /* ---------- turlar chipi, qidiruv ---------- */
  function renderChips(counts,off){
    els.chips.replaceChildren(...C.TYPE_ORDER.filter(k=>counts[k]).map(k=>h('button',{type:'button',class:off.has(k)?'off':'',data:{act:'type',v:k},'aria-pressed':String(!off.has(k)),title:typeMeta(k).full},
      h('img',{alt:'',src:iconURL[k],width:18,height:18}),typeMeta(k).name+' ',h('b',null,counts[k]))));
  }
  function renderLegend(){
    els.legend.replaceChildren(...C.CLASSES.map(k=>h('span',{class:'st '+k},icon(ST[k].icon),h('span',null,ST[k].label))),h('em',null,'Halqa va nur rangi — KPI holati; tuman balandligi — o‘rtacha KPI'));
  }
  function renderSearch(items,q){
    const box=els.searchRes;
    if(!q){box.hidden=true;box.replaceChildren();return}
    box.replaceChildren(...(items.length?items.map(i=>h('button',{type:'button',class:'row',data:{act:'inst',id:i.id}},
      h('span',{class:'rn'},h('b',null,i.name),h('small',null,typeMeta(i.type).name+(i.district?' · '+i.district:''))),h('em',null,i.score===null?'—':kf(i.score))))
      :[note('Hech narsa topilmadi')]));
    box.hidden=false;
  }

  /* ---------- asosiy render ---------- */
  function render(x){
    tipHide();                                  // qayta chizilganda eski elementlar ostida qolib ketgan tooltip bo'lmasin
    last=x;const d=x.d;
    const key=d.level+'|'+(d.district||'')+'|'+(d.instId||'')+'|'+(x.focus.kind||'')+(x.focus.id||'');
    const active=document.activeElement;
    const inPanel=active&&(els.L.contains(active)||els.R.contains(active));
    const sig=inPanel&&active.dataset&&active.dataset.act?{act:active.dataset.act,id:active.dataset.id,key:active.dataset.key,v:active.dataset.v,card:active.dataset.card}:null;
    renderBand(d,x);renderCrumbs(d);
    fillPanel(els.L,renderLeft(d,x),key);fillPanel(els.R,renderRight(d,x),key);
    lastCtx=key;
    if(sig){
      const sel=Object.entries(sig).filter(([,v])=>v!==undefined).map(([k,v])=>`[data-${k}="${CSS.escape(String(v))}"]`).join('');
      const again=(els.L.querySelector(sel)||els.R.querySelector(sel));if(again&&again!==active)again.focus({preventScroll:true});
    }
  }

  /* ---------- hodisalar (delegatsiya) ---------- */
  document.addEventListener('click',e=>{
    const el=e.target.closest('[data-act]');if(!el||el.disabled)return;
    const ds=el.dataset;
    if(ds.act==='table'){if(vs.tables.has(ds.card))vs.tables.delete(ds.card);else vs.tables.add(ds.card);tipHide();if(last)render(last);return}
    if(ds.act==='tb'){vs.tb=ds.v;if(last)render(last);return}
    if(ds.act==='tab'){vs.tab=ds.v;document.body.dataset.tab=ds.v;return}
    const fn=on[ds.act];if(fn)fn(ds,e);
  });

  return {render,renderChips,renderLegend,renderSearch,tip:{show:tipAt,hide:tipHide},get state(){return vs}};
}

root.DashView={create,icon,fmt:nf,fixed:fx,kpi:kf,monthLabel,dayLabel,hhmm,ST,ALERT_TXT};
})(window);
