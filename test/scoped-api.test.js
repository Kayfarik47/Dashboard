const test=require('node:test');
const assert=require('node:assert/strict');
const {filterInstitutionsForUser,filterLiveForUser}=require('../scope-service');

const institutions=[
 {id:'ttb-j',name:'Jondor TTB',parent_id:null,district:'Jondor',active:true},
 {id:'op-15',name:'15-OP',parent_id:'ttb-j',district:'Jondor',active:true},
 {id:'oshp-1',name:'1-OShP',parent_id:'ttb-j',district:'Jondor',active:true},
 {id:'ttb-o',name:'Olot TTB',parent_id:null,district:'Olot',active:true},
 {id:'op-o',name:'Olot OP',parent_id:'ttb-o',district:'Olot',active:true}
];
const live={
 month:'2026-10',
 kpi:{ok:true,rows:[{id:'op-15',name:'15-OP'},{id:'op-o',name:'Olot OP'}]},
 qr:{ok:true,rows:[{id:'op-15',name:'15-OP'},{id:'op-o',name:'Olot OP'}]},
 appeals:{ok:true,rows:[{institution_id:'op-15',name:'15-OP'},{institution_id:'op-o',name:'Olot OP'}]}
};

test('admin sees all institutions and all live rows',()=>{
 assert.equal(filterInstitutionsForUser(institutions,{role:'admin'}).length,5);
 assert.equal(filterLiveForUser(live,{role:'admin'},institutions).kpi.rows.length,2);
});

test('Jondor TTB sees only self and descendants, never Olot rows',()=>{
 const user={role:'ttb',institution_id:'ttb-j'};
 assert.deepEqual(filterInstitutionsForUser(institutions,user).map(x=>x.id).sort(),['op-15','oshp-1','ttb-j']);
 const filtered=filterLiveForUser(live,user,institutions);
 assert.deepEqual(filtered.kpi.rows.map(x=>x.id),['op-15']);
 assert.deepEqual(filtered.qr.rows.map(x=>x.id),['op-15']);
 assert.deepEqual(filtered.appeals.rows.map(x=>x.institution_id),['op-15']);
});

test('OP sees itself only',()=>{
 const user={role:'op',institution_id:'op-15'};
 assert.deepEqual(filterInstitutionsForUser(institutions,user).map(x=>x.id),['op-15']);
 assert.deepEqual(filterLiveForUser(live,user,institutions).kpi.rows.map(x=>x.id),['op-15']);
});

test('unrelated TTB rows cannot leak through name fallback',()=>{
 const user={role:'ttb',institution_id:'ttb-j'};
 const payload={...live,kpi:{ok:true,rows:[{name:'Olot OP'},{name:'15-OP'}]}};
 assert.deepEqual(filterLiveForUser(payload,user,institutions).kpi.rows,[{name:'15-OP'}]);
});

test('appeal record id is not mistaken for institution id when name fallback is required',()=>{
 const user={role:'ttb',institution_id:'ttb-j'};
 const payload={...live,appeals:{ok:true,rows:[{id:'appeal-101',name:'15-OP',total:1},{id:'appeal-202',name:'Olot OP',total:2}]}};
 assert.deepEqual(filterLiveForUser(payload,user,institutions).appeals.rows,[{id:'appeal-101',name:'15-OP',total:1}]);
});
