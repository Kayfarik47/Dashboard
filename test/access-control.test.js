const test=require('node:test');
const assert=require('node:assert/strict');
const {buildInstitutionScope,canAccessInstitution,filterRowsByScope,assertMethodAllowed}=require('../access-control');

const institutions=[
 {id:'ttb-j',name:'Jondor TTB',parent_id:null,district:'Jondor'},
 {id:'op-15',name:'15-OP',parent_id:'ttb-j',district:'Jondor'},
 {id:'oshp-1',name:'1-OShP',parent_id:'op-15',district:'Jondor'},
 {id:'ttb-o',name:'Olot TTB',parent_id:null,district:'Olot'},
 {id:'op-o',name:'Olot OP',parent_id:'ttb-o',district:'Olot'}
];

test('admin and leadership have unrestricted scope',()=>{
 assert.equal(buildInstitutionScope({user:{role:'admin'},institutions}),null);
 assert.equal(buildInstitutionScope({user:{role:'leadership'},institutions}),null);
});

test('TTB scope includes self and nested descendants only',()=>{
 const scope=buildInstitutionScope({user:{role:'ttb',institution_id:'ttb-j'},institutions});
 assert.deepEqual([...scope].sort(),['op-15','oshp-1','ttb-j']);
 assert.equal(scope.has('op-o'),false);
});

test('OP and OShP scope is self only',()=>{
 assert.deepEqual([...buildInstitutionScope({user:{role:'op',institution_id:'op-15'},institutions})],['op-15']);
 assert.deepEqual([...buildInstitutionScope({user:{role:'oshp',institution_id:'oshp-1'},institutions})],['oshp-1']);
});

test('missing user institution grants no scope',()=>{
 const scope=buildInstitutionScope({user:{role:'ttb',institution_id:'missing'},institutions});
 assert.deepEqual([...scope],[]);
});

test('district name alone never grants access',()=>{
 const scope=buildInstitutionScope({user:{role:'ttb',institution_id:'ttb-j'},institutions});
 const rows=[{id:'op-o',district:'Jondor',name:'Fake same district'},{id:'op-15',district:'Other',name:'15-OP'}];
 assert.deepEqual(filterRowsByScope(rows,scope,{idKeys:['id'],nameKeys:['name'],institutions}),[rows[1]]);
});

test('name fallback is limited to institutions already in allowed scope',()=>{
 const scope=new Set(['op-15']);
 const rows=[{name:'15-OP'},{name:'Olot OP'}];
 assert.deepEqual(filterRowsByScope(rows,scope,{idKeys:['institution_id'],nameKeys:['name'],institutions}),[rows[0]]);
});

test('unknown external id may safely fall back to a unique allowed institution name',()=>{
 const scope=new Set(['op-15']);
 const row={id:'qr-external-991',name:'15-OP'};
 assert.deepEqual(filterRowsByScope([row],scope,{idKeys:['id'],nameKeys:['name'],institutions}),[row]);
});

test('known out-of-scope local id cannot spoof an allowed institution name',()=>{
 const scope=new Set(['op-15']);
 const row={id:'op-o',name:'15-OP',district:'Jondor'};
 assert.deepEqual(filterRowsByScope([row],scope,{idKeys:['id'],nameKeys:['name'],institutions}),[]);
});

test('duplicate institution names require district match for fallback',()=>{
 const registry=[...institutions,{id:'op-15-o',name:'15-OP',parent_id:'ttb-o',district:'Olot'}];
 const scope=new Set(['op-15']);
 const noDistrict={id:'external-a',name:'15-OP'};
 const rightDistrict={id:'external-b',name:'15-OP',district:'Jondor'};
 const wrongDistrict={id:'external-c',name:'15-OP',district:'Olot'};
 assert.deepEqual(filterRowsByScope([noDistrict,rightDistrict,wrongDistrict],scope,{idKeys:['id'],nameKeys:['name'],institutions:registry}),[rightDistrict]);
});

test('canAccessInstitution handles unrestricted and scoped access',()=>{
 assert.equal(canAccessInstitution(null,'anything'),true);
 assert.equal(canAccessInstitution(new Set(['a']),'a'),true);
 assert.equal(canAccessInstitution(new Set(['a']),'b'),false);
});

test('leadership and TTB writes are rejected while OP/admin writes are allowed',()=>{
 assert.equal(assertMethodAllowed({role:'leadership'},'GET'),true);
 assert.equal(assertMethodAllowed({role:'leadership'},'POST'),false);
 assert.equal(assertMethodAllowed({role:'ttb'},'PUT'),false);
 assert.equal(assertMethodAllowed({role:'op'},'PUT'),true);
 assert.equal(assertMethodAllowed({role:'admin'},'DELETE'),true);
});
