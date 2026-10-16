const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../private/rahbariyat/assets/map3d-core.js');

const institutions=[
  {id:'1',name:'Olot TTB',district:'Olot tumani',type:'TTB',parent_id:null},
  {id:'2',name:'Olot DPM',district:'Olot tumani',type:'DPM',parent_id:'1'},
  {id:'3',name:'Olot 1-OP',district:'Olot tumani',type:'OP',parent_id:'1'},
  {id:'4',name:'Olot 1-OShP',district:'Olot tumani',type:'OShP',parent_id:'1'},
  {id:'5',name:'Jondor TTB',district:'Jondor tumani',type:'TTB',parent_id:null},
  {id:'6',name:'Jondor 1-OP',district:'Jondor tumani',type:'OP',parent_id:'5'},
  {id:'7',name:'Buxoro shahar SHTB',district:'Buxoro shahar',type:'SHTB',parent_id:null},
  {id:'8',name:'Noma’lum OP',district:'Atlantis',type:'OP',parent_id:null}
];
const scores={1:90,2:70,3:50,4:null,5:85,6:64.9,7:80,8:60};
const kpi={weights:{ijro:10.3,birlamchi:29.4,statsionar:23.5,raqam:13.3,moliya:23.5},rows:institutions.map(i=>({
  id:i.id,name:i.name,district:i.district,type:i.type,score:scores[i.id],evaluations:scores[i.id]===null?0:3,
  parts:i.id==='1'?{ijro:9,birlamchi:25,statsionar:null,raqam:12,moliya:20}:null
}))};
const qr={rows:[
  {name:'Olot 1-OP',district:'Olot tumani',count:10,average:4,complaints:2},
  {name:'Jondor 1-OP',district:'Jondor tumani',count:30,average:3,complaints:0},
  {name:'Olot TTB',district:'Olot tumani',count:0,average:null,complaints:0}
]};
const appeals={rows:[
  {institution_id:'3',total:10,resolved:4,in_progress:3,overdue48:2},
  {institution_id:'6',total:5,resolved:5,in_progress:0,overdue48:0}
]};
const reportRows=[
  ...['umumiy','kadrlar','it-infratuzilma'].map(section=>({institution_id:'1',section,status:'submitted',payload:{metric:'12 ta',note:'ok'},submitted_at:'2026-10-02T05:00:00Z'})),
  {institution_id:'3',section:'umumiy',status:'draft',payload:{metric:'x'.repeat(500),note:'n'.repeat(900)}},
  {institution_id:'3',section:'umumiy',status:'submitted',payload:{metric:'duplicate'}}
];
const GEO_KEYS=['Olot','Jondor','Buxoro shahri',"G'ijduvon"];
const model=()=>C.buildModel({institutions,kpi,qr,appeals,reports:reportRows});

test('reports are attached only when the reports source is loaded; sections and duplicates are handled',()=>{
  const bare=C.buildModel({institutions,kpi});
  assert.ok(bare.items.every(i=>i.reports===null));
  const empty=C.buildModel({institutions,kpi,reports:[]});
  assert.ok(empty.items.every(i=>i.reports&&i.reports.submitted===0&&i.reports.complete===false));
  const m=model();
  const one=m.items.find(i=>i.id==='1'),three=m.items.find(i=>i.id==='3');
  assert.equal(one.reports.submitted,3);assert.equal(one.reports.complete,true);
  assert.equal(three.reports.draft,1);assert.equal(three.reports.submitted,0);
  assert.equal(three.reports.sections.umumiy.status,'draft','first row wins; duplicate (institution,section) is ignored');
  assert.equal(three.reports.sections.umumiy.metric.length,200);
  assert.equal(three.reports.sections.umumiy.note.length,400);
  assert.equal(C.buildModel({institutions,kpi,reports:{ok:true,rows:reportRows}}).items[0].reports.complete,true);
});

test('distribution, type statistics and totals add up',()=>{
  const {items}=model();
  assert.deepEqual(C.distribution(items),{good:3,warn:1,bad:3,none:1,total:8,evaluated:7});
  const types=C.typeStats(items);
  assert.deepEqual(types.map(t=>[t.type,t.count]),[['SHTB',1],['TTB',2],['DPM',1],['OP',3],['OShP',1]]);
  assert.equal(types.find(t=>t.type==='TTB').avg,87.5);
  const q=C.qrTotals(items);
  assert.equal(q.count,40);assert.equal(q.complaints,2);assert.equal(q.avg,3.25,'weighted by number of ratings');assert.equal(q.linked,3);
  assert.equal(C.qrTotals([]).avg,null);
  const a=C.appealsTotals(items);
  assert.deepEqual([a.total,a.resolved,a.inProgress,a.fresh,a.overdue,a.resolvedPct],[15,9,3,3,2,60]);
  assert.equal(C.appealsTotals([]).resolvedPct,null);
  const r=C.reportTotals(items);
  assert.deepEqual([r.known,r.complete,r.partial,r.none],[8,1,1,6]);
  assert.equal(C.reportTotals(C.buildModel({institutions,kpi}).items).known,0,'unknown, not zero');
});

test('district ranking sorts by average KPI, gives ties the same place and skips empty districts',()=>{
  const rows=C.rankDistricts(model().items,GEO_KEYS);
  assert.deepEqual(rows.map(r=>r.key),['Buxoro shahri','Jondor','Olot']);
  assert.deepEqual(rows.map(r=>r.rank),[1,2,3]);
  assert.equal(rows[2].avg,70);assert.equal(rows[2].cls,'warn');
  assert.equal(rows[2].overdue,2);assert.equal(rows[2].complaints,2);
  const tie=C.rankDistricts([
    {id:'a',key:'Olot',score:80,cls:'good'},{id:'b',key:'Jondor',score:80.04,cls:'good'},{id:'c',key:'Buxoro shahri',score:70,cls:'warn'},{id:'d',key:"G'ijduvon",score:null,cls:'none'}
  ],GEO_KEYS);
  assert.deepEqual(tie.map(r=>r.rank),[1,1,3,null],'80.0 and 80.04 are equal at one decimal; no score → no rank');
});

test('top/bottom lists never overlap and need evaluated institutions',()=>{
  const {items}=model();
  const tb=C.topBottom(items,5);
  assert.equal(tb.evaluated,7);
  assert.equal(tb.top.length,3);assert.equal(tb.bottom.length,3);
  assert.deepEqual(tb.top.map(i=>i.id),['1','5','7']);
  assert.deepEqual(tb.bottom.map(i=>i.id),['3','8','6']);
  const ids=new Set([...tb.top,...tb.bottom].map(i=>i.id));assert.equal(ids.size,6);
  assert.deepEqual(C.topBottom(items.filter(i=>i.id==='1'),5),{bottom:[],top:[],evaluated:1});
});

test('institution ranks, comparison and KPI parts',()=>{
  const m=model();
  const it=m.items.find(i=>i.id==='6');
  const r=C.ranks(m.items,it);
  assert.deepEqual(r.province,{pos:5,of:7});
  assert.deepEqual(r.district,{pos:2,of:2});
  assert.deepEqual(r.type,{pos:1,of:3});
  assert.equal(C.ranks(m.items,m.items.find(i=>i.id==='4')).province,null,'unevaluated institutions have no rank');
  assert.equal(C.ranks(m.items,null),null);
  const cmp=Object.fromEntries(C.compare(m.items,it).map(x=>[x.id,x.value]));
  assert.equal(cmp.self,64.9);assert.equal(cmp.district,74.95);assert.equal(cmp.province,C.avg(m.items));
  const parts=C.partsView(m.items.find(i=>i.id==='1'),m.weights);
  assert.deepEqual(parts.map(p=>p.key),['ijro','birlamchi','statsionar','raqam','moliya']);
  const birl=parts.find(p=>p.key==='birlamchi');
  assert.equal(birl.earned,25);assert.equal(birl.weight,29.4);assert.equal(birl.pct,85);assert.equal(birl.cls,'good');
  assert.equal(parts.find(p=>p.key==='statsionar').na,true,'excluded commission is N/A, not zero');
  assert.ok(C.partsView(m.items.find(i=>i.id==='2'),null).every(p=>p.na&&p.weight>0),'no KPI details → N/A with default weights');
});

test('alerts: severity order, counts, drill-down and the drop rule',()=>{
  const m=model();
  const prev=new Map([['1',95],['5',100],['3',49]]); // id5: 100→85 (−15) qaytadi, id1: −5 qaytmaydi, id3: oshgan
  const list=C.alertList(m.items,{prev});
  assert.deepEqual(list.map(a=>a.id),['bad','overdue','drop','complaints','noreport','none','nodistrict']);
  const by=Object.fromEntries(list.map(a=>[a.id,a]));
  assert.equal(by.bad.count,3);assert.equal(by.overdue.count,1);assert.equal(by.overdue.sum,2);
  assert.equal(by.drop.count,1);assert.equal(by.complaints.sum,2);
  assert.equal(by.noreport.count,6);assert.equal(by.nodistrict.count,1);
  assert.deepEqual(C.matchAlert(m.items,'drop',{prev}).map(i=>i.id),['5']);
  assert.deepEqual(C.matchAlert(m.items,'bad',{prev}).map(i=>i.id),['3','8','6'],'worst first');
  assert.deepEqual(C.matchAlert(m.items,'overdue',{prev}).map(i=>i.id),['3']);
  assert.deepEqual(C.matchAlert(m.items,'nope',{prev}),[]);
  assert.ok(!C.alertList(m.items,{prev:null}).some(a=>a.id==='drop'),'no previous month → no drop alert');
  assert.ok(!C.alertList(C.buildModel({institutions,kpi}).items,{}).some(a=>a.id==='noreport'),'unknown reports are not "missing"');
  assert.equal(C.DROP_POINTS,10);
});

test('month series and delta are scoped and honest about gaps',()=>{
  const m=model();
  const prev=C.buildModel({institutions,kpi:{rows:kpi.rows.map(r=>({...r,score:r.score===null?null:r.score-2}))}});
  const hist=[{month:'2026-08',items:null},{month:'2026-09',items:prev.items},{month:'2026-10',items:m.items}];
  const prov=C.monthSeries(hist,{});
  assert.deepEqual(prov.map(p=>p.value),[null,C.roundTo(C.avg(prev.items),1),C.roundTo(C.avg(m.items),1)]);
  assert.deepEqual(C.lastDelta(prov),{delta:2,from:'2026-09',to:'2026-10'});
  const dist=C.monthSeries(hist,{district:'Olot'});
  assert.equal(dist[2].value,70);assert.equal(dist[2].count,3);
  const one=C.monthSeries(hist,{inst:'1'});
  assert.deepEqual(one.map(p=>p.value),[null,88,90]);
  assert.equal(C.lastDelta(C.monthSeries(hist.slice(0,2),{})),null,'previous month missing → no delta');
  assert.equal(C.lastDelta([{month:'a',value:1}]),null);
});

test('dayKey uses the Tashkent calendar (UTC+5)',()=>{
  assert.equal(C.dayKey('2026-10-15T19:30:00Z'),'2026-10-16');
  assert.equal(C.dayKey('2026-10-15T18:59:59Z'),'2026-10-15');
  assert.equal(C.dayKey(new Date('2026-01-01T00:00:00Z')),'2026-01-01');
  assert.equal(C.dayKey('not a date'),null);
});

test('daily feed: today, scope filter, and partial/unknown days when the API cap is reached',()=>{
  const now=Date.parse('2026-10-16T10:00:00Z');
  const qrRows=[
    {institution_id:'3',rating:5,created_at:'2026-10-15T20:30:00Z'}, // Toshkentda 16-oktabr 01:30
    {institution_id:'3',rating:3,created_at:'2026-10-16T05:00:00Z'},
    {institution_id:'6',rating:4,created_at:'2026-10-14T05:00:00Z'},
    {institution_id:'6',rating:1,created_at:'2026-10-01T05:00:00Z'}
  ];
  const apRows=[
    {institution_id:'3',status:'resolved',created_at:'2026-10-15T05:00:00Z',resolved_at:'2026-10-16T06:00:00Z'},
    {institution_id:'3',status:'new',created_at:'2026-10-16T07:00:00Z',resolved_at:null},
    {institution_id:'6',status:'new',created_at:'2026-10-16T08:00:00Z',resolved_at:null}
  ];
  const f=C.dailyFeed({qr:qrRows,appeals:apRows},{now});
  assert.equal(f.today,'2026-10-16');assert.equal(f.days.length,14);
  assert.equal(f.days[13].day,'2026-10-16');assert.equal(f.days[0].day,'2026-10-03');
  assert.deepEqual([f.todayQr.count,f.todayQr.avg],[2,4]);
  assert.equal(f.todayCreated.count,2);assert.equal(f.todayResolved.count,1);
  assert.equal(f.qrCapped,false);assert.equal(f.appealsCapped,false);
  assert.equal(f.days.find(d=>d.day==='2026-10-14').qr.count,1);
  const scoped=C.dailyFeed({qr:qrRows,appeals:apRows},{now,ids:new Set(['6'])});
  assert.equal(scoped.todayQr.count,0);assert.equal(scoped.todayCreated.count,1);
  // limit to'lgan: eng eski kun — to'liq emas, undan oldingilari — noma'lum
  const many=[];
  for(let i=0;i<200;i++)many.push({institution_id:'3',rating:5,created_at:new Date(now-(i%3)*86400e3-i*1000).toISOString()});
  const capped=C.dailyFeed({qr:many},{now});
  assert.equal(capped.qrCapped,true);
  const known=capped.days.filter(d=>d.qr);
  assert.equal(known.length,3);
  assert.equal(known[0].qr.partial,true);assert.equal(known[2].qr.partial,false);
  assert.equal(capped.days[0].qr,null,'days before the oldest row are unknown, not zero');
  assert.equal(capped.todayCreated,null,'appeals feed missing → null');
  const apMany=[];
  for(let i=0;i<300;i++)apMany.push({institution_id:'3',status:'new',created_at:new Date(now-(i%2)*86400e3-i*1000).toISOString(),resolved_at:null});
  const cappedA=C.dailyFeed({appeals:apMany},{now});
  assert.equal(cappedA.appealsCapped,true);
  assert.ok(cappedA.days.filter(d=>d.resolved).length>0&&cappedA.days.filter(d=>d.resolved).every(d=>d.resolved.partial),'resolved is only a lower bound on every known day once the feed is capped');
  assert.ok(cappedA.days.filter(d=>d.created).some(d=>!d.created.partial),'created stays exact on days after the oldest');
  assert.equal(f.todayResolved.partial,false,'uncapped feed → exact');
  assert.equal(C.dailyFeed({},{now}).todayQr,null);
});

test('Ona-bola view appears only when the stats source is connected and matches districts by name',()=>{
  assert.equal(C.onaView(null),null);
  assert.equal(C.onaView({statsConnected:false,stats:null}),null);
  const ona={statsConnected:true,stats:{cards:{registered:100,active:20,births:50},districts:[{name:'Olot tumani',registered:10,active:2,births:5},{name:'Buxoro shahri',registered:30,active:4,births:9},{name:'???',registered:1}]}};
  const v=C.onaView(ona);
  assert.equal(v.cards.registered,100);assert.equal(v.row,null);
  assert.equal(v.rows.find(r=>r.name==='Olot tumani').key,'Olot');
  assert.equal(v.rows.find(r=>r.name==='Buxoro shahri').key,'Buxoro shahri');
  assert.equal(v.rows.find(r=>r.name==='???').key,null);
  assert.equal(C.onaView(ona,'Olot').row.registered,10);
  assert.equal(C.onaView(ona,'Jondor').row,null);
});

test('dashboard() builds province, district and institution contexts from the same model',()=>{
  const m=model();
  const prev=C.buildModel({institutions,kpi:{rows:kpi.rows.map(r=>({...r,score:r.score===null?null:r.score-2}))}});
  const history=[{month:'2026-09',items:prev.items},{month:'2026-10',items:m.items}];
  const now=Date.parse('2026-10-16T10:00:00Z');
  const feed={qr:[{institution_id:'3',rating:5,created_at:'2026-10-16T05:00:00Z'}],appeals:[]};
  const ona={statsConnected:true,stats:{cards:{registered:1},districts:[{name:'Olot tumani',registered:7}]}};
  const status={kpi:{ok:true},qr:{ok:true},appeals:{ok:false,error:'SOURCE_UNAVAILABLE'},reports:{ok:true}};
  const base={geoKeys:GEO_KEYS,history,ona,feed,now,status};

  const p=C.dashboard(m,base);
  assert.equal(p.level,'province');assert.equal(p.count,8);assert.equal(p.items.length,8);assert.equal(p.district,null);
  assert.equal(p.districts.length,3);assert.ok(p.lists.top.length>0);
  assert.equal(p.kpi.delta.delta,2);assert.equal(p.kpi.cls,C.scoreClass(p.kpi.avg));
  assert.equal(p.feed.todayQr.count,1);
  assert.equal(p.ona.row,null);assert.equal(p.detail,null);
  assert.deepEqual(p.sources.map(s=>[s.id,s.ok]),[['kpi',true],['qr',true],['appeals',false],['reports',true]]);
  assert.equal(p.prevMonth,'2026-09');

  const d=C.dashboard(m,{...base,district:'Olot'});
  assert.equal(d.level,'district');assert.equal(d.count,4);assert.equal(d.district,'Olot');assert.deepEqual(d.items.map(i=>i.id),['1','2','3','4']);
  assert.equal(d.districts,null);assert.equal(d.kpi.avg,70);
  assert.equal(d.ona.row.registered,7);
  assert.equal(d.feed.todayQr.count,1,'scoped feed keeps Olot institutions');
  assert.deepEqual(d.alerts.map(a=>a.id).filter(id=>id==='nodistrict'),[]);

  const i=C.dashboard(m,{...base,district:'Olot',inst:'1'});
  assert.equal(i.level,'inst');assert.equal(i.count,1);assert.equal(i.item.id,'1');assert.equal(i.district,'Olot');
  assert.equal(i.lists,null);assert.equal(i.kpi.avg,90);
  assert.equal(i.detail.children.length,3);assert.equal(i.detail.parent,null);
  assert.deepEqual(i.detail.reports.sections.map(s=>s.status),['submitted','submitted','submitted']);
  assert.equal(i.detail.reports.complete,true);
  const leaf=C.dashboard(m,{...base,inst:'3'});
  assert.equal(leaf.detail.parent.id,'1');assert.equal(leaf.district,'Olot','district follows the institution');
  assert.deepEqual(leaf.detail.reports.sections.map(s=>s.status),['draft','missing','missing']);
  assert.equal(leaf.feed.todayQr.count,1);

  assert.equal(C.dashboard(m,{...base,inst:'zzz'}).level,'province','unknown institution falls back to the province');
  const empty=C.dashboard({items:[]},{geoKeys:GEO_KEYS});
  assert.equal(empty.count,0);assert.equal(empty.kpi.avg,null);assert.equal(empty.districts.length,0);assert.equal(empty.feed,null);
});
