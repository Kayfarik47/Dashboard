const test=require('node:test');
const assert=require('node:assert/strict');
const {assertAdmin,validateNewUser,validateInstitutionInput,validateParentAssignment,createAdminService}=require('../admin-rbac');

function fakePool(handler){const calls=[];return {calls,query:async(sql,params=[])=>{calls.push({sql:String(sql),params});return handler?handler(String(sql),params,calls):{rows:[],rowCount:0}}}}

test('non-admin is forbidden',()=>{
 assert.throws(()=>assertAdmin({role:'leadership'}),e=>e.status===403);
 assert.doesNotThrow(()=>assertAdmin({role:'admin'}));
});

test('new user validation rejects invalid role and normalizes username',()=>{
 assert.throws(()=>validateNewUser({username:'userx',role:'doctor',password:'12345678'}),/role/i);
 const v=validateNewUser({username:'  OP15 ',displayName:'Operator',role:'op',password:'12345678',institutionId:'op-15'});
 assert.equal(v.username,'op15');
 assert.equal(v.role,'op');
});

test('duplicate username is rejected before insert',async()=>{
 const pool=fakePool(sql=>/select id from app_users where username/i.test(sql)?{rows:[{id:4}],rowCount:1}:{rows:[],rowCount:0});
 const service=createAdminService({pool,audit:async()=>{}});
 await assert.rejects(()=>service.createUser({actor:{role:'admin',username:'admin'},input:{username:'op15',role:'op',password:'12345678',institutionId:'op-15'}}),e=>e.status===409);
 assert.equal(pool.calls.some(c=>/insert into app_users/i.test(c.sql)),false);
});

test('block and unblock update user status',async()=>{
 const pool=fakePool(sql=>/returning id/i.test(sql)?{rows:[{id:7}],rowCount:1}:{rows:[],rowCount:1});
 const service=createAdminService({pool,audit:async()=>{}});
 await service.blockUser({actor:{role:'admin',username:'admin'},id:7});
 await service.unblockUser({actor:{role:'admin',username:'admin'},id:7});
 assert.ok(pool.calls.some(c=>/blocked_at=now\(\)/i.test(c.sql)));
 assert.ok(pool.calls.some(c=>/blocked_at=null/i.test(c.sql)));
});

test('password reset stores a new hash and returns only supplied temporary password',async()=>{
 const pool=fakePool(sql=>/returning id/i.test(sql)?{rows:[{id:7}],rowCount:1}:{rows:[],rowCount:1});
 const service=createAdminService({pool,audit:async()=>{}});
 const out=await service.resetPassword({actor:{role:'admin',username:'admin'},id:7,newPassword:'TempPass123!'});
 assert.deepEqual(out,{ok:true,temporaryPassword:'TempPass123!'});
 const q=pool.calls.find(c=>/password_hash=\$1/i.test(c.sql));
 assert.match(q.params[0],/^scrypt\$/);
 assert.equal(q.params[0].includes('TempPass123!'),false);
});

test('soft delete protects current admin from deleting self',async()=>{
 const pool=fakePool();
 const service=createAdminService({pool,audit:async()=>{}});
 await assert.rejects(()=>service.deleteUser({actor:{id:5,role:'admin',username:'admin'},id:5}),e=>e.status===400);
 assert.equal(pool.calls.length,0);
});

test('parent assignment rejects self and descendant cycle',()=>{
 const rows=[{id:'a',parent_id:null},{id:'b',parent_id:'a'},{id:'c',parent_id:'b'}];
 assert.throws(()=>validateParentAssignment(rows,'a','a'),/cycle/i);
 assert.throws(()=>validateParentAssignment(rows,'a','c'),/cycle/i);
 assert.doesNotThrow(()=>validateParentAssignment(rows,'c','a'));
});

test('institution input supports OP and OShP and requires basic registry fields',()=>{
 const op=validateInstitutionInput({name:'15-OP',district:'Jondor',type:'OP',parentId:'ttb-j'});
 assert.deepEqual(op,{name:'15-OP',district:'Jondor',type:'OP',parentId:'ttb-j'});
 const oshp=validateInstitutionInput({name:'1-OShP',district:'Jondor',type:'OShP'});
 assert.equal(oshp.type,'OShP');
 assert.throws(()=>validateInstitutionInput({name:'',district:'Jondor',type:'OP'}),/name/i);
});

test('parent assignment accepts only TTB or SHTB as a direct parent when types are known',()=>{
 const rows=[
  {id:'ttb-j',parent_id:null,type:'TTB'},
  {id:'dpm-j',parent_id:null,type:'DPM'},
  {id:'op-15',parent_id:null,type:'OP'}
 ];
 assert.doesNotThrow(()=>validateParentAssignment(rows,'op-15','ttb-j'));
 assert.throws(()=>validateParentAssignment(rows,'op-15','dpm-j'),/TTB|SHTB/i);
});

test('admin can create a manual institution with a generated local id',async()=>{
 const pool=fakePool((sql,params)=>{
  if(/select id from institutions where lower\(name\)/i.test(sql))return {rows:[],rowCount:0};
  if(/select id,parent_id,type from institutions where active/i.test(sql))return {rows:[{id:'ttb-j',parent_id:null,type:'TTB'}],rowCount:1};
  if(/insert into institutions/i.test(sql))return {rows:[{id:params[0],name:params[1],district:params[2],type:params[3],parent_id:params[4],active:true,qr_enabled:true,source:'manual'}],rowCount:1};
  return {rows:[],rowCount:0};
 });
 const service=createAdminService({pool,audit:async()=>{}});
 const out=await service.createInstitution({actor:{role:'admin',username:'admin'},input:{name:'15-OP',district:'Jondor',type:'OP',parentId:'ttb-j'}});
 assert.match(out.id,/^local-[0-9a-f-]{36}$/i);
 assert.equal(out.source,'manual');
 assert.equal(out.parent_id,'ttb-j');
});

test('institution cannot be deactivated while an active user is attached',async()=>{
 const pool=fakePool(sql=>{
  if(/count\(\*\)::int n from app_users/i.test(sql))return {rows:[{n:1}],rowCount:1};
  return {rows:[],rowCount:0};
 });
 const service=createAdminService({pool,audit:async()=>{}});
 await assert.rejects(()=>service.deleteInstitution({actor:{role:'admin',username:'admin'},id:'op-15'}),e=>e.status===409);
 assert.equal(pool.calls.some(c=>/update institutions set active=false/i.test(c.sql)),false);
});
