const test=require('node:test');
const assert=require('node:assert/strict');
const {normalizeUsername,hashPassword,verifyPassword,permissionsForRole,isKnownRole}=require('../auth-core');

test('normalizeUsername lowercases and trims safely',()=>{
  assert.equal(normalizeUsername('  Admin.User  '),'admin.user');
  assert.equal(normalizeUsername('TTB\n01'),'ttb 01');
});

test('password hash verifies correct password and rejects wrong password',async()=>{
  const hash=await hashPassword('StrongPass123!');
  assert.match(hash,/^scrypt\$/);
  assert.equal(await verifyPassword('StrongPass123!',hash),true);
  assert.equal(await verifyPassword('wrong',hash),false);
});

test('invalid encoded password hash is rejected without throwing',async()=>{
  assert.equal(await verifyPassword('x','bad-hash'),false);
});

test('all seven roles have expected permission semantics',()=>{
  assert.deepEqual(permissionsForRole('admin'),{canAdmin:true,canViewAll:true,canViewChildren:true,canWriteOwn:true,readOnly:false});
  assert.deepEqual(permissionsForRole('leadership'),{canAdmin:false,canViewAll:true,canViewChildren:true,canWriteOwn:false,readOnly:true});
  for(const role of ['ttb','shtb']) assert.deepEqual(permissionsForRole(role),{canAdmin:false,canViewAll:false,canViewChildren:true,canWriteOwn:false,readOnly:true});
  for(const role of ['institution','op','oshp']) assert.deepEqual(permissionsForRole(role),{canAdmin:false,canViewAll:false,canViewChildren:false,canWriteOwn:true,readOnly:false});
});

test('known roles are accepted and unknown roles denied',()=>{
  for(const role of ['admin','leadership','ttb','shtb','institution','op','oshp']) assert.equal(isKnownRole(role),true);
  assert.equal(isKnownRole('doctor'),false);
});
