const crypto=require('crypto');
const {normalizeUsername,hashPassword,isKnownRole}=require('./auth-core');
const {changeOwnPassword}=require('./rbac-auth');

function httpError(status,message){const e=new Error(message);e.status=status;return e}
function assertAdmin(user){if(user?.role!=='admin')throw httpError(403,'Administrator ruxsati talab qilinadi');return true}
function cleanText(v,max=200){return String(v??'').replace(/[\u0000-\u001F\u007F]/g,' ').replace(/\s+/g,' ').trim().slice(0,max)}
function normalizedInstitutionType(value){
  const raw=cleanText(value,50);
  const key=raw.toLowerCase().replace(/[‘’ʻʼ`']/g,'').replace(/[\s_-]+/g,'');
  if(key==='dpm')return 'DPM';
  if(key==='ttb')return 'TTB';
  if(key==='shtb')return 'SHTB';
  if(key==='op')return 'OP';
  if(key==='oshp')return 'OShP';
  return raw;
}

function validateNewUser(input={}){
  const username=normalizeUsername(input.username);
  const displayName=cleanText(input.displayName||input.display_name,200);
  const role=String(input.role||'');
  const password=String(input.password||'');
  const institutionId=input.institutionId==null||input.institutionId===''?null:String(input.institutionId);
  if(!username||username.length<3)throw httpError(400,'Invalid username');
  if(!isKnownRole(role))throw httpError(400,'Invalid role');
  if(password.length<8)throw httpError(400,'Invalid password');
  if(!['admin','leadership'].includes(role)&&!institutionId)throw httpError(400,'Institution required');
  return {username,displayName,role,password,institutionId};
}

function validateInstitutionInput(input={}){
  const name=cleanText(input.name,250);
  const district=cleanText(input.district,150);
  const type=normalizedInstitutionType(input.type);
  const parentId=input.parentId==null||input.parentId===''?null:String(input.parentId);
  if(!name)throw httpError(400,'Invalid institution name');
  if(!district)throw httpError(400,'Invalid institution district');
  if(!['DPM','TTB','SHTB','OP','OShP'].includes(type))throw httpError(400,'Invalid institution type');
  return {name,district,type,parentId};
}

function validateParentAssignment(institutions,institutionId,parentId){
  const id=String(institutionId||'');
  const parent=parentId==null||parentId===''?null:String(parentId);
  if(!id)throw httpError(400,'Institution required');
  if(parent===id)throw httpError(400,'Parent cycle');
  if(parent===null)return true;
  const list=Array.isArray(institutions)?institutions:[];
  const byId=new Map(list.map(x=>[String(x.id),x]));
  const map=new Map(list.map(x=>[String(x.id),x.parent_id==null?null:String(x.parent_id)]));
  if(!map.has(id)||!map.has(parent))throw httpError(404,'Institution not found');
  const parentRow=byId.get(parent);
  if(parentRow?.type){
    const parentType=normalizedInstitutionType(parentRow.type);
    if(!['TTB','SHTB'].includes(parentType))throw httpError(400,'Yuqori tashkilot faqat TTB yoki SHTB bo‘lishi mumkin');
  }
  let cur=parent,seen=new Set();
  while(cur){
    if(cur===id)throw httpError(400,'Parent cycle');
    if(seen.has(cur))throw httpError(400,'Parent cycle');
    seen.add(cur);
    cur=map.get(cur)||null;
  }
  return true;
}

function publicUserRow(row){if(!row)return row;const {password_hash,...safe}=row;return safe}

function createAdminService({pool,audit=async()=>{}}){
  async function userAction(actor,action,id){await audit(actor,action,'app_user',id)}
  return {
    async listUsers({actor}){
      assertAdmin(actor);
      const {rows}=await pool.query(`select u.id,u.username,u.display_name,u.role,u.institution_id,u.active,u.blocked_at,u.deleted_at,u.must_change_password,u.last_login_at,u.failed_login_count,u.created_at,u.updated_at,i.name institution_name,i.district institution_district from app_users u left join institutions i on i.id=u.institution_id where u.deleted_at is null order by u.username`);
      return rows.map(publicUserRow);
    },
    async createUser({actor,input}){
      assertAdmin(actor);const v=validateNewUser(input);
      const duplicate=await pool.query('select id from app_users where username=$1 limit 1',[v.username]);if(duplicate.rowCount)throw httpError(409,'Login band');
      if(v.institutionId){const inst=await pool.query('select id from institutions where id=$1 and active',[v.institutionId]);if(!inst.rowCount)throw httpError(404,'Muassasa topilmadi')}
      const passwordHash=await hashPassword(v.password);
      const {rows}=await pool.query(`insert into app_users(username,display_name,role,password_hash,institution_id,active,must_change_password,created_by) values($1,$2,$3,$4,$5,true,true,$6) returning id,username,display_name,role,institution_id,active,blocked_at,deleted_at,must_change_password,last_login_at,created_at`,[v.username,v.displayName,v.role,passwordHash,v.institutionId,String(actor.username||'admin')]);
      await userAction(actor,'create',rows[0].id);return publicUserRow(rows[0]);
    },
    async updateUser({actor,id,input}){
      assertAdmin(actor);const role=String(input.role||'');if(!isKnownRole(role))throw httpError(400,'Invalid role');
      const displayName=cleanText(input.displayName||input.display_name,200);const institutionId=input.institutionId==null||input.institutionId===''?null:String(input.institutionId);
      if(!['admin','leadership'].includes(role)&&!institutionId)throw httpError(400,'Institution required');
      if(institutionId){const inst=await pool.query('select id from institutions where id=$1 and active',[institutionId]);if(!inst.rowCount)throw httpError(404,'Muassasa topilmadi')}
      const {rows}=await pool.query(`update app_users set display_name=$1,role=$2,institution_id=$3,updated_at=now() where id=$4 and deleted_at is null returning id,username,display_name,role,institution_id,active,blocked_at,must_change_password,last_login_at`,[displayName,role,institutionId,Number(id)]);
      if(!rows.length)throw httpError(404,'Foydalanuvchi topilmadi');await userAction(actor,'update',id);return publicUserRow(rows[0]);
    },
    async blockUser({actor,id}){
      assertAdmin(actor);if(Number(actor.id)===Number(id))throw httpError(400,'O‘zingizni bloklab bo‘lmaydi');
      const {rows}=await pool.query('update app_users set blocked_at=now(),updated_at=now() where id=$1 and deleted_at is null returning id',[Number(id)]);if(!rows.length)throw httpError(404,'Foydalanuvchi topilmadi');await userAction(actor,'block',id);return {ok:true};
    },
    async unblockUser({actor,id}){
      assertAdmin(actor);const {rows}=await pool.query('update app_users set blocked_at=null,failed_login_count=0,updated_at=now() where id=$1 and deleted_at is null returning id',[Number(id)]);if(!rows.length)throw httpError(404,'Foydalanuvchi topilmadi');await userAction(actor,'unblock',id);return {ok:true};
    },
    async resetPassword({actor,id,newPassword}){
      assertAdmin(actor);const password=String(newPassword||'');if(password.length<8)throw httpError(400,'Invalid password');const passwordHash=await hashPassword(password);
      const {rows}=await pool.query('update app_users set password_hash=$1,must_change_password=true,failed_login_count=0,updated_at=now() where id=$2 and deleted_at is null returning id',[passwordHash,Number(id)]);if(!rows.length)throw httpError(404,'Foydalanuvchi topilmadi');await userAction(actor,'reset_password',id);return {ok:true,temporaryPassword:password};
    },
    async deleteUser({actor,id}){
      assertAdmin(actor);if(Number(actor.id)===Number(id))throw httpError(400,'O‘zingizni o‘chirib bo‘lmaydi');
      const {rows}=await pool.query('update app_users set active=false,deleted_at=now(),blocked_at=coalesce(blocked_at,now()),updated_at=now() where id=$1 and deleted_at is null returning id',[Number(id)]);if(!rows.length)throw httpError(404,'Foydalanuvchi topilmadi');await userAction(actor,'delete',id);return {ok:true};
    },
    async createInstitution({actor,input}){
      assertAdmin(actor);const v=validateInstitutionInput(input);
      const duplicate=await pool.query('select id from institutions where lower(name)=lower($1) and lower(district)=lower($2) and active limit 1',[v.name,v.district]);
      if(duplicate.rowCount)throw httpError(409,'Muassasa reyestrda mavjud');
      const id=`local-${crypto.randomUUID()}`;
      if(v.parentId){
        const existing=await pool.query('select id,parent_id,type from institutions where active');
        validateParentAssignment([...existing.rows,{id,parent_id:null,type:v.type}],id,v.parentId);
      }
      const {rows}=await pool.query(`insert into institutions(id,name,district,type,parent_id,active,qr_enabled,source,updated_at) values($1,$2,$3,$4,$5,true,true,'manual',now()) returning id,name,district,type,parent_id,active,qr_enabled,source`,[id,v.name,v.district,v.type,v.parentId]);
      await audit(actor,'create','institution',id);return rows[0];
    },
    async deleteInstitution({actor,id}){
      assertAdmin(actor);const institutionId=String(id||'');if(!institutionId)throw httpError(400,'Institution required');
      const users=await pool.query('select count(*)::int n from app_users where institution_id=$1 and active and deleted_at is null',[institutionId]);
      if(Number(users.rows[0]?.n||0)>0)throw httpError(409,'Muassasaga faol login biriktirilgan');
      const children=await pool.query('select count(*)::int n from institutions where parent_id=$1 and active',[institutionId]);
      if(Number(children.rows[0]?.n||0)>0)throw httpError(409,'Muassasaga quyi muassasalar biriktirilgan');
      const {rows}=await pool.query('update institutions set active=false,parent_id=null,qr_enabled=false,updated_at=now() where id=$1 and active returning id',[institutionId]);
      if(!rows.length)throw httpError(404,'Muassasa topilmadi');
      await audit(actor,'deactivate','institution',institutionId);return {ok:true};
    },
    async setParent({actor,institutionId,parentId}){
      assertAdmin(actor);const {rows}=await pool.query('select id,parent_id,type from institutions where active');validateParentAssignment(rows,institutionId,parentId);
      const result=await pool.query('update institutions set parent_id=$1,updated_at=now() where id=$2 and active returning id,parent_id',[parentId||null,String(institutionId)]);if(!result.rows.length)throw httpError(404,'Muassasa topilmadi');await audit(actor,'set_parent','institution',institutionId);return result.rows[0];
    }
  };
}

function mountAdminRbacRoutes(app,{pool,audit}){
  const service=createAdminService({pool,audit:async(actor,action,entity,id)=>audit?.({sessionUser:actor},action,entity,id)});
  app.post('/api/change-password',async(req,res)=>{try{const out=await changeOwnPassword(pool,req.sessionUser,req.body.currentPassword,req.body.newPassword);await audit?.(req,'change_password','app_user',req.sessionUser?.id);res.json(out)}catch(e){res.status(e.status||500).json({error:e.status?e.message:'Server xatosi'})}});
  app.use('/api',(req,res,next)=>{if(req.sessionUser?.must_change_password)return res.status(428).json({error:'Parolni almashtirish talab qilinadi',code:'PASSWORD_CHANGE_REQUIRED'});next()});
  const wrap=fn=>async(req,res)=>{try{assertAdmin(req.sessionUser);await fn(req,res)}catch(e){res.status(e.status||500).json({error:e.status?e.message:'Server xatosi'})}};
  app.get('/api/admin/users',wrap(async(req,res)=>res.json(await service.listUsers({actor:req.sessionUser}))));
  app.post('/api/admin/users',wrap(async(req,res)=>res.json(await service.createUser({actor:req.sessionUser,input:req.body}))));
  app.put('/api/admin/users/:id',wrap(async(req,res)=>res.json(await service.updateUser({actor:req.sessionUser,id:req.params.id,input:req.body}))));
  app.post('/api/admin/users/:id/block',wrap(async(req,res)=>res.json(await service.blockUser({actor:req.sessionUser,id:req.params.id}))));
  app.post('/api/admin/users/:id/unblock',wrap(async(req,res)=>res.json(await service.unblockUser({actor:req.sessionUser,id:req.params.id}))));
  app.post('/api/admin/users/:id/reset-password',wrap(async(req,res)=>res.json(await service.resetPassword({actor:req.sessionUser,id:req.params.id,newPassword:req.body.password}))));
  app.delete('/api/admin/users/:id',wrap(async(req,res)=>res.json(await service.deleteUser({actor:req.sessionUser,id:req.params.id}))));
  app.post('/api/admin/institutions',wrap(async(req,res)=>res.json(await service.createInstitution({actor:req.sessionUser,input:req.body}))));
  app.delete('/api/admin/institutions/:id',wrap(async(req,res)=>res.json(await service.deleteInstitution({actor:req.sessionUser,id:req.params.id}))));
  app.put('/api/admin/institutions/:id/parent',wrap(async(req,res)=>res.json(await service.setParent({actor:req.sessionUser,institutionId:req.params.id,parentId:req.body.parentId||null}))));
}

module.exports={assertAdmin,validateNewUser,validateInstitutionInput,validateParentAssignment,publicUserRow,createAdminService,mountAdminRbacRoutes};
