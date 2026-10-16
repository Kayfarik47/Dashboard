const {validMonth,normalizeKpi,normalizeQr,seal,unseal}=require('./live-core');
const {filterLiveForUser,loadInstitutions}=require('./scope-service');
const SOURCES={kpi:'https://buxoro-kpi-production.up.railway.app',appeals:'https://buxoro-tibbiyot-web-production.up.railway.app',qr:'https://qr-baholash.up.railway.app'};
const QR_SESSION_KEY='qr_integration_session';
async function request(url,options={}){
 const r=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok){const e=Error('UPSTREAM_'+r.status);e.status=r.status;throw e}
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('INVALID_JSON');
 return {data:await r.json(),cookie:r.headers.get('set-cookie')};
}
function mount(app,{pool,auth,secret,audit,resolveAccess}){
 async function qrCookie(){const q=await pool.query('select value from app_settings where key=$1',[QR_SESSION_KEY]);const v=unseal(q.rows[0]?.value||'',secret);return v&&v.expires>Date.now()?v.cookie:null}
 const passwordReady=(req,res)=>{if(req.sessionUser?.must_change_password){res.status(428).json({error:'Parolni almashtirish talab qilinadi',code:'PASSWORD_CHANGE_REQUIRED'});return false}return true};
 const adminOnly=(req,res)=>{if(req.sessionUser?.role!=='admin'){res.status(403).json({error:'Administrator ruxsati talab qilinadi'});return false}return true};
 app.post('/api/nazorat/qr/connect',auth,async(req,res)=>{
  if(!passwordReady(req,res)||!adminOnly(req,res))return;
  try{
   const username=String(req.body.username||'').trim(),password=String(req.body.password||'');
   if(!username||!password||username.length>80||password.length>256)return res.status(400).json({error:'Login va parolni kiriting'});
   const {data,cookie}=await request(SOURCES.qr+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json',origin:SOURCES.qr},body:JSON.stringify({username,password,remember:false})});
   if(data.role!=='admin')return res.status(403).json({error:'Viloyat statistikasi uchun QR administrator hisobi kerak'});
   if(!cookie)throw Error('NO_COOKIE');
   const stored=seal({cookie:cookie.split(';')[0],expires:Date.now()+8*3600000},secret);
   await pool.query(`insert into app_settings(key,value,updated_at) values($1,$2,now()) on conflict(key) do update set value=excluded.value,updated_at=now()`,[QR_SESSION_KEY,stored]);
   await audit(req,'connect','qr_summary');res.set('Cache-Control','no-store').json({ok:true});
  }catch(e){res.status(e.status===401?403:502).json({error:e.status===401?'QR login yoki paroli noto‘g‘ri':'QR tizimiga ulanib bo‘lmadi'})}
 });
 app.post('/api/nazorat/qr/disconnect',auth,async(req,res)=>{if(!passwordReady(req,res)||!adminOnly(req,res))return;await pool.query('delete from app_settings where key=$1',[QR_SESSION_KEY]);res.json({ok:true})});
 app.get('/api/nazorat/live',auth,async(req,res)=>{
  if(!passwordReady(req,res))return;
  const month=String(req.query.month||'');if(!validMonth(month))return res.status(400).json({error:'Hisobot oyi noto‘g‘ri'});
  const run=async(name,fn)=>{try{return {ok:true,source:SOURCES[name],fetchedAt:new Date().toISOString(),...await fn()}}catch(e){return {ok:false,source:SOURCES[name],error:e.message==='AUTH_REQUIRED'?'AUTH_REQUIRED':e.message==='KPI_SCHEMA_CHANGED'?'SCHEMA_CHANGED':'SOURCE_UNAVAILABLE'}}};
  const [kpi,appeals,qr]=await Promise.all([
   run('kpi',async()=>normalizeKpi((await request(SOURCES.kpi+'/api/dashboard?period=monthly&month='+month)).data)),
   run('appeals',async()=>{const token=process.env.SSB_APPEALS_TOKEN;if(!token)throw Error('AUTH_REQUIRED');const {data}=await request(SOURCES.appeals+'/api/integrations/ssb/summary?month='+month,{headers:{authorization:'Bearer '+token}});if(!Array.isArray(data.rows)||data.month!==month)throw Error('INVALID_SCHEMA');return {rows:data.rows,totals:data.totals,month:data.month}}),
   run('qr',async()=>{const cookie=await qrCookie();if(!cookie)throw Error('AUTH_REQUIRED');let results;try{results=await Promise.all(['institutions','feedback'].map(p=>request(SOURCES.qr+'/api/analytics/'+p,{headers:{cookie}})))}catch(e){if(e.status===401)throw Error('AUTH_REQUIRED');throw e}return {rows:normalizeQr(results[0].data.institutions,results[1].data.feedback,month),month}})
  ]);
  const payload={month,kpi,appeals,qr};
  const access=resolveAccess?await resolveAccess(req):{user:req.sessionUser,institutions:await loadInstitutions(pool)};
  const filtered=filterLiveForUser(payload,access.user||req.sessionUser,access.institutions||[]);
  res.set('Cache-Control','private, no-store').json(filtered);
 });
}
module.exports={mount,SOURCES,QR_SESSION_KEY};
