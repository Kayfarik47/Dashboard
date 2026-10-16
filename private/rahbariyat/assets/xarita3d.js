'use strict';
/*
 * Rahbariyat boshqaruv paneli: markazda 3D xarita, ikki yonida ko'rsatkichlar.
 * Faqat `leadership` roli uchun (server ham, bu skript ham tekshiradi).
 * Ma'lumot (hammasi mavjud, RBAC-filtrli API): /api/session, /api/institutions, /api/nazorat/live,
 *   /api/reports, /api/ona-bola/status, /api/qr, /api/appeals.
 * Hisob-kitob — map3d-core.js, chizish — dash-view.js. CSP: inline skript yo'q, tashqi kutubxona/shrift yo'q.
 */
(function(){
const C=window.Map3dCore,GEO=window.BUXORO_GEO3D,T=window.THREE,DV=window.DashView;
const $=s=>document.querySelector(s);
const fmt=DV.fmt,kf=DV.kpi;
const ALLOWED=new Set(['leadership']);
const K=1.35,CX=452,CY=432;
const W=(x,y)=>[(x-CX)*K,(y-CY)*K];
const GEO_KEYS=GEO.map(g=>g.key);
const geoName=key=>GEO.find(g=>g.key===key)?.name||key||'';
const meshKey=key=>key==='Kogon tumani'?'Kogon shahri':key;     // Kogon tumani chizig'i yo'q: muassasalari Kogon shahri ichida
const REFRESH_MS=5*60*1000,FEED_MS=90*1000,TOUR_MS=9000,TREND_MONTHS=6;
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const params=new URLSearchParams(location.search);

const CLS={good:{c:0x35f0a0,t:'Yaxshi'},warn:{c:0xffc83d,t:'O‘rtacha'},bad:{c:0xff4a4a,t:'Past'},none:{c:0x7b8da8,t:'Baholanmagan'}};
/* Tur ranglari — dataviz validatoridan o'tgan (qorong'i sirt #0a2347, CVD va normal ko'rish). Rang muassasa turiga bog'langan. */
const TY={
  SHTB:{name:'SHTB',full:'Shahar tibbiyot birlashmasi',col:'#d55181',h:6.2,glyph:'cross'},
  TTB:{name:'TTB',full:'Tuman tibbiyot birlashmasi',col:'#d37807',h:5.2,glyph:'cross'},
  DPM:{name:'DPM',full:'DPM',col:'#a96ff2',h:4.4,glyph:'shield'},
  OP:{name:'OP',full:'Oilaviy poliklinika',col:'#07ab85',h:3.2,glyph:'house'},
  OShP:{name:'OShP',full:'Oilaviy shifokorlik punkti',col:'#3797ec',h:2.2,glyph:'heart'},
  X:{name:'Boshqa',full:'Boshqa muassasa',col:'#8497ad',h:2.6,glyph:'dot'}
};
const MONTHS=['Yanvar','Fevral','Mart','Aprel','May','Iyun','Iyul','Avgust','Sentabr','Oktabr','Noyabr','Dekabr'];

const S={
  model:null,pos:null,month:'',session:null,loadSeq:0,
  sel:null,district:null,cls:null,alert:null,focusIds:null,off:new Set(),query:'',
  status:{},ona:null,onaAt:null,feed:null,hist:new Map(),trendLoading:false,trendRun:0,touched:false,laidOut:false,updatedAt:null,
  tour:false,tourIdx:-1,tourTimer:0,kiosk:params.get('kiosk')==='1',d:null,dstats:null
};
const gx={}; // three.js obyektlari
const hasGL=()=>Boolean(gx.renderer);

/* ---------- tarmoq ---------- */
async function api(url){
  const r=await fetch(url,{credentials:'same-origin',headers:{accept:'application/json'}});
  let d=null;try{d=await r.json()}catch{}
  if(r.status===401){const e=Error('LOGIN');e.status=401;throw e}
  if(!r.ok){const e=Error(d?.error||'Ma’lumot olinmadi');e.status=r.status;throw e}
  return d;
}
function monthNow(){
  const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit'}).formatToParts(new Date());
  return p.find(x=>x.type==='year').value+'-'+p.find(x=>x.type==='month').value;
}
const monthAdd=(m,delta)=>{const t=(+m.slice(0,4))*12+(+m.slice(5,7)-1)+delta;return `${Math.floor(t/12)}-${String(t%12+1).padStart(2,'0')}`};
function monthList(n=12){const cur=monthNow();return Array.from({length:n},(_,i)=>{const v=monthAdd(cur,-i);return {v,t:`${MONTHS[+v.slice(5)-1]} ${v.slice(0,4)}`}})}
const announce=t=>{$('#sr').textContent=t};

/* ---------- ikonkalar (canvas → dataURL, CSP: img-src data:) ---------- */
function glyphPath(g,ctx,s){
  ctx.save();ctx.fillStyle='#fff';ctx.strokeStyle='#fff';ctx.lineWidth=s*.09;ctx.lineJoin='round';ctx.lineCap='round';
  if(g==='cross'){const a=s*.12,b=s*.34;ctx.beginPath();ctx.rect(-a,-b,a*2,b*2);ctx.rect(-b,-a,b*2,a*2);ctx.fill()}
  else if(g==='house'){ctx.beginPath();ctx.moveTo(-s*.32,s*.02);ctx.lineTo(0,-s*.3);ctx.lineTo(s*.32,s*.02);ctx.lineTo(s*.22,s*.02);ctx.lineTo(s*.22,s*.3);ctx.lineTo(-s*.22,s*.3);ctx.lineTo(-s*.22,s*.02);ctx.closePath();ctx.fill()}
  else if(g==='heart'){ctx.beginPath();ctx.moveTo(0,s*.3);ctx.bezierCurveTo(-s*.5,-s*.05,-s*.28,-s*.38,0,-s*.14);ctx.bezierCurveTo(s*.28,-s*.38,s*.5,-s*.05,0,s*.3);ctx.fill()}
  else if(g==='shield'){ctx.beginPath();ctx.moveTo(0,-s*.34);ctx.lineTo(s*.28,-s*.2);ctx.lineTo(s*.26,s*.08);ctx.quadraticCurveTo(s*.2,s*.26,0,s*.36);ctx.quadraticCurveTo(-s*.2,s*.26,-s*.26,s*.08);ctx.lineTo(-s*.28,-s*.2);ctx.closePath();ctx.fill()}
  else{ctx.beginPath();ctx.arc(0,0,s*.16,0,6.283);ctx.fill()}
  ctx.restore();
}
function iconCanvas(key,size=96){
  const t=TY[key],c=document.createElement('canvas');c.width=c.height=size;const x=c.getContext('2d');
  x.translate(size/2,size/2);
  const g=x.createRadialGradient(0,0,size*.1,0,0,size*.48);g.addColorStop(0,t.col);g.addColorStop(1,'#031230');
  x.beginPath();x.arc(0,0,size*.46,0,6.283);x.fillStyle=g;x.fill();
  x.lineWidth=size*.05;x.strokeStyle=t.col;x.stroke();
  glyphPath(t.glyph,x,size);
  return c;
}
const iconURL={};
for(const k of C.TYPE_ORDER)iconURL[k]=iconCanvas(k,64).toDataURL('image/png');

/* ---------- sahna ---------- */
function initScene(){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.setSize(innerWidth,innerHeight);
  renderer.setClearColor(0x020a20,1);
  renderer.domElement.setAttribute('role','img');
  renderer.domElement.setAttribute('aria-label','Buxoro viloyatining 3D xaritasi. Hududlar va muassasalar yon panellardagi ro‘yxatlar orqali ham tanlanadi.');
  document.body.prepend(renderer.domElement);
  const scene=new T.Scene();scene.fog=new T.Fog(0x020a20,300,900);
  const camera=new T.PerspectiveCamera(42,innerWidth/innerHeight,1,2200);
  scene.add(new T.AmbientLight(0x6fa4ff,.75));
  const sun=new T.DirectionalLight(0xbfe4ff,.95);sun.position.set(-160,260,140);scene.add(sun);
  const rim=new T.DirectionalLight(0x2a7bff,.45);rim.position.set(180,90,-200);scene.add(rim);
  Object.assign(gx,{renderer,scene,camera,pickables:[],clock:new T.Clock(),dlabels:[]});

  const grid=new T.GridHelper(700,56,0x0b4a8a,0x08294f);grid.material.transparent=true;grid.material.opacity=.45;grid.position.y=-.2;scene.add(grid);
  const disc=new T.Mesh(new T.CircleGeometry(380,72).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0x03122e,transparent:true,opacity:.9}));
  disc.position.y=-.5;scene.add(disc);
  const ring=new T.Mesh(new T.RingGeometry(186,188.4,120).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0x27d8ff,transparent:true,opacity:.35,blending:T.AdditiveBlending,depthWrite:false}));
  ring.position.y=-.1;scene.add(ring);gx.ring=ring;

  const n=520,pa=new Float32Array(n*3);
  for(let i=0;i<n;i++){pa[i*3]=(Math.random()-.5)*380;pa[i*3+1]=Math.random()*80;pa[i*3+2]=(Math.random()-.5)*380}
  const pg=new T.BufferGeometry();pg.setAttribute('position',new T.BufferAttribute(pa,3));
  gx.dust=new T.Points(pg,new T.PointsMaterial({color:0x6fdcff,size:1.6,transparent:true,opacity:.55,depthWrite:false,blending:T.AdditiveBlending}));
  scene.add(gx.dust);

  gx.root=new T.Group();scene.add(gx.root);       // tumanlar
  gx.towers=new T.Group();scene.add(gx.towers);   // muassasalar
  gx.fx=new T.Group();scene.add(gx.fx);
  gx.mark=new T.Group();scene.add(gx.mark);       // tanlov belgisi
}

function ringOrient(r){let a=0;const n=r.length/2;for(let i=0;i<n;i++){const j=(i+1)%n;a+=r[2*i]*r[2*j+1]-r[2*j]*r[2*i+1]}return a/2}
function ringsToShapes(rings){
  // ichma-ich halqalar: juft chuqurlik — tashqi kontur, toq — teshik
  const items=rings.map((r,i)=>({r,i,a:Math.abs(ringOrient(r))})).filter(o=>o.r.length>=6&&o.a>.01);
  const depth=o=>items.filter(p=>p!==o&&p.a>o.a&&C.inPoly(o.r[0],o.r[1],[p.r])).length;
  const outers=[],holes=[];
  for(const o of items){(depth(o)%2===0?outers:holes).push(o)}
  const mk=o=>{const s=new T.Shape();for(let i=0;i<o.r.length;i+=2){const [x,y]=W(o.r[i],o.r[i+1]);if(i===0)s.moveTo(x,-y);else s.lineTo(x,-y)}return s};
  const shapes=outers.map(o=>({o,s:mk(o)}));
  for(const h of holes){
    const owner=shapes.filter(s=>C.inPoly(h.r[0],h.r[1],[s.o.r])).sort((a,b)=>a.o.a-b.o.a)[0];
    if(owner){const p=new T.Path();for(let i=0;i<h.r.length;i+=2){const [x,y]=W(h.r[i],h.r[i+1]);if(i===0)p.moveTo(x,-y);else p.lineTo(x,-y)}owner.s.holes.push(p)}
  }
  return shapes.map(s=>s.s);
}

const GRAD_KEY='rahbariyat-grad';
function districtMaterial(color){
  const m=new T.MeshLambertMaterial({color,emissive:new T.Color(color).multiplyScalar(.22),transparent:true,opacity:.96});
  m.onBeforeCompile=sh=>{
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying float vH;').replace('#include <begin_vertex>','#include <begin_vertex>\nvH=position.y;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying float vH;').replace('#include <dithering_fragment>','gl_FragColor.rgb*=clamp(.5+vH*.16,.5,1.25);\n#include <dithering_fragment>');
  };
  m.customProgramCacheKey=()=>GRAD_KEY;
  return m;
}
const DCOL={good:0x136f9c,warn:0x1b5a96,bad:0x28468a,none:0x153f78};
const OUT={good:0x35f0a0,warn:0xffc83d,bad:0xff5a5a,none:0x5fd8ff};

function buildDistricts(){
  for(const m of [...gx.root.children]){gx.root.remove(m);m.traverse(o=>{o.geometry?.dispose();o.material?.dispose?.()})}
  gx.pickables=gx.pickables.filter(o=>o.userData.kind!=='district');
  gx.districtMeshes=new Map();
  const items=S.model?S.model.items:[];
  const stats=C.districtStats(items,GEO_KEYS);
  S.dstats=stats;
  for(const g of GEO){
    const st=stats[g.key];const cls=C.scoreClass(st.avg);
    const city=/shahri$/.test(g.key);
    const depth=(city?4.8:2.0)+(st.avg===null?0:st.avg/100*2.4);
    const shapes=ringsToShapes(g.r);if(!shapes.length)continue;
    const geom=new T.ExtrudeGeometry(shapes,{depth,bevelEnabled:false,curveSegments:1});
    geom.rotateX(-Math.PI/2);
    const mesh=new T.Mesh(geom,districtMaterial(DCOL[cls]));
    mesh.userData={kind:'district',key:g.key,depth,cls};
    gx.root.add(mesh);gx.pickables.push(mesh);gx.districtMeshes.set(g.key,mesh);
    const pts=[];
    for(const r of g.r){for(let i=0;i<r.length;i+=2){const j=(i+2)%r.length;const [a,b]=W(r[i],r[i+1]),[c,d]=W(r[j],r[j+1]);pts.push(a,depth+.05,b,c,depth+.05,d)}}
    const lg=new T.BufferGeometry();lg.setAttribute('position',new T.Float32BufferAttribute(pts,3));
    const ln=new T.LineSegments(lg,new T.LineBasicMaterial({color:OUT[cls],transparent:true,opacity:.9,blending:T.AdditiveBlending,depthWrite:false}));
    ln.userData.kind='outline';gx.root.add(ln);
    mesh.userData.outline=ln;
    g.__depth=depth;
  }
}

/* ---------- hudud nomlari (HTML teglar, to'qnashuvdan qochadi) ---------- */
function buildDistrictLabels(){
  for(const l of gx.dlabels||[])l.el.remove();
  gx.dlabels=[];
  for(const g of GEO){
    if(g.key==='Kogon tumani'||!gx.districtMeshes.has(g.key))continue;
    const st=S.dstats?.[g.key];if(!st)continue;
    const cls=C.scoreClass(st.avg);
    const short=g.key==='Buxoro tumani'?'Buxoro t.':g.name.replace(/ tumani$/,'').replace(/ shahri$/,' sh.');
    const el=document.createElement('span');el.className='dlb '+cls;el.dataset.key=g.key;
    el.append(DV.icon(cls==='good'?'good':cls==='warn'?'warn':cls==='bad'?'bad':'none'),document.createTextNode(short+' '));
    const b=document.createElement('b');b.textContent=st.avg===null?'—':kf(st.avg);el.appendChild(b);
    document.body.appendChild(el);
    const [x,z]=W(g.c[0],g.c[1]);
    el.style.display='';const w=el.offsetWidth,h=el.offsetHeight;el.style.display='none';
    gx.dlabels.push({el,key:g.key,x,z,y:(g.__depth||3)+9,w,h,count:st.count});
  }
}
const v3=new T.Vector3();
function updateDistrictLabels(){
  if(!gx.dlabels||!gx.dlabels.length)return;
  const fr=freeRect(),sel=S.district?meshKey(S.district):null,placed=[];
  const order=gx.dlabels.slice().sort((a,b)=>(b.key===sel)-(a.key===sel)||b.count-a.count);
  for(const L of order){
    v3.set(L.x,L.y,L.z).project(gx.camera);
    const px=(v3.x+1)/2*innerWidth,py=(1-v3.y)/2*innerHeight;
    let show=v3.z<1&&px>fr.x0+L.w/2&&px<fr.x1-L.w/2&&py>fr.y0+L.h/2&&py<fr.y1-L.h/2;
    if(show){
      const r=[px-L.w/2-4,py-L.h/2-2,px+L.w/2+4,py+L.h/2+2];
      if(placed.some(q=>!(r[2]<q[0]||r[0]>q[2]||r[3]<q[1]||r[1]>q[3])))show=false;else placed.push(r);
    }
    if(show!==L.shown){L.el.style.display=show?'':'none';L.shown=show}
    if(show){L.el.style.transform=`translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-50%)`;L.el.classList.toggle('sel',L.key===sel)}
  }
}

/* ---------- muassasa minoralari ---------- */
function towerGeom(key,h){
  switch(key){
    case 'SHTB':return new T.CylinderGeometry(1.7,2.1,h,6);
    case 'TTB':return new T.BoxGeometry(3.2,h,3.2);
    case 'DPM':return new T.CylinderGeometry(.6,2.0,h,8);
    case 'OP':return new T.BoxGeometry(2.2,h,2.2);
    case 'OShP':return new T.CylinderGeometry(1.1,1.4,h,12);
    default:return new T.SphereGeometry(1.2,12,8);
  }
}
const SPR={SHTB:6.2,TTB:5.4,DPM:5.0,OP:3.2,OShP:2.8,X:2.8},PARENT=new Set(['SHTB','TTB','DPM']);
const spriteMat={};
function spriteFor(key,scale){
  if(!spriteMat[key]){spriteMat[key]=new T.SpriteMaterial({map:new T.CanvasTexture(iconCanvas(key,128)),transparent:true,depthTest:false,depthWrite:false});spriteMat[key].__shared=true}
  const sp=new T.Sprite(spriteMat[key]);
  sp.scale.set(scale,scale,1);sp.renderOrder=10;return sp;
}
function clearTowers(){
  for(const grp of [gx.towers,gx.fx,gx.mark]){for(const m of [...grp.children]){grp.remove(m);m.traverse(o=>{o.geometry?.dispose();if(o.material&&!o.material.__shared)o.material.dispose?.()})}}
  gx.pickables=gx.pickables.filter(o=>o.userData.kind==='district');
  gx.tmap=new Map();
}
function districtTop(key){
  const g=GEO.find(q=>q.key===meshKey(key));return g?.__depth??3;
}
function buildTowers(){
  clearTowers();
  if(!S.model)return;
  const it=S.model.items;
  const {pos}=C.layout(it,GEO);S.pos=pos;
  for(const i of it){
    const p=pos.get(i.id);if(!p)continue;
    const t=TY[i.type]||TY.X;
    const [wx,wz]=W(p.x,p.y);
    const base=districtTop(p.key);
    const h=t.h*(i.cls==='none'?.9:.9+(i.score||0)/100*.35);
    const grp=new T.Group();grp.position.set(wx,base,wz);
    const body=new T.Mesh(towerGeom(i.type,h),new T.MeshLambertMaterial({color:new T.Color(t.col),emissive:new T.Color(t.col).multiplyScalar(.5)}));
    body.position.y=h/2;grp.add(body);
    const ringM=new T.Mesh(new T.RingGeometry(2.6,3.3,40).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:CLS[i.cls].c,transparent:true,opacity:.95,side:T.DoubleSide,depthWrite:false}));
    ringM.position.y=.08;grp.add(ringM);
    const beam=new T.Mesh(new T.CylinderGeometry(.16,.16,6,6,1,true),new T.MeshBasicMaterial({color:CLS[i.cls].c,transparent:true,opacity:.55,blending:T.AdditiveBlending,depthWrite:false}));
    beam.position.y=h+3;grp.add(beam);
    const spBase=SPR[i.type]||SPR.X;const sp=spriteFor(i.type,spBase);sp.position.y=h+6;sp.userData={kind:'inst',id:i.id};grp.add(sp);
    grp.userData={kind:'inst',id:i.id,type:i.type};
    body.userData={kind:'inst',id:i.id};
    gx.towers.add(grp);gx.pickables.push(body,sp);
    gx.tmap.set(i.id,{grp,body,ring:ringM,beam,sp,h,base,spBase,parent:PARENT.has(i.type),dim:false});
  }
  applyVisibility();
}

/** Kontekst (hudud) va fokus (KPI holati / ogohlantirish) bo'yicha minoralarni yoqadi yoki xiralashtiradi. */
function applyVisibility(){
  if(!S.model||!gx.tmap)return;
  for(const i of S.model.items){
    const o=gx.tmap.get(i.id);if(!o)continue;
    o.grp.visible=!S.off.has(i.type);
    const inCtx=!S.district||i.key===S.district;
    const inFocus=!S.focusIds||S.focusIds.has(i.id);
    o.dim=!(inCtx&&inFocus);
    o.grp.scale.setScalar(o.dim?.5:1);
  }
}

/* ---------- boshqaruv (orbit/zoom/pan) ---------- */
const RMIN=30,RMAX=900;
const view={tx:0,ty:0,tz:0,r:400,az:0,pol:.9,goal:null,auto:false};
const HOME={tx:0,ty:0,tz:0,r:400,az:0,pol:.95};
/** Kameraning ko'rinadigan maydoni: yon panellar, yuqori tasma va pastki satr oralig'i.
    Har kadrda DOM o'lchanmasligi uchun natija keshlanadi; maket o'zgarganda (ResizeObserver, resize) bekor qilinadi. */
let FR=null;
function freeRect(){
  if(FR)return FR;
  const r={x0:0,y0:0,x1:innerWidth,y1:innerHeight};
  const rect=sel=>{const e=$(sel);return e?e.getBoundingClientRect():null};
  const band=rect('#band'),foot=rect('#foot');
  if(innerWidth>900){
    const L=rect('#L'),R=rect('#R');
    if(L)r.x0=L.right+12;if(R)r.x1=R.left-12;
    if(band)r.y0=band.bottom+8;if(foot)r.y1=foot.top-6;
  }else{
    if(band)r.y0=band.bottom+4;
    const sheet=document.body.classList.contains('sheet-open')?rect('#sheet'):null;
    r.y1=sheet?sheet.top-4:(foot?foot.top-4:innerHeight-60);
  }
  if(r.x1-r.x0<160){r.x0=0;r.x1=innerWidth}
  if(r.y1-r.y0<120){r.y0=0;r.y1=innerHeight}
  return (FR=r);
}
function applyViewOffset(){
  if(!hasGL())return;
  FR=null;const fr=freeRect();                       // maket o'zgargan paytda har doim yangidan o'lchanadi
  const ox=(fr.x0+fr.x1)/2-innerWidth/2,oy=(fr.y0+fr.y1)/2-innerHeight/2;
  gx.camera.aspect=innerWidth/innerHeight;
  gx.camera.setViewOffset(innerWidth,innerHeight,-ox,-oy,innerWidth,innerHeight);
}
/** Butun viloyat (~270 × ~185 birlik) ko'rinadigan maydonga sig'ishi uchun masofa. */
function homeDistance(){
  FR=null;const fr=freeRect(),fw=Math.max(200,fr.x1-fr.x0),fh=Math.max(160,fr.y1-fr.y0);
  const tanV=Math.tan(21*Math.PI/180);
  const dW=270*innerHeight/(2*tanV*fw)*1.04,dH=185*innerHeight/(2*tanV*fh)*1.04;
  return Math.min(RMAX,Math.max(240,dW,dH));
}
function refreshHome(){HOME.r=homeDistance()}
function setCamera(){
  const c=gx.camera,sp=Math.sin(view.pol),cp=Math.cos(view.pol);
  c.position.set(view.tx+view.r*sp*Math.sin(view.az),view.ty+view.r*cp,view.tz+view.r*sp*Math.cos(view.az));
  c.lookAt(view.tx,view.ty,view.tz);
}
function flyTo(g){
  if(reduceMotion){Object.assign(view,g);view.goal=null;return}
  view.goal={...g};
}
function stepGoal(dt){
  const g=view.goal;if(!g)return;
  const k=1-Math.pow(.0009,dt);
  let done=true;
  for(const key of ['tx','ty','tz','r','az','pol']){
    if(g[key]===undefined)continue;
    const d=g[key]-view[key];
    if(Math.abs(d)>(key==='r'?.4:.002))done=false;
    view[key]+=d*k;
  }
  if(done)view.goal=null;
}
function userTookOver(){S.touched=true;view.goal=null;view.auto=false;$('#bRot').setAttribute('aria-pressed','false');tourStop()}
function initControls(){
  const el=gx.renderer.domElement;
  const ptr=new Map();let last=null,moved=0,mode='rot',pinch=0;
  el.addEventListener('pointerdown',e=>{el.setPointerCapture(e.pointerId);ptr.set(e.pointerId,[e.clientX,e.clientY]);moved=0;userTookOver();
    mode=(e.button===2||e.shiftKey||e.ctrlKey)?'pan':'rot';last=[e.clientX,e.clientY];
    if(ptr.size===2){const [a,b]=[...ptr.values()];pinch=Math.hypot(a[0]-b[0],a[1]-b[1])}el.style.cursor='grabbing'});
  el.addEventListener('pointermove',e=>{
    if(!ptr.has(e.pointerId)){hover(e);return}
    const prev=ptr.get(e.pointerId);ptr.set(e.pointerId,[e.clientX,e.clientY]);
    if(ptr.size===2){
      const [a,b]=[...ptr.values()];const d=Math.hypot(a[0]-b[0],a[1]-b[1]);
      if(pinch)view.r=Math.min(RMAX,Math.max(RMIN,view.r*pinch/d));pinch=d;
      const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2;if(last){panBy(mx-last[0],my-last[1])}last=[mx,my];moved+=5;return;
    }
    const dx=e.clientX-prev[0],dy=e.clientY-prev[1];moved+=Math.abs(dx)+Math.abs(dy);
    if(mode==='pan')panBy(dx,dy);
    else{view.az-=dx*.0055;view.pol=Math.min(1.45,Math.max(.12,view.pol-dy*.0045))}
  });
  const up=e=>{ptr.delete(e.pointerId);el.style.cursor='grab';if(ptr.size<2)pinch=0;if(ptr.size===0&&moved<6&&e.type==='pointerup')pick(e)};
  el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
  el.addEventListener('pointerleave',()=>DV_tip.hide());
  el.addEventListener('contextmenu',e=>e.preventDefault());
  el.addEventListener('wheel',e=>{e.preventDefault();userTookOver();view.r=Math.min(RMAX,Math.max(RMIN,view.r*Math.exp(e.deltaY*.0011)))},{passive:false});
  addEventListener('keydown',e=>{
    if(/input|select|textarea/i.test(e.target.tagName))return;
    const s=e.shiftKey?3:1;
    if(e.key==='ArrowLeft')view.az+=.06*s;else if(e.key==='ArrowRight')view.az-=.06*s;
    else if(e.key==='ArrowUp')view.pol=Math.max(.12,view.pol-.05*s);else if(e.key==='ArrowDown')view.pol=Math.min(1.45,view.pol+.05*s);
    else if(e.key==='+'||e.key==='=')view.r=Math.max(RMIN,view.r*.9);else if(e.key==='-')view.r=Math.min(RMAX,view.r*1.1);
    else if(e.key==='Escape'){goUp();return}
    else return;
    userTookOver();
  });
}
function panBy(dx,dy){
  const k=view.r*.0018;
  const rx=Math.cos(view.az),rz=-Math.sin(view.az);
  const fx=-Math.sin(view.az),fz=-Math.cos(view.az);
  view.tx-=(dx*rx)*k;view.tz-=(dx*rz)*k;
  view.tx+=dy*fx*k;view.tz+=dy*fz*k;
  view.tx=Math.max(-150,Math.min(150,view.tx));view.tz=Math.max(-150,Math.min(150,view.tz));
}

/* ---------- tanlash va tooltip ---------- */
const ray=new T.Raycaster(),mouse=new T.Vector2();
let V=null,DV_tip={hide(){}};
function hitAt(e){
  const r=gx.renderer.domElement.getBoundingClientRect();
  mouse.set(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1);
  ray.setFromCamera(mouse,gx.camera);
  const hits=ray.intersectObjects(gx.pickables,false);
  const h=hits.find(x=>x.object.userData.kind==='inst'&&x.object.visible&&gx.tmap.get(x.object.userData.id)?.grp.visible)||hits.find(x=>x.object.userData.kind==='district');
  return h?h.object.userData:null;
}
function hover(e){
  const u=hitAt(e);
  if(!u){DV_tip.hide();gx.renderer.domElement.style.cursor='grab';return}
  if(u.kind==='inst'){
    const i=S.model?.items.find(x=>x.id===u.id);if(!i){DV_tip.hide();return}
    DV_tip.show(e.clientX,e.clientY,i.name,[[(TY[i.type]||TY.X).full,i.score===null?'—':kf(i.score)],['KPI holati',CLS[i.cls].t]]);
  }else{
    const st=S.dstats?.[u.key];
    DV_tip.show(e.clientX,e.clientY,geoName(u.key),[['muassasa',st?String(st.count):'0'],['o‘rtacha KPI',st&&st.avg!==null?kf(st.avg):'—']]);
  }
  gx.renderer.domElement.style.cursor='pointer';
}
function pick(e){
  const u=hitAt(e);
  if(!u)return;
  if(u.kind==='inst')selectInst(u.id,true);else selectDistrict(u.key,true);
}

/* ---------- kontekst: viloyat → hudud → muassasa ---------- */
function openSheet(){if(innerWidth<=900){FR=null;document.body.classList.add('sheet-open');$('#bPan').setAttribute('aria-expanded','true');requestAnimationFrame(applyViewOffset)}}
function closeSheet(){FR=null;document.body.classList.remove('sheet-open');$('#bPan').setAttribute('aria-expanded','false');requestAnimationFrame(()=>{applyViewOffset();refreshHome()})}
/** Berilgan kenglik × chuqurlik (dunyo birligi)dagi hudud ko'rinadigan maydonga sig'ishi uchun masofa. */
function fitDistance(ww,wd,margin){
  FR=null;const fr=freeRect(),fw=Math.max(200,fr.x1-fr.x0),fh=Math.max(160,fr.y1-fr.y0);
  const tanV=Math.tan(21*Math.PI/180);
  const dW=ww*innerHeight/(2*tanV*fw)*margin,dH=wd*.8*innerHeight/(2*tanV*fh)*margin;
  return Math.min(RMAX,Math.max(dW,dH));
}
function districtView(key){
  const g=GEO.find(q=>q.key===meshKey(key));if(!g)return null;
  const [x0,x1,y0,y1]=C.bbox(g.r);
  const [cx,cz]=W((x0+x1)/2,(y0+y1)/2);
  /* Joriy burchakda (azimut) hudud ekrandagi kengligi va chuqurligini aniq o'lchaymiz: Peshku/Romitan kabi
     diagonal cho'zilgan katta hududlar ham yon panellar ostiga chiqib ketmasligi uchun. */
  const az=view.goal&&view.goal.az!==undefined?view.goal.az:view.az;
  const rx=Math.cos(az),rz=-Math.sin(az),fx=-Math.sin(az),fz=-Math.cos(az);
  let a0=1e9,a1=-1e9,b0=1e9,b1=-1e9;
  for(const ring of g.r)for(let k=0;k<ring.length;k+=2){
    const [px,pz]=W(ring[k],ring[k+1]);
    const dx=px-cx,dz=pz-cz,a=dx*rx+dz*rz,b=dx*fx+dz*fz;
    if(a<a0)a0=a;if(a>a1)a1=a;if(b<b0)b0=b;if(b>b1)b1=b;
  }
  const ma=(a0+a1)/2,mb=(b0+b1)/2;                      // ekrandagi qutining markazi (xarita markazi emas)
  return {tx:cx+ma*rx+mb*fx,ty:0,tz:cz+ma*rz+mb*fz,r:Math.max(100,fitDistance(a1-a0,b1-b0,1.2)),pol:.9};
}
function selectInst(id,fly){
  const i=S.model?.items.find(x=>x.id===id);if(!i)return;
  S.sel=id;S.district=i.key;
  const o=gx.tmap?.get(id);
  if(o&&fly){const p=o.grp.position;flyTo({tx:p.x,ty:p.y,tz:p.z,r:Math.min(view.r,85),pol:.85})}
  renderAll();openSheet();
  announce(`${i.name}: KPI ${i.score===null?'baholanmagan':kf(i.score)}`);
}
function selectDistrict(key,fly){
  S.sel=null;S.district=key;
  if(fly){const dv=districtView(key);if(dv)flyTo(dv)}
  renderAll();openSheet();
  const st=S.dstats?.[key];
  announce(`${geoName(key)}: ${st?st.count:0} ta muassasa, o‘rtacha KPI ${st&&st.avg!==null?kf(st.avg):'yo‘q'}`);
}
function goUp(){
  if(S.sel){S.sel=null;const dv=S.district?districtView(S.district):null;if(dv)flyTo(dv);renderAll();return}
  if(S.district||S.cls||S.alert)reset();
}
function reset(){
  S.sel=null;S.district=null;S.cls=null;S.alert=null;
  flyTo({...HOME});renderAll();
}
function toggleFocus(kind,id){
  const was=S[kind]===id;
  S.cls=null;S.alert=null;
  if(!was)S[kind]=id;
  renderAll();
}
function focusInfo(d){
  if(S.cls){
    const items=d.items.filter(i=>i.cls===S.cls).sort((a,b)=>(a.score??999)-(b.score??999)||a.name.localeCompare(b.name));
    return {kind:'cls',id:S.cls,label:DV.ST[S.cls].label+' KPI — muassasalar',items};
  }
  if(S.alert){
    const items=C.matchAlert(d.items,S.alert,d.alertCtx);
    return {kind:'alert',id:S.alert,label:(DV.ALERT_TXT[S.alert]||{t:S.alert}).t,items};
  }
  return {kind:null,id:null,label:'',items:null};
}

/* ---------- belgilar ---------- */
function highlightDistricts(){
  if(!gx.districtMeshes)return;
  const sel=S.district?meshKey(S.district):null;
  for(const [k,m] of gx.districtMeshes){
    const on=sel&&k===sel,dim=sel&&!on;
    m.material.color.setHex(DCOL[m.userData.cls]).multiplyScalar(dim?.5:1);
    m.material.emissive.setHex(DCOL[m.userData.cls]).multiplyScalar(on?.6:dim?.08:.22);
    if(m.userData.outline)m.userData.outline.material.opacity=on?1:.8;
  }
}
function renderMarker(){
  if(!gx.mark)return;
  for(const m of [...gx.mark.children]){gx.mark.remove(m);m.geometry?.dispose();m.material?.dispose()}
  if(!S.sel)return;const o=gx.tmap?.get(S.sel);if(!o)return;
  const r=new T.Mesh(new T.RingGeometry(4,4.7,48).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.95,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}));
  r.position.copy(o.grp.position);r.position.y+=.15;r.userData.pulse=true;gx.mark.add(r);
}
const lbl=document.createElement('div');lbl.className='lb';lbl.hidden=true;document.body.appendChild(lbl);
function updateLabel(){
  if(!S.sel){lbl.hidden=true;return}
  const o=gx.tmap?.get(S.sel),i=S.model?.items.find(x=>x.id===S.sel);if(!o||!i){lbl.hidden=true;return}
  v3.copy(o.grp.position);v3.y+=o.h+3+o.spBase*Math.min(1,Math.max(.5,view.r/380))*1.5;v3.project(gx.camera);
  if(v3.z>1){lbl.hidden=true;return}
  lbl.hidden=false;lbl.textContent=i.name;
  lbl.style.left=((v3.x+1)/2*innerWidth)+'px';lbl.style.top=((1-v3.y)/2*innerHeight)+'px';
}

/* ---------- dashboard chizish ---------- */
function dashInput(){
  const history=[];
  for(let n=TREND_MONTHS-1;n>=0;n--){
    const m=monthAdd(S.month,-n);
    history.push({month:m,items:m===S.month?S.model.items:(S.hist.get(m)||null)});
  }
  const st={};
  for(const k of ['kpi','qr','appeals','reports','feed','ona'])if(S.status[k]!==undefined)st[k]=S.status[k];
  return {district:S.district,inst:S.sel,geoKeys:GEO_KEYS,history,ona:S.ona,feed:S.feed,now:Date.now(),status:st};
}
function renderAll(){
  if(!S.model)return;
  const d=C.dashboard(S.model,dashInput());S.d=d;
  const focus=focusInfo(d);
  S.focusIds=focus.kind?new Set(focus.items.map(i=>i.id)):null;
  V.render({d,month:S.month,focus,off:S.off,sel:S.sel,updatedAt:S.updatedAt,onaAt:S.onaAt,trendLoading:S.trendLoading});
  const counts={};for(const i of S.model.items)counts[i.type]=(counts[i.type]||0)+1;
  V.renderChips(counts,S.off);
  if(hasGL()){highlightDistricts();applyVisibility();renderMarker()}
}
function renderSearch(){
  const q=C.norm(S.query);
  V.renderSearch(q&&S.model?S.model.items.filter(i=>C.norm(i.name).includes(q)).slice(0,12):[],q);
}

/* ---------- ma'lumot yuklash ---------- */
const failMsg=e=>e&&e.status===403?'Bu sahifa faqat rahbariyat uchun.':(e&&e.message)||'Ma’lumot olinmadi';
function fatal(msg){const f=$('#fatal');f.textContent=msg;f.hidden=false;$('#busy').hidden=true}
function goLogin(){location.href='/'}

/** Asosiy manbalar: reyestr, oylik KPI/QR/murojaat va hisobotlar. */
async function load({silent=false}={}){
  const seq=++S.loadSeq,month=S.month;
  if(!silent)$('#busy').hidden=false;
  $('#fatal').hidden=true;if(!silent)document.body.classList.add('stale');$('#refresh').classList.add('spin');
  try{
    const [inst,live,rep]=await Promise.allSettled([api('/api/institutions'),api('/api/nazorat/live?month='+encodeURIComponent(month)),api('/api/reports?period='+encodeURIComponent(month))]);
    if(seq!==S.loadSeq)return;
    for(const r of [inst,live,rep])if(r.status==='rejected'&&r.reason&&r.reason.status===401){goLogin();return}
    if(inst.status==='rejected'){
      if(!S.model||!silent)fatal(failMsg(inst.reason));
      return;
    }
    const lv=live.status==='fulfilled'?live.value:{};
    const unavailable={ok:false,error:'SOURCE_UNAVAILABLE'};
    S.status={kpi:lv.kpi||unavailable,qr:lv.qr||unavailable,appeals:lv.appeals||unavailable,reports:{ok:rep.status==='fulfilled'&&Array.isArray(rep.value),error:'SOURCE_UNAVAILABLE'},
      feed:S.status.feed,ona:S.status.ona};
    S.model=C.buildModel({institutions:Array.isArray(inst.value)?inst.value:[],kpi:lv.kpi?.ok?lv.kpi:null,qr:lv.qr?.ok?lv.qr:null,appeals:lv.appeals?.ok?lv.appeals:null,
      reports:rep.status==='fulfilled'&&Array.isArray(rep.value)?rep.value:null});
    S.updatedAt=new Date();
    if(S.sel&&!S.model.items.some(i=>i.id===S.sel))S.sel=null;
    if(S.district&&!S.model.items.some(i=>i.key===S.district)){S.district=null;S.sel=null}
    if(hasGL()){buildDistricts();buildTowers();buildDistrictLabels()}
    renderAll();
    if(hasGL()&&!S.laidOut){S.laidOut=true;refreshHome();applyViewOffset();if(!S.touched&&!S.sel&&!S.district)flyTo({...HOME})}
    if(!S.model.items.length)fatal('Muassasalar ro‘yxati bo‘sh — reyestr yoki KPI manbasini tekshiring.');
    else if(live.status==='rejected')fatal('KPI/QR/murojaat manbalariga ulanib bo‘lmadi: '+failMsg(live.reason));
  }catch(e){
    if(seq!==S.loadSeq)return;
    if(e.status===401){goLogin();return}
    fatal(failMsg(e));
  }finally{
    if(seq===S.loadSeq){$('#busy').hidden=true;document.body.classList.remove('stale');$('#refresh').classList.remove('spin')}
  }
}
/** Qo'shimcha manbalar: kunlik oqim (mahalliy baza) va Ona-bola. Sekin bo'lishi mumkin — birinchi chizishni kechiktirmaydi. */
async function loadFeed(){
  const [qr,ap]=await Promise.allSettled([api('/api/qr'),api('/api/appeals')]);
  for(const r of [qr,ap])if(r.status==='rejected'&&r.reason&&r.reason.status===401){goLogin();return}
  // ma'lumotni minimallashtirish: API izoh va murojaat matnini ham qaytaradi — bu sahifa ularni ishlatmaydi va xotirada saqlamaydi
  const q=qr.status==='fulfilled'&&Array.isArray(qr.value)?qr.value.map(r=>({institution_id:r.institution_id,rating:r.rating,created_at:r.created_at})):null;
  const a=ap.status==='fulfilled'&&Array.isArray(ap.value)?ap.value.map(r=>({institution_id:r.institution_id,status:r.status,created_at:r.created_at,resolved_at:r.resolved_at})):null;
  S.feed=q||a?{qr:q,appeals:a}:null;
  S.status.feed={ok:Boolean(q||a),error:'SOURCE_UNAVAILABLE'};
  renderAll();
}
async function loadOna(){
  try{
    const o=await api('/api/ona-bola/status');
    S.ona=o;S.onaAt=new Date();
    S.status.ona=o.statsConnected?{ok:true}:o.statsError?{ok:false,error:'SOURCE_UNAVAILABLE'}:{ok:null};
  }catch(e){
    if(e.status===401){goLogin();return}
    S.ona=null;S.status.ona={ok:false,error:'SOURCE_UNAVAILABLE'};
  }
  renderAll();
}
/** Oldingi oylar dinamikasi: har oy uchun bitta so'rov, ketma-ket (manbalarga ortiqcha yuk bermaslik uchun), natija sessiyada saqlanadi. */
const trendMissing=()=>Array.from({length:TREND_MONTHS-1},(_,n)=>monthAdd(S.month,-(n+1))).filter(m=>!S.hist.has(m));
async function loadTrend(){
  if(!S.model||!trendMissing().length)return;
  const run=++S.trendRun;
  S.trendLoading=true;renderAll();
  try{
    for(const m of trendMissing()){
      if(run!==S.trendRun||document.visibilityState==='hidden')break;
      let live;
      try{live=await api('/api/nazorat/live?month='+encodeURIComponent(m))}catch(e){if(e.status===401){goLogin();return}break}
      if(run!==S.trendRun)break;
      if(!live.kpi||!live.kpi.ok)break;
      const reg=S.model.items.map(i=>({id:i.id,name:i.name,district:i.district,type:i.type,parent_id:i.parentId}));
      const model=C.buildModel({institutions:reg,kpi:live.kpi});
      S.hist.set(m,model.items.map(i=>({id:i.id,name:i.name,key:i.key,type:i.type,score:i.score,cls:i.cls})));
      renderAll();
    }
  }finally{if(run===S.trendRun){S.trendLoading=false;renderAll()}}
}

/* ---------- avto-ko'rik, ekran, yangilash ---------- */
function tourStep(){
  if(!S.model)return;
  const keys=C.rankDistricts(S.model.items,GEO_KEYS).map(r=>r.key);
  S.tourIdx=(S.tourIdx+1)%(keys.length+1);
  S.sel=null;
  if(S.tourIdx===keys.length){S.district=null;S.cls=null;S.alert=null;flyTo({...HOME});renderAll()}
  else selectDistrict(keys[S.tourIdx],true);
}
function tourStart(){
  if(S.tour)return;
  S.tour=true;$('#bTour').setAttribute('aria-pressed','true');
  $('#bTour').replaceChildren(DV.icon('pause'));
  tourStep();S.tourTimer=setInterval(tourStep,TOUR_MS);
}
function tourStop(){
  if(!S.tour)return;
  S.tour=false;clearInterval(S.tourTimer);
  const b=$('#bTour');b.setAttribute('aria-pressed','false');b.replaceChildren(DV.icon('play'));
}
function toggleFullscreen(){
  const el=document.documentElement;
  if(document.fullscreenElement)document.exitFullscreen?.();else el.requestFullscreen?.().catch(()=>{});
}

/* ---------- animatsiya ---------- */
function frame(){
  requestAnimationFrame(frame);
  const dt=Math.min(.05,gx.clock.getDelta()),t=gx.clock.elapsedTime;
  if(view.auto)view.az+=dt*.08;
  stepGoal(dt);
  view.r=Math.min(RMAX,Math.max(RMIN,view.r));
  setCamera();
  gx.scene.fog.near=view.r*1.15;gx.scene.fog.far=view.r*3.4;
  if(gx.dust&&!reduceMotion){gx.dust.rotation.y+=dt*.01}
  if(gx.ring)gx.ring.material.opacity=reduceMotion?.32:.28+.12*Math.sin(t*1.4);
  for(const m of gx.mark.children){if(m.userData.pulse&&!reduceMotion){const s=1+.18*Math.sin(t*4);m.scale.set(s,1,s)}}
  const lod=Math.min(1,Math.max(.5,view.r/380)),showSmall=view.r<330;
  if(gx.tmap)for(const o of gx.tmap.values()){
    if(!o.grp.visible)continue;
    o.beam.material.opacity=o.dim?.12:reduceMotion?.5:.4+.2*Math.sin(t*2+o.base*3);
    const z=o.spBase*lod;o.sp.scale.set(z,z,1);
    o.sp.position.y=o.h+3+z*.7+(reduceMotion?0:Math.sin(t*1.6+o.grp.position.x)*.25);
    o.sp.visible=!o.dim&&(o.parent||showSmall||S.sel===o.grp.userData.id);
  }
  updateLabel();updateDistrictLabels();
  gx.renderer.render(gx.scene,gx.camera);
}

/* ---------- hodisalar ---------- */
function bind(){
  for(const b of document.querySelectorAll('[data-ic]'))b.prepend(DV.icon(b.dataset.ic));
  $('#search').addEventListener('input',e=>{S.query=e.target.value;renderSearch()});
  $('#search').addEventListener('keydown',e=>{if(e.key==='Escape'){S.query='';e.target.value='';renderSearch();e.target.blur()}});
  $('#month').addEventListener('change',e=>{S.month=e.target.value;load().then(()=>loadTrend())});
  $('#refresh').addEventListener('click',()=>{load().then(()=>{loadFeed();loadTrend()})});
  $('#bRes').addEventListener('click',()=>{tourStop();reset()});
  $('#bRot').addEventListener('click',e=>{tourStop();view.auto=!view.auto;view.goal=null;e.currentTarget.setAttribute('aria-pressed',String(view.auto))});
  $('#bTour').addEventListener('click',()=>{S.tour?tourStop():tourStart()});
  $('#bFull').addEventListener('click',toggleFullscreen);
  if(!document.documentElement.requestFullscreen)$('#bFull').hidden=true;
  document.addEventListener('fullscreenchange',()=>{$('#bFull').setAttribute('aria-pressed',String(Boolean(document.fullscreenElement)));setTimeout(()=>{refreshHome();applyViewOffset()},80)});
  $('#bPan').addEventListener('click',openSheet);
  $('#bClose').addEventListener('click',closeSheet);
  document.addEventListener('click',e=>{
    if(!e.target.closest('#searchRes,#search')){const box=$('#searchRes');if(!box.hidden){S.query='';$('#search').value='';renderSearch()}}
  });
  // panel yoki ro'yxatdan har qanday tanlash qidiruvni yopadi va avto-ko'rikni to'xtatadi
  document.addEventListener('pointerdown',e=>{if(S.tour&&!e.target.closest('#bTour'))tourStop()},true);
  if(window.ResizeObserver){
    const ro=new ResizeObserver(()=>{FR=null;if(hasGL())applyViewOffset()});
    for(const s of ['#band','#foot','#L','#R','#sheet']){const e=$(s);if(e)ro.observe(e)}
  }
  addEventListener('resize',()=>{
    FR=null;
    if(!hasGL())return;
    gx.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));gx.renderer.setSize(innerWidth,innerHeight);
    refreshHome();applyViewOffset();
  });
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible'||!S.model)return;if(Date.now()-(S.updatedAt?.getTime()||0)>REFRESH_MS){load({silent:true});loadOna()}loadTrend()});
  setInterval(()=>{if(document.visibilityState==='visible'&&S.model){load({silent:true});loadOna()}},REFRESH_MS);
  setInterval(()=>{if(document.visibilityState==='visible'&&S.model)loadFeed()},FEED_MS);
}

/* ---------- boshlash ---------- */
async function boot(){
  if(!C||!Array.isArray(GEO)||!DV){fatal('Dashboard kutubxonalari yuklanmadi');return}
  document.body.dataset.tab='L';
  if(S.kiosk)document.body.classList.add('kiosk');
  V=DV.create({
    els:{band:$('#band'),crumbs:$('#crumbs'),L:$('#L'),R:$('#R'),chips:$('#chips'),legend:$('#legend'),tip:$('#tip'),searchRes:$('#searchRes')},
    TY,geoName,iconURL,
    on:{
      district:ds=>{tourStop();selectDistrict(ds.key,true)},
      inst:ds=>{S.query='';$('#search').value='';renderSearch();tourStop();selectInst(ds.id,true)},
      up:()=>{tourStop();goUp()},
      home:()=>{tourStop();reset()},
      cls:ds=>toggleFocus('cls',ds.v),
      alert:ds=>toggleFocus('alert',ds.v),
      clear:()=>{S.cls=null;S.alert=null;renderAll()},
      type:ds=>{if(S.off.has(ds.v))S.off.delete(ds.v);else S.off.add(ds.v);renderAll()}
    }
  });
  DV_tip=V.tip;
  V.renderLegend();
  try{
    const ses=await api('/api/session');
    if(!ses.authenticated){goLogin();return}
    if(ses.user?.mustChangePassword){location.href='/parol.html';return}
    if(!ALLOWED.has(ses.user?.role)){fatal('Bu sahifa faqat rahbariyat uchun.');return}
    S.session=ses.user;
  }catch(e){fatal(e.message==='LOGIN'?'Avval tizimga kiring':failMsg(e));return}
  const ml=monthList(12);S.month=ml[0].v;
  $('#month').replaceChildren(...ml.map(m=>{const o=document.createElement('option');o.value=m.v;o.textContent=m.t;return o}));
  $('#month').value=S.month;
  bind();
  try{
    initScene();initControls();
    refreshHome();applyViewOffset();
    Object.assign(view,HOME,{r:Math.min(RMAX,HOME.r*(reduceMotion?1:1.5)),pol:reduceMotion?HOME.pol:1.2});flyTo({...HOME});
    frame();
  }catch(e){
    for(const k of Object.keys(gx))delete gx[k];
    const n=document.createElement('p');n.className='glnote note warn';n.textContent='Brauzeringiz WebGL’ni qo‘llab-quvvatlamaydi yoki u o‘chirilgan: 3D xarita ko‘rsatilmaydi, ko‘rsatkichlar ishlaydi.';
    $('#crumbs').after(n);
  }
  await load();
  loadFeed();loadOna();loadTrend();
  if(S.kiosk)setTimeout(()=>{if(!S.sel&&!S.district)tourStart()},15000);
}
boot();
})();
