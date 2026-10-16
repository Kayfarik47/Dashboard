const {permissionsForRole}=require('./auth-core');

function buildInstitutionScope({user,institutions=[]}={}){
  const permissions=permissionsForRole(user?.role);
  if(permissions.canViewAll)return null;
  const root=user?.institution_id==null?'':String(user.institution_id);
  if(!root)return new Set();
  const ids=new Set(institutions.map(i=>String(i.id)));
  if(!ids.has(root))return new Set();
  const scope=new Set([root]);
  if(!permissions.canViewChildren)return scope;
  let changed=true;
  while(changed){
    changed=false;
    for(const inst of institutions){
      const id=String(inst.id);
      const parent=inst.parent_id==null?'':String(inst.parent_id);
      if(parent&&scope.has(parent)&&!scope.has(id)){scope.add(id);changed=true}
    }
  }
  return scope;
}

function canAccessInstitution(scope,institutionId){
  if(scope===null)return true;
  if(!(scope instanceof Set))return false;
  return scope.has(String(institutionId));
}

function normalizeName(value){
  return String(value??'').toLowerCase().replace(/[‘’ʻʼ`]/g,"'").replace(/\s+/g,' ').trim();
}

function firstValue(row,keys){
  for(const key of keys){
    const value=row?.[key];
    if(value!==undefined&&value!==null&&value!=='')return value;
  }
  return null;
}

function filterRowsByScope(rows,scope,{idKeys=['institution_id','institutionId','id'],nameKeys=['institution_name','name'],districtKeys=['institution_district','district'],institutions=[]}={}){
  if(scope===null)return Array.isArray(rows)?rows:[];
  if(!(scope instanceof Set))return [];
  const registry=Array.isArray(institutions)?institutions:[];
  const knownIds=new Set(registry.map(inst=>String(inst.id)));
  const byName=new Map();
  for(const inst of registry){
    const name=normalizeName(inst.name);
    if(!name)continue;
    const list=byName.get(name)||[];
    list.push(inst);
    byName.set(name,list);
  }
  return (Array.isArray(rows)?rows:[]).filter(row=>{
    let knownOutsideScope=false;
    for(const key of idKeys){
      const value=row?.[key];
      if(value===undefined||value===null||value==='')continue;
      const id=String(value);
      if(scope.has(id))return true;
      if(knownIds.has(id))knownOutsideScope=true;
    }
    if(knownOutsideScope)return false;
    const rawName=firstValue(row,nameKeys);
    const name=normalizeName(rawName);
    if(!name)return false;
    const candidates=byName.get(name)||[];
    const allowed=candidates.filter(inst=>scope.has(String(inst.id)));
    if(!allowed.length)return false;
    const rawDistrict=firstValue(row,districtKeys);
    if(rawDistrict!==null){
      const district=normalizeName(rawDistrict);
      return allowed.some(inst=>normalizeName(inst.district)===district);
    }
    return candidates.length===1&&allowed.length===1;
  });
}

function assertMethodAllowed(user,method){
  const m=String(method||'GET').toUpperCase();
  if(m==='GET'||m==='HEAD'||m==='OPTIONS')return true;
  const p=permissionsForRole(user?.role);
  if(p.canAdmin)return true;
  return p.canWriteOwn&&!p.readOnly;
}

module.exports={buildInstitutionScope,canAccessInstitution,filterRowsByScope,assertMethodAllowed};
