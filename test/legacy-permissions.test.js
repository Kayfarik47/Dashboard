const test=require('node:test');
const assert=require('node:assert/strict');
const {isAdmin,canInstitutionMutation,canReadProvinceWide}=require('../legacy-policy');

test('settings sync audit and authority mutation are admin only',()=>{
 assert.equal(isAdmin({role:'admin'}),true);
 for(const role of ['leadership','ttb','shtb','op','oshp','institution']) assert.equal(isAdmin({role}),false);
});

test('leadership TTB and SHTB cannot mutate institution legacy data',()=>{
 for(const role of ['leadership','ttb','shtb']) assert.equal(canInstitutionMutation({role,institution_id:'a'},new Set(['a','b']),'a'),false);
});

test('OP and institution can mutate self only while admin can mutate any',()=>{
 assert.equal(canInstitutionMutation({role:'op',institution_id:'a'},new Set(['a']),'a'),true);
 assert.equal(canInstitutionMutation({role:'op',institution_id:'a'},new Set(['a']),'b'),false);
 assert.equal(canInstitutionMutation({role:'institution',institution_id:'x'},new Set(['x']),'x'),true);
 assert.equal(canInstitutionMutation({role:'admin'},null,'any'),true);
});

test('only admin and leadership have province-wide reporting visibility',()=>{
 assert.equal(canReadProvinceWide({role:'admin'}),true);
 assert.equal(canReadProvinceWide({role:'leadership'}),true);
 assert.equal(canReadProvinceWide({role:'ttb'}),false);
 assert.equal(canReadProvinceWide({role:'op'}),false);
});
