const test=require('node:test'),assert=require('node:assert/strict');
const {validMonth,normalizeKpi,normalizeQr,seal,unseal}=require('../live-core');
const schema=require('../kpi-schema.json');
test('KPI maximum, N/A and unevaluated denominator',()=>{
 const institutions=[{id:'a',name:'A'},{id:'b',name:'B'}];
 const evaluations=schema.criteria.map(c=>({institutionId:'a',criterionId:c.id,roundDay:10,score:2}));
 const result=normalizeKpi({institutions,evaluations,exclusions:[{institutionId:'a',commission:'statsionar'}]});
 assert.equal(result.rows[0].score,100);assert.equal(result.rows[0].parts.statsionar,null);assert.equal(result.rows[1].score,null);
 assert.throws(()=>normalizeKpi({institutions,evaluations:[{criterionId:'unknown'}]}),/KPI_SCHEMA_CHANGED/);
});
test('QR month boundaries, weighted rating and no feedback distinguish zero from unknown',()=>{
 const rows=normalizeQr([{id:'a',name:'A',active:1}], [{institution_id:'a',day:'2026-10-01',rating:5,is_complaint:0},{institution_id:'a',day:'2026-10-31',rating:1,is_complaint:1},{institution_id:'a',day:'2026-09-30',rating:2,is_complaint:1}],'2026-10');
 assert.equal(rows[0].count,2);assert.equal(rows[0].average,3);assert.equal(rows[0].complaints,1);
 assert.equal(normalizeQr([{id:'a'}],[],'2026-10')[0].average,null);
});
test('upstream session encrypted and tamper-proof',()=>{const v=seal({cookie:'secret-cookie'},'key');assert(!v.includes('secret-cookie'));assert.deepEqual(unseal(v,'key'),{cookie:'secret-cookie'});assert.equal(unseal(v,'other-key'),null)});
test('month validation rejects invalid month or SQL strings',()=>{assert(validMonth('2026-10'));assert(!validMonth('2026-13'));assert(!validMonth("2026-10'"))});
