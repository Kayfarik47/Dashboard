const {normalizeUsername,verifyPassword,hashPassword,permissionsForRole}=require('./auth-core');
const {verifySession}=require('./core');

const ROLE_LABELS={admin:'Administrator',leadership:'Rahbariyat',ttb:'TTB',shtb:'SHTB',institution:'Muassasa',op:'OP',oshp:'OShP'};

async function loadActiveUser(pool,username){
  const normalized=normalizeUsername(username);
  if(!normalized)return null;
  const {rows}=await pool.query(`
    select u.id,u.username,u.display_name,u.role,u.password_hash,u.institution_id,u.active,u.blocked_at,u.deleted_at,
           u.must_change_password,u.last_login_at,u.failed_login_count,
           i.name institution_name,i.parent_id institution_parent_id,i.type institution_type,i.district institution_district
      from app_users u
      left join institutions i on i.id=u.institution_id
     where u.username=$1
     limit 1`,[normalized]);
  const user=rows[0]||null;
  if(!user||user.active!==true||user.blocked_at||user.deleted_at)return null;
  return user;
}

async function authenticateUser(pool,username,password){
  const normalized=normalizeUsername(username);
  const user=await loadActiveUser(pool,normalized);
  if(!user)return null;
  if(!(await verifyPassword(String(password??''),user.password_hash))){
    await pool.query('update app_users set failed_login_count=failed_login_count+1,updated_at=now() where id=$1',[user.id]);
    return null;
  }
  await pool.query('update app_users set last_login_at=now(),failed_login_count=0,updated_at=now() where id=$1',[user.id]);
  user.last_login_at=new Date();
  user.failed_login_count=0;
  return user;
}

async function sessionUser(pool,signedSession,secret){
  const session=verifySession(signedSession,secret);
  if(!session)return null;
  return loadActiveUser(pool,session.username);
}

async function changeOwnPassword(pool,user,currentPassword,newPassword){
  const next=String(newPassword||'');
  if(next.length<8){const e=new Error('Yangi parol kamida 8 belgidan iborat bo‘lsin');e.status=400;throw e}
  if(!user?.id||!(await verifyPassword(String(currentPassword||''),user.password_hash))){const e=new Error('Joriy parol noto‘g‘ri');e.status=403;throw e}
  const passwordHash=await hashPassword(next);
  const {rows}=await pool.query('update app_users set password_hash=$1,must_change_password=false,failed_login_count=0,updated_at=now() where id=$2 and active and deleted_at is null returning id',[passwordHash,user.id]);
  if(!rows.length){const e=new Error('Foydalanuvchi topilmadi');e.status=404;throw e}
  return {ok:true};
}

function publicSessionUser(user){
  const institution=user?.institution_id?{
    id:String(user.institution_id),
    name:user.institution_name||'',
    parentId:user.institution_parent_id||null,
    type:user.institution_type||'',
    district:user.institution_district||''
  }:null;
  return {
    id:user?.id,
    username:user?.username||'',
    displayName:user?.display_name||'',
    role:user?.role||'',
    roleLabel:ROLE_LABELS[user?.role]||user?.role||'',
    institution,
    mustChangePassword:Boolean(user?.must_change_password),
    permissions:permissionsForRole(user?.role)
  };
}

module.exports={ROLE_LABELS,loadActiveUser,authenticateUser,sessionUser,changeOwnPassword,publicSessionUser};
