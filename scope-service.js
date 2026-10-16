const {buildInstitutionScope,filterRowsByScope}=require('./access-control');

async function loadInstitutions(pool){
  const {rows}=await pool.query(`select id,name,district,type,active,qr_enabled,parent_id from institutions where active order by district,name`);
  return rows;
}

function filterInstitutionsForUser(institutions,user){
  const scope=buildInstitutionScope({user,institutions});
  if(scope===null)return institutions;
  return institutions.filter(i=>scope.has(String(i.id)));
}

function filterSource(source,scope,institutions,idKeys,nameKeys){
  if(!source||source.ok===false||!Array.isArray(source.rows))return source;
  return {...source,rows:filterRowsByScope(source.rows,scope,{idKeys,nameKeys,institutions})};
}

function filterLiveForUser(live,user,institutions){
  const scope=buildInstitutionScope({user,institutions});
  if(scope===null)return live;
  return {
    ...live,
    kpi:filterSource(live?.kpi,scope,institutions,['id','institutionId','institution_id'],['name','institution_name']),
    qr:filterSource(live?.qr,scope,institutions,['id','institutionId','institution_id'],['name','institution_name']),
    appeals:filterSource(live?.appeals,scope,institutions,['institution_id','institutionId'],['institution_name','name'])
  };
}

async function resolveUserScope(pool,user){
  const institutions=await loadInstitutions(pool);
  return {institutions,scope:buildInstitutionScope({user,institutions})};
}

module.exports={loadInstitutions,filterInstitutionsForUser,filterLiveForUser,resolveUserScope};
