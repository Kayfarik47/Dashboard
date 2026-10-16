const test=require('node:test');
const assert=require('node:assert/strict');
const {canWriteInstitutionReport,validateReportInput,createReportService}=require('../institution-reports');

function fakePool(handler){const calls=[];return {calls,query:async(sql,params=[])=>{calls.push({sql:String(sql),params});return handler?handler(String(sql),params,calls):{rows:[],rowCount:0}}}}

test('write policy allows OP self and admin any, rejects cross write and TTB/leadership write',()=>{
 const self=new Set(['op-15']);
 assert.equal(canWriteInstitutionReport({role:'op',institution_id:'op-15'},self,'op-15'),true);
 assert.equal(canWriteInstitutionReport({role:'op',institution_id:'op-15'},self,'op-o'),false);
 assert.equal(canWriteInstitutionReport({role:'ttb',institution_id:'ttb-j'},new Set(['ttb-j','op-15']),'op-15'),false);
 assert.equal(canWriteInstitutionReport({role:'leadership'},null,'op-15'),false);
 assert.equal(canWriteInstitutionReport({role:'admin'},null,'op-o'),true);
});

test('report input validates period section and payload size',()=>{
 assert.deepEqual(validateReportInput({period:'2026-10',section:'it',payload:{a:1}}),{period:'2026-10',section:'it',payload:{a:1}});
 assert.throws(()=>validateReportInput({period:'2026-13',section:'it',payload:{}}),/period/i);
 assert.throws(()=>validateReportInput({period:'2026-10',section:'bad section!',payload:{}}),/section/i);
 assert.throws(()=>validateReportInput({period:'2026-10',section:'it',payload:{x:'a'.repeat(270000)}}),/large/i);
});

test('TTB can read descendant reports through scoped list',async()=>{
 const pool=fakePool(()=>({rows:[{institution_id:'op-15'}],rowCount:1}));
 const service=createReportService({pool,audit:async()=>{}});
 const rows=await service.list({user:{role:'ttb'},scope:new Set(['ttb-j','op-15']),period:'2026-10'});
 assert.deepEqual(rows,[{institution_id:'op-15'}]);
 const call=pool.calls[0];
 assert.match(call.sql,/institution_id = any\(\$2/i);
 assert.deepEqual(call.params[1].sort(),['op-15','ttb-j']);
});

test('leadership province read does not add institution filter',async()=>{
 const pool=fakePool(()=>({rows:[],rowCount:0}));
 const service=createReportService({pool,audit:async()=>{}});
 await service.list({user:{role:'leadership'},scope:null,period:'2026-10'});
 assert.doesNotMatch(pool.calls[0].sql,/any\(\$2/i);
});

test('submitted OP report returns conflict while admin may overwrite',async()=>{
 const submitted={id:1,status:'submitted',institution_id:'op-15',period:'2026-10',section:'it'};
 const pool=fakePool((sql)=>{
   if(/select id,status/i.test(sql)) return {rows:[submitted],rowCount:1};
   return {rows:[{...submitted,status:'draft'}],rowCount:1};
 });
 const service=createReportService({pool,audit:async()=>{}});
 await assert.rejects(()=>service.save({user:{role:'op',institution_id:'op-15'},scope:new Set(['op-15']),institutionId:'op-15',period:'2026-10',section:'it',payload:{a:1}}),e=>e.status===409);
 const result=await service.save({user:{role:'admin'},scope:null,institutionId:'op-15',period:'2026-10',section:'it',payload:{a:2}});
 assert.equal(result.status,'draft');
});
