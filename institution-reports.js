const {permissionsForRole}=require('./auth-core');
const {canAccessInstitution}=require('./access-control');

function httpError(status,message){const e=new Error(message);e.status=status;return e}
function validPeriod(period){return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(period||''))}
function validSection(section){return /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(String(section||''))}

function validateReportInput({period,section,payload}={}){
  const p=String(period||'');
  const s=String(section||'');
  const body=payload&&typeof payload==='object'&&!Array.isArray(payload)?payload:{};
  if(!validPeriod(p))throw httpError(400,'Invalid period');
  if(!validSection(s))throw httpError(400,'Invalid section');
  if(Buffer.byteLength(JSON.stringify(body),'utf8')>256*1024)throw httpError(413,'Payload too large');
  return {period:p,section:s,payload:body};
}

function canWriteInstitutionReport(user,scope,institutionId){
  const id=String(institutionId||'');
  const p=permissionsForRole(user?.role);
  if(p.canAdmin)return true;
  if(!p.canWriteOwn||p.readOnly)return false;
  return String(user?.institution_id||'')===id&&canAccessInstitution(scope,id);
}

function createReportService({pool,audit=async()=>{}}){
  return {
    async list({user,scope,period}){
      if(!validPeriod(period))throw httpError(400,'Invalid period');
      if(scope===null){
        const {rows}=await pool.query(`select * from institution_reports where period=$1 order by institution_id,section`,[period]);
        return rows;
      }
      const ids=[...scope];
      if(!ids.length)return [];
      const {rows}=await pool.query(`select * from institution_reports where period=$1 and institution_id = any($2::text[]) order by institution_id,section`,[period,ids]);
      return rows;
    },
    async get({scope,institutionId,period}){
      if(!validPeriod(period))throw httpError(400,'Invalid period');
      if(!canAccessInstitution(scope,institutionId))throw httpError(403,'Ruxsat yo‘q');
      const {rows}=await pool.query(`select * from institution_reports where institution_id=$1 and period=$2 order by section`,[String(institutionId),period]);
      return rows;
    },
    async save({user,scope,institutionId,period,section,payload}){
      const input=validateReportInput({period,section,payload});
      const id=String(institutionId||'');
      if(!canWriteInstitutionReport(user,scope,id))throw httpError(403,'Ruxsat yo‘q');
      const existing=await pool.query(`select id,status from institution_reports where institution_id=$1 and period=$2 and section=$3`,[id,input.period,input.section]);
      if(existing.rows[0]?.status==='submitted'&&user?.role!=='admin')throw httpError(409,'Topshirilgan hisobotni tahrirlab bo‘lmaydi');
      const username=String(user?.username||'system');
      const {rows}=await pool.query(`
        insert into institution_reports(institution_id,period,section,payload,status,created_by,updated_by,updated_at)
        values($1,$2,$3,$4::jsonb,'draft',$5,$5,now())
        on conflict(institution_id,period,section) do update
          set payload=excluded.payload,status='draft',updated_by=excluded.updated_by,updated_at=now(),submitted_at=null
        returning *`,[id,input.period,input.section,JSON.stringify(input.payload),username]);
      await audit(user,'save','institution_report',rows[0]?.id);
      return rows[0];
    },
    async submit({user,scope,institutionId,period,section}){
      const input=validateReportInput({period,section,payload:{}});
      const id=String(institutionId||'');
      if(!canWriteInstitutionReport(user,scope,id))throw httpError(403,'Ruxsat yo‘q');
      const {rows}=await pool.query(`update institution_reports set status='submitted',submitted_at=now(),updated_at=now(),updated_by=$4 where institution_id=$1 and period=$2 and section=$3 returning *`,[id,input.period,input.section,String(user?.username||'system')]);
      if(!rows.length)throw httpError(404,'Hisobot topilmadi');
      await audit(user,'submit','institution_report',rows[0].id);
      return rows[0];
    }
  };
}

function mountInstitutionReportRoutes(app,{pool,resolveAccess,audit}){
  const service=createReportService({pool,audit:async(user,action,entity,id)=>audit?.({sessionUser:user},action,entity,id)});
  const wrap=fn=>async(req,res)=>{try{await fn(req,res)}catch(e){res.status(e.status||500).json({error:e.status?e.message:'Server xatosi'})}};
  app.get('/api/reports',wrap(async(req,res)=>{const a=await resolveAccess(req);res.json(await service.list({user:a.user,scope:a.scope,period:String(req.query.period||'')}))}));
  app.get('/api/reports/:institutionId',wrap(async(req,res)=>{const a=await resolveAccess(req);res.json(await service.get({scope:a.scope,institutionId:req.params.institutionId,period:String(req.query.period||'')}))}));
  app.put('/api/reports/:institutionId/:section',wrap(async(req,res)=>{const a=await resolveAccess(req);res.json(await service.save({user:a.user,scope:a.scope,institutionId:req.params.institutionId,period:req.body.period,section:req.params.section,payload:req.body.payload}))}));
  app.post('/api/reports/:institutionId/:section/submit',wrap(async(req,res)=>{const a=await resolveAccess(req);res.json(await service.submit({user:a.user,scope:a.scope,institutionId:req.params.institutionId,period:req.body.period,section:req.params.section}))}));
}

module.exports={validPeriod,validateReportInput,canWriteInstitutionReport,createReportService,mountInstitutionReportRoutes};
