const {permissionsForRole}=require('./auth-core');
const {canAccessInstitution}=require('./access-control');
function isAdmin(user){return user?.role==='admin'}
function canReadProvinceWide(user){return user?.role==='admin'||user?.role==='leadership'}
function canInstitutionMutation(user,scope,institutionId){
  if(isAdmin(user))return true;
  const p=permissionsForRole(user?.role);
  if(!p.canWriteOwn||p.readOnly)return false;
  const id=String(institutionId||'');
  return String(user?.institution_id||'')===id&&canAccessInstitution(scope,id);
}
module.exports={isAdmin,canReadProvinceWide,canInstitutionMutation};
