const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const C=require('../private/rahbariyat/assets/map3d-core.js');

const ctx={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','private','rahbariyat','assets','geo3d.js'),'utf8'),ctx);
const GEO=ctx.window.BUXORO_GEO3D;

test('geometry covers all 13 viloyat polygons with valid rings',()=>{
  assert.equal(GEO.length,13);
  for(const g of GEO){
    assert.ok(g.key&&g.name&&Array.isArray(g.c)&&g.c.length===2,g.key);
    for(const r of g.r){assert.ok(r.length%2===0);assert.ok(r.every(Number.isFinite),g.key)}
  }
});

test('districtKey maps registry spellings to polygon keys',()=>{
  const k=C.districtKey;
  assert.equal(k('Olot tumani','Olot TTB'),'Olot');
  assert.equal(k("G'ijduvon tumani",'x'),"G'ijduvon");
  assert.equal(k("Qorako‘l tumani",'x'),"Qorako'l");
  assert.equal(k('Kogon shahar','Kogon shahar 2-OP'),'Kogon shahri');
  assert.equal(k('Kogon tumani','Kogon tuman OP'),'Kogon tumani');
  assert.equal(k('Buxoro','Buxoro shahar 3-OP'),'Buxoro shahri');
  assert.equal(k('Buxoro tumani','Buxoro tuman OP'),'Buxoro tumani');
  assert.equal(k('Noma’lum hudud','x'),null);
  assert.equal(k('','x'),null);
});

test('typeKey recognises institution kinds',()=>{
  assert.equal(C.typeKey('SHTB','x'),'SHTB');
  assert.equal(C.typeKey('','Olot TTB'),'TTB');
  assert.equal(C.typeKey('Oilaviy poliklinika','x'),'OP');
  assert.equal(C.typeKey('OShP','x'),'OShP');
  assert.equal(C.typeKey('','Buxoro DPM'),'DPM');
  assert.equal(C.typeKey('','Noma’lum'),'X');
});

test('scoreClass follows the dashboard thresholds',()=>{
  assert.equal(C.scoreClass(null),'none');
  assert.equal(C.scoreClass(undefined),'none');
  assert.equal(C.scoreClass(64.9),'bad');
  assert.equal(C.scoreClass(65),'warn');
  assert.equal(C.scoreClass(79.9),'warn');
  assert.equal(C.scoreClass(80),'good');
  assert.equal(C.scoreClass(0),'bad');
});

test('buildModel joins registry, KPI, QR and appeals; tolerates missing sources',()=>{
  const institutions=[{id:'1',name:'Olot TTB',district:'Olot tumani',type:'TTB',parent_id:null},{id:'2',name:'Olot 1-OP',district:'Olot tumani',type:'OP',parent_id:'1'}];
  const kpi={rows:[{id:'1',name:'Olot TTB',district:'Olot tumani',score:82.5,parts:{ijro:9},evaluations:3},{id:'2',name:'Olot 1-OP',district:'Olot tumani',score:60}]};
  const qr={rows:[{name:'Olot 1-OP',district:'Olot tumani',count:7,average:4.2,complaints:1}]};
  const appeals={rows:[{institution_id:'2',total:5,resolved:3}]};
  const m=C.buildModel({institutions,kpi,qr,appeals});
  assert.equal(m.items.length,2);
  assert.deepEqual(m.items.map(i=>i.cls),['good','bad']);
  assert.equal(m.items[1].parentId,'1');
  assert.equal(m.items[1].qr.count,7);
  assert.equal(m.items[1].appeals.total,5);
  const s=C.summarize(m.items);
  assert.equal(s.count,2);assert.equal(s.qr,7);assert.equal(s.appeals,5);
  assert.equal(Math.round(s.avg*100)/100,71.25);
  const bare=C.buildModel({institutions,kpi:null,qr:null,appeals:null});
  assert.ok(bare.items.every(i=>i.cls==='none'&&i.score===null));
  assert.equal(C.buildModel({}).items.length,0);
});

test('layout keeps every institution inside its own district and is deterministic',()=>{
  const keys=['Olot','Jondor','Peshku','Qorovulbozor','Romitan','Vobkent','Shofirkon',"G'ijduvon","Qorako'l",'Buxoro tumani','Buxoro shahri','Kogon shahri','Kogon tumani'];
  const items=[];let n=0;
  for(const key of keys)for(let i=0;i<22;i++)items.push({id:String(++n),name:key+i,key,type:i===0?'TTB':i%5===0?'DPM':i%3===0?'OP':'OShP'});
  const a=C.layout(items,GEO),b=C.layout(items,GEO);
  const R=C.makeRegions(GEO);
  let outside=0;
  for(const it of items){
    const p=a.pos.get(it.id);assert.ok(p,it.name);
    const q=b.pos.get(it.id);assert.deepEqual([p.x,p.y],[q.x,q.y]);
    const rk=it.key==='Kogon tumani'?'Kogon shahri':it.key;
    if(!R.ok(rk,p.x,p.y))outside++;
  }
  assert.equal(outside,0);
  assert.equal(a.unmapped.length,0);
});

test('unknown districts are reported and placed in the fallback region instead of dropped',()=>{
  const items=[{id:'a',name:'x',key:null,type:'OP'},{id:'b',name:'y',key:'Atlantis',type:'OP'}];
  const out=C.layout(items,GEO);
  assert.equal(out.unmapped.length,2);
  assert.ok(out.pos.has('a')&&out.pos.has('b'));
});
