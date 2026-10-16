const test=require('node:test');
const assert=require('node:assert/strict');
const {hashPassword}=require('../auth-core');
const {signSession}=require('../core');
const {loadActiveUser,authenticateUser,sessionUser,publicSessionUser,changeOwnPassword}=require('../rbac-auth');

function makePool(user){
  const calls=[];
  return {calls,query:async(sql,params=[])=>{
    calls.push({sql:String(sql),params});
    if(/from app_users u/i.test(sql)) return {rows:user?[{...user}]:[],rowCount:user?1:0};
    if(/update app_users/i.test(sql)) return {rows:user?[{id:user.id}]:[],rowCount:user?1:0};
    return {rows:[],rowCount:1};
  }};
}

async function activeUser(overrides={}){
  return {id:7,username:'op15',display_name:'15-OP operator',role:'op',password_hash:await hashPassword('secret'),institution_id:'op-15',active:true,blocked_at:null,deleted_at:null,must_change_password:false,last_login_at:null,institution_name:'15-OP',institution_parent_id:'ttb-j',institution_type:'OP',...overrides};
}

test('loadActiveUser returns active nonblocked nondeleted user',async()=>{
 const pool=makePool(await activeUser());
 const got=await loadActiveUser(pool,' OP15 ');
 assert.equal(got.username,'op15');
 assert.equal(pool.calls[0].params[0],'op15');
});

test('loadActiveUser rejects blocked deleted and inactive users',async()=>{
 for(const patch of [{blocked_at:new Date()},{deleted_at:new Date()},{active:false}]){
   const pool=makePool(await activeUser(patch));
   assert.equal(await loadActiveUser(pool,'op15'),null);
 }
});

test('authenticateUser accepts good password and updates last login',async()=>{
 const pool=makePool(await activeUser());
 const got=await authenticateUser(pool,'OP15','secret');
 assert.equal(got.username,'op15');
 assert.ok(pool.calls.some(c=>/last_login_at=now\(\)/i.test(c.sql)));
});

test('authenticateUser rejects wrong password and increments failed count',async()=>{
 const pool=makePool(await activeUser());
 assert.equal(await authenticateUser(pool,'op15','wrong'),null);
 assert.ok(pool.calls.some(c=>/failed_login_count=failed_login_count\+1/i.test(c.sql)));
});

test('sessionUser rejects blocked user even when cookie was issued earlier',async()=>{
 const token=signSession('op15','secret',Date.now()-1000,60000);
 const pool=makePool(await activeUser({blocked_at:new Date()}));
 assert.equal(await sessionUser(pool,token,'secret'),null);
});

test('sessionUser loads active user from a valid signed session',async()=>{
 const token=signSession('op15','secret',Date.now()-1000,60000);
 const pool=makePool(await activeUser());
 const got=await sessionUser(pool,token,'secret');
 assert.equal(got.role,'op');
});

test('public session view never exposes password hash',async()=>{
 const view=publicSessionUser(await activeUser());
 assert.equal(view.username,'op15');
 assert.equal(view.role,'op');
 assert.equal(view.institution.id,'op-15');
 assert.equal('password_hash' in view,false);
 assert.equal(view.permissions.canWriteOwn,true);
});

test('changeOwnPassword verifies current password and clears temporary-password flag',async()=>{
 const user=await activeUser({must_change_password:true});
 const pool=makePool(user);
 const out=await changeOwnPassword(pool,user,'secret','NewSecret123!');
 assert.deepEqual(out,{ok:true});
 const update=pool.calls.find(c=>/set password_hash=\$1,must_change_password=false/i.test(c.sql));
 assert.ok(update);
 assert.match(update.params[0],/^scrypt\$/);
 assert.equal(update.params[0].includes('NewSecret123!'),false);
});

test('changeOwnPassword rejects wrong current password and short new password',async()=>{
 const user=await activeUser({must_change_password:true});
 const pool=makePool(user);
 await assert.rejects(()=>changeOwnPassword(pool,user,'wrong','NewSecret123!'),e=>e.status===403);
 await assert.rejects(()=>changeOwnPassword(pool,user,'secret','short'),e=>e.status===400);
});
