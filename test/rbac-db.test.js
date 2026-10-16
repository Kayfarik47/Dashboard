const test=require('node:test');
const assert=require('node:assert/strict');
const {ensureRbacSchema,ensureBootstrapAdmin}=require('../rbac-db');

function fakePool(handler){
 const calls=[];
 return {calls,query:async(sql,params=[])=>{calls.push({sql:String(sql),params});return handler?handler(String(sql),params,calls):{rows:[],rowCount:0}}};
}

test('ensureRbacSchema creates parent link, users and reports idempotently',async()=>{
 const pool=fakePool();
 await ensureRbacSchema(pool);
 const sql=pool.calls.map(c=>c.sql).join('\n');
 assert.match(sql,/alter table institutions add column if not exists parent_id text/i);
 assert.match(sql,/create table if not exists app_users/i);
 assert.match(sql,/create table if not exists institution_reports/i);
 assert.match(sql,/unique\s*\(institution_id,period,section\)/i);
 assert.match(sql,/check\s*\(role in \('admin','leadership','ttb','shtb','institution','op','oshp'\)\)/i);
});

test('bootstrap admin does nothing when credentials missing',async()=>{
 const pool=fakePool();
 await ensureBootstrapAdmin(pool,{username:'admin',password:''});
 assert.equal(pool.calls.length,0);
});

test('bootstrap admin inserts normalized admin only when absent',async()=>{
 let selectCount=0;
 const pool=fakePool((sql)=>{
   if(/select id from app_users/i.test(sql)){selectCount++;return {rows:[],rowCount:0}}
   return {rows:[],rowCount:1};
 });
 await ensureBootstrapAdmin(pool,{username:'  ADMIN  ',password:'secret123'});
 assert.equal(selectCount,1);
 const insert=pool.calls.find(c=>/insert into app_users/i.test(c.sql));
 assert.ok(insert);
 assert.equal(insert.params[0],'admin');
 assert.equal(insert.params[2],'admin');
 assert.match(insert.params[3],/^scrypt\$/);
});

test('bootstrap admin does not overwrite existing user',async()=>{
 const pool=fakePool((sql)=>/select id from app_users/i.test(sql)?{rows:[{id:1}],rowCount:1}:{rows:[],rowCount:1});
 await ensureBootstrapAdmin(pool,{username:'admin',password:'secret123'});
 assert.equal(pool.calls.some(c=>/insert into app_users/i.test(c.sql)),false);
});
