const crypto=require('crypto');
const schema=require('./kpi-schema.json');
function validMonth(s){return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s))}
function normalizeKpi(raw){
 if(!Array.isArray(raw?.institutions)||!Array.isArray(raw?.evaluations))throw Error('INVALID_SCHEMA');
 const known=new Set(schema.criteria.map(c=>c.id));
 if(raw.evaluations.some(e=>!known.has(e.criterionId)))throw Error('KPI_SCHEMA_CHANGED');
 const rows=raw.institutions.map(i=>{
  const ev=raw.evaluations.filter(e=>e.institutionId===i.id&&e.roundDay===10);
  const map=new Map(ev.map(e=>[e.criterionId,Number(e.score)]));
  const excluded=new Set((raw.exclusions||[]).filter(e=>e.institutionId===i.id).map(e=>e.commission));
  const parts={};let earned=0,max=0;
  for(const [key,weight] of Object.entries(schema.weights)){
   if(excluded.has(key)){parts[key]=null;continue}
   const items=schema.criteria.filter(c=>c.commission===key);
   const subtotal=items.reduce((s,c)=>s+(map.get(c.id)||0),0);
   const score=Math.max(0,Math.min(weight,Number((subtotal/(items.length*2)*weight).toFixed(1))));
   parts[key]=score;earned+=score;max+=weight;
  }
  return {id:String(i.id),name:String(i.name),district:String(i.district||''),type:String(i.type||''),parts,evaluated:ev.length>0,score:ev.length&&max?Number((earned/max*100).toFixed(1)):null};
 });
 return {rows,month:raw.selectedMonth,months:raw.months||[],weights:schema.weights,formula:'KPI tizimidagi yo‘nalish vaznlari va N/A hisoblash tartibi',schemaSource:schema.source};
}
function normalizeQr(institutions,feedback,month){
 if(!Array.isArray(institutions)||!Array.isArray(feedback))throw Error('INVALID_SCHEMA');
 const map=new Map(institutions.map(i=>[i.id,{id:i.id,name:i.name,district:i.district||'',active:Boolean(i.active),count:0,ratingSum:0,complaints:0}]));
 for(const f of feedback){if(String(f.day||'').slice(0,7)!==month)continue;let r=map.get(f.institution_id);if(!r){r={id:f.institution_id,name:'Reyestrda topilmadi',district:'',active:false,count:0,ratingSum:0,complaints:0};map.set(f.institution_id,r)}const n=Number(f.rating);if(n<1||n>5||!Number.isFinite(n))throw Error('INVALID_RATING');r.count++;r.ratingSum+=n;r.complaints+=Number(Boolean(Number(f.is_complaint)))}
 return [...map.values()].map(r=>({...r,average:r.count?Number((r.ratingSum/r.count).toFixed(2)):null}));
}
function seal(value,secret){if(!secret)throw Error('NO_SECRET');const key=crypto.createHash('sha256').update(secret).digest(),iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);const out=Buffer.concat([c.update(JSON.stringify(value)),c.final()]);return Buffer.concat([iv,c.getAuthTag(),out]).toString('base64url')}
function unseal(value,secret){try{const b=Buffer.from(value,'base64url'),d=crypto.createDecipheriv('aes-256-gcm',crypto.createHash('sha256').update(secret).digest(),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString())}catch{return null}}
module.exports={validMonth,normalizeKpi,normalizeQr,seal,unseal};
