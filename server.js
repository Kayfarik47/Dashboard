const express=require('express');
const multer=require('multer');
const path=require('path');
const ExcelJS=require('exceljs');
const {Pool}=require('pg');
const {safeText,summarizeKpi,extractOnaStats,signSession}=require('./core');
const {ensureRbacSchema,ensureBootstrapAdmin}=require('./rbac-db');
const {authenticateUser,sessionUser,publicSessionUser}=require('./rbac-auth');
const {buildInstitutionScope,filterRowsByScope,canAccessInstitution}=require('./access-control');
const {loadInstitutions,filterInstitutionsForUser}=require('./scope-service');
const {mountInstitutionReportRoutes}=require('./institution-reports');
const {mountAdminRbacRoutes}=require('./admin-rbac');
const {isAdmin,canInstitutionMutation,canReadProvinceWide}=require('./legacy-policy');
const {mountLeadershipMap}=require('./leadership-map');

const app=express();
const PORT=Number(process.env.PORT||3000);
const DATABASE_URL=process.env.DATABASE_URL;
const ADMIN_USERNAME=process.env.ADMIN_USERNAME||'admin';
const ADMIN_PASSWORD=process.env.ADMIN_PASSWORD||'';
const AUTH_SECRET=process.env.AUTH_SECRET||'';
const DEFAULT_KPI_URL='https://buxoro-kpi-production.up.railway.app/api/dashboard?period=monthly';
const DEFAULT_ONA_URL='https://ona-bola-registry.vercel.app/';
const pool=new Pool({connectionString:DATABASE_URL,max:8,idleTimeoutMillis:30000});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024}});
let kpiCache={at:0,value:null,error:null};
let onaCache={at:0,value:null};

// Login urinishlarini cheklash: bitta IP dan 15 daqiqada 20 ta xato urinishdan keyin vaqtincha to'xtatiladi.
const LOGIN_WINDOW_MS=15*60*1000,LOGIN_MAX_FAILS=20;
const loginFails=new Map();
function loginKey(req){return String(req.ip||req.socket?.remoteAddress||'unknown')}
function loginBlocked(req){const x=loginFails.get(loginKey(req));if(!x)return false;if(Date.now()-x.start>LOGIN_WINDOW_MS){loginFails.delete(loginKey(req));return false}return x.count>=LOGIN_MAX_FAILS}
function loginFailed(req){const k=loginKey(req),now=Date.now();const x=loginFails.get(k);if(!x||now-x.start>LOGIN_WINDOW_MS)loginFails.set(k,{start:now,count:1});else x.count++;if(loginFails.size>10000){for(const [key,v] of loginFails)if(now-v.start>LOGIN_WINDOW_MS)loginFails.delete(key)}}
function parseCookies(req){const out={};for(const part of String(req.headers.cookie||'').split(';')){const i=part.indexOf('=');if(i>0)out[part.slice(0,i).trim()]=decodeURIComponent(part.slice(i+1).trim())}return out}
function setSessionCookie(res,token){res.cookie('ssb_session',token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:8*60*60*1000})}
function clearSessionCookie(res){res.clearCookie('ssb_session',{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/'})}
function actor(req){return req.sessionUser?.username||req.session?.username||'system'}
async function audit(req,action,entity,entityId=null){try{await pool.query('insert into audit_log(actor,action,entity,entity_id) values($1,$2,$3,$4)',[actor(req),action,entity,entityId==null?null:String(entityId)])}catch(e){console.error('audit',e.message)}}
function asyncRoute(fn){return async(req,res,next)=>{try{await fn(req,res,next)}catch(e){console.error('route',e.message);if(!res.headersSent)res.status(e.status||500).json({error:e.status?e.message:'Server xatosi'})}}}

async function auth(req,res,next){
  try{
    if(!AUTH_SECRET)return res.status(503).json({error:'Autentifikatsiya sozlanmagan'});
    const user=await sessionUser(pool,parseCookies(req).ssb_session,AUTH_SECRET);
    if(!user)return res.status(401).json({error:'Avtorizatsiya talab qilinadi'});
    req.sessionUser=user;
    req.session={username:user.username};
    next();
  }catch(e){console.error('auth',e.message);res.status(503).json({error:'Autentifikatsiya vaqtincha ishlamayapti'})}
}

async function resolveAccess(req){
  if(req._rbacAccess)return req._rbacAccess;
  const institutions=await loadInstitutions(pool);
  const user=req.sessionUser;
  const scope=buildInstitutionScope({user,institutions});
  req._rbacAccess={user,scope,institutions};
  return req._rbacAccess;
}

function requireAdmin(req,res){if(!isAdmin(req.sessionUser)){res.status(403).json({error:'Administrator ruxsati talab qilinadi'});return false}return true}

async function fetchJson(url,options={},timeoutMs=12000){const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),timeoutMs);try{const r=await fetch(url,{...options,signal:ctl.signal,headers:{accept:'application/json',...(options.headers||{})}});const text=await r.text();let data=null;try{data=JSON.parse(text)}catch{}if(!r.ok){const e=new Error(`HTTP ${r.status}`);e.status=r.status;e.body=text.slice(0,500);throw e}return data}finally{clearTimeout(timer)}}
async function getSetting(key,fallback=''){const r=await pool.query('select value from app_settings where key=$1',[key]);return r.rows[0]?.value??fallback}
async function putSetting(key,value){await pool.query(`insert into app_settings(key,value,updated_at) values($1,$2,now()) on conflict(key) do update set value=excluded.value,updated_at=now()`,[key,String(value)])}

async function initDb(){
 if(!DATABASE_URL)throw new Error('DATABASE_URL sozlanmagan');
 await pool.query(`
 create table if not exists app_settings(key text primary key,value text not null default '',updated_at timestamptz not null default now());
 create table if not exists institutions(id text primary key,name text not null,district text not null default '',type text not null default '',active boolean not null default true,qr_enabled boolean not null default true,source text not null default 'kpi',updated_at timestamptz not null default now());
 create table if not exists qr_ratings(id bigserial primary key,institution_id text not null references institutions(id) on delete cascade,rating int not null check(rating between 1 and 5),comment text not null default '',created_at timestamptz not null default now());
 create table if not exists appeals(id bigserial primary key,institution_id text not null references institutions(id) on delete cascade,text text not null,status text not null default 'new',created_at timestamptz not null default now(),resolved_at timestamptz);
 create table if not exists authority_scores(id bigserial primary key,institution_id text not null references institutions(id) on delete cascade,score numeric(5,1) not null check(score between 0 and 40),note text not null default '',file_name text,file_type text,file_data bytea,created_at timestamptz not null default now());
 create table if not exists audit_log(id bigserial primary key,actor text not null,action text not null,entity text not null,entity_id text,created_at timestamptz not null default now());
 create index if not exists idx_qr_inst_date on qr_ratings(institution_id,created_at desc);
 create index if not exists idx_appeals_inst_date on appeals(institution_id,created_at desc);
 create index if not exists idx_authority_inst_date on authority_scores(institution_id,created_at desc);
 `);
 await ensureRbacSchema(pool);
 await ensureBootstrapAdmin(pool,{username:ADMIN_USERNAME,password:ADMIN_PASSWORD});
 await putSetting('system_name',await getSetting('system_name','Buxoro viloyati Sog‘liqni saqlash dashboard'));
 await putSetting('kpi_source_url',await getSetting('kpi_source_url',process.env.KPI_SOURCE_URL||DEFAULT_KPI_URL));
 await putSetting('ona_source_url',await getSetting('ona_source_url',process.env.ONA_BOLA_SOURCE_URL||DEFAULT_ONA_URL));
}
async function fetchKpi(force=false){if(!force&&kpiCache.value&&Date.now()-kpiCache.at<30000)return kpiCache.value;const url=await getSetting('kpi_source_url',DEFAULT_KPI_URL);try{const raw=await fetchJson(url,{},15000);const summary=summarizeKpi(raw);const value={ok:true,url,summary,rawMeta:{period:raw?.period??null,currentDate:raw?.currentDate??null,selectedMonth:raw?.selectedMonth??null,currentMonth:raw?.currentMonth??null}};kpiCache={at:Date.now(),value,error:null};return value}catch(e){kpiCache={at:Date.now(),value:null,error:e.message};throw e}}
async function syncKpiInstitutions(){const k=await fetchKpi(true);const client=await pool.connect();try{await client.query('begin');for(const i of k.summary.rows){await client.query(`insert into institutions(id,name,district,type,active,source,updated_at) values($1,$2,$3,$4,true,'kpi',now()) on conflict(id) do update set name=excluded.name,district=excluded.district,type=excluded.type,active=true,source='kpi',updated_at=now()`,[i.id,i.name,i.district,i.type])}await client.query('commit')}catch(e){await client.query('rollback');throw e}finally{client.release()}return {count:k.summary.institutionsTotal}}
async function sourceReachable(url){const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),7000);try{const r=await fetch(url,{method:'GET',signal:ctl.signal,headers:{'user-agent':'Buxoro-SSB-Dashboard/2.0'}});return {online:r.status>=200&&r.status<500,status:r.status}}catch(e){return {online:false,status:null,error:e.name==='AbortError'?'timeout':e.message}}finally{clearTimeout(timer)}}
async function fetchOna(force=false){if(!force&&onaCache.value&&Date.now()-onaCache.at<60000)return onaCache.value;const sourceUrl=await getSetting('ona_source_url',DEFAULT_ONA_URL);const source=await sourceReachable(sourceUrl);const statsUrl=process.env.ONA_BOLA_STATS_URL||'';let stats=null,statsConnected=false,statsError=null;if(statsUrl){try{const headers={};if(process.env.ONA_BOLA_STATS_TOKEN)headers.authorization=`Bearer ${process.env.ONA_BOLA_STATS_TOKEN}`;const payload=await fetchJson(statsUrl,{headers},15000);stats=extractOnaStats(payload);statsConnected=true}catch(e){statsError=e.message}}const value={sourceUrl,source,statsConnected,statsError,stats};onaCache={at:Date.now(),value};return value}

async function scopedLocalStats(scope){
 const ids=scope===null?null:[...scope];
 if(ids&&ids.length===0)return {institutions:{total:0,qr_active:0},qr:{total:0,avg:0},appeals:{total:0,resolved:0,open:0},authority:{total:0}};
 const instSql=ids?'select count(*)::int total,count(*) filter(where active and qr_enabled)::int qr_active from institutions where id=any($1::text[])':'select count(*)::int total,count(*) filter(where active and qr_enabled)::int qr_active from institutions';
 const qrSql=ids?'select count(*)::int total,coalesce(round(avg(rating)::numeric,2),0)::float avg from qr_ratings where institution_id=any($1::text[])':'select count(*)::int total,coalesce(round(avg(rating)::numeric,2),0)::float avg from qr_ratings';
 const apSql=ids?`select count(*)::int total,count(*) filter(where status='resolved')::int resolved,count(*) filter(where status<>'resolved')::int open from appeals where institution_id=any($1::text[])`:`select count(*)::int total,count(*) filter(where status='resolved')::int resolved,count(*) filter(where status<>'resolved')::int open from appeals`;
 const auSql=ids?'select count(*)::int total from authority_scores where institution_id=any($1::text[])':'select count(*)::int total from authority_scores';
 const args=ids?[ids]:[];
 const [inst,qr,appeals,authority]=await Promise.all([pool.query(instSql,args),pool.query(qrSql,args),pool.query(apSql,args),pool.query(auSql,args)]);
 return {institutions:inst.rows[0],qr:qr.rows[0],appeals:appeals.rows[0],authority:authority.rows[0]};
}

app.disable('x-powered-by');
// Railway bitta proksi orqali ishlaydi: req.ip haqiqiy mijoz IP si bo'lishi uchun.
app.set('trust proxy',Number(process.env.TRUST_PROXY_HOPS||1));
app.use((req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','same-origin');res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'self'; frame-ancestors 'none'");next()});
app.use(express.json({limit:'1mb'}));
app.use(express.urlencoded({extended:false,limit:'1mb'}));
app.use(express.static(path.join(__dirname,'public'),{maxAge:process.env.NODE_ENV==='production'?'5m':0}));

app.get('/api/health',asyncRoute(async(req,res)=>{try{await pool.query('select 1');res.json({ok:true,db:true,service:'buxoro-ssb-dashboard'})}catch(e){res.status(503).json({ok:false,db:false})}}));
app.get('/api/ready',asyncRoute(async(req,res)=>{try{await pool.query('select 1');res.json({ok:true})}catch{res.status(503).json({ok:false})}}));
app.post('/api/login',asyncRoute(async(req,res)=>{
 if(!AUTH_SECRET)return res.status(503).json({error:'Autentifikatsiya sozlanmagan'});
 if(loginBlocked(req))return res.status(429).json({error:'Juda ko‘p urinish. 15 daqiqadan so‘ng qayta urinib ko‘ring'});
 const username=safeText(req.body.username,100),password=String(req.body.password||'').slice(0,1024);
 const user=await authenticateUser(pool,username,password);
 if(!user){loginFailed(req);await audit({session:{username:username||'unknown'}},'login_failed','session');return res.status(401).json({error:'Login yoki parol noto‘g‘ri'})}
 setSessionCookie(res,signSession(user.username,AUTH_SECRET));
 await audit({sessionUser:user},'login','session',user.id);
 res.json({ok:true,user:publicSessionUser(user)});
}));
app.get('/api/session',asyncRoute(async(req,res)=>{
 if(!AUTH_SECRET)return res.json({authenticated:false});
 const user=await sessionUser(pool,parseCookies(req).ssb_session,AUTH_SECRET);
 res.set('Cache-Control','no-store').json(user?{authenticated:true,user:publicSessionUser(user)}:{authenticated:false});
}));
app.post('/api/logout',(req,res)=>{clearSessionCookie(res);res.json({ok:true})});
app.use('/api',(req,res,next)=>{if(['/health','/ready','/login','/session','/logout'].includes(req.path))return next();return auth(req,res,next)});

require('./live-integration').mount(app,{pool,auth,secret:AUTH_SECRET,audit,resolveAccess});
// Rahbariyat 3D xaritasi: faqat `leadership` roli (private/rahbariyat). app.get('*') dan oldin turishi shart.
mountLeadershipMap(app,{resolveUser:async req=>AUTH_SECRET?sessionUser(pool,parseCookies(req).ssb_session,AUTH_SECRET):null});
mountAdminRbacRoutes(app,{pool,audit});
mountInstitutionReportRoutes(app,{pool,resolveAccess,audit});

app.get('/api/summary',asyncRoute(async(req,res)=>{
 const access=await resolveAccess(req);
 const onaPromise=canReadProvinceWide(req.sessionUser)?fetchOna():Promise.resolve({restricted:true,statsConnected:false,stats:null});
 const [local,ona,kpiResult]=await Promise.all([scopedLocalStats(access.scope),onaPromise,fetchKpi().catch(e=>({ok:false,error:e.message}))]);
 let kpi=kpiResult;
 if(kpiResult?.ok&&access.scope!==null){
   const rows=filterRowsByScope(kpiResult.summary.rows,access.scope,{idKeys:['id'],nameKeys:['name'],institutions:access.institutions});
   kpi={...kpiResult,summary:{...kpiResult.summary,rows,institutionsTotal:rows.length,evaluatedInstitutions:rows.filter(x=>Number(x.evaluations)>0).length,evaluationRecords:rows.reduce((n,x)=>n+Number(x.evaluations||0),0),scoreSum:+rows.reduce((n,x)=>n+Number(x.score||0),0).toFixed(1)}};
 }
 res.json({local,ona,kpi});
}));
app.get('/api/kpi/live',asyncRoute(async(req,res)=>{
 const k=await fetchKpi(req.query.refresh==='1');
 const access=await resolveAccess(req);
 if(access.scope===null)return res.json(k);
 const rows=filterRowsByScope(k.summary.rows,access.scope,{idKeys:['id'],nameKeys:['name'],institutions:access.institutions});
 res.json({...k,summary:{...k.summary,rows,institutionsTotal:rows.length,evaluatedInstitutions:rows.filter(x=>Number(x.evaluations)>0).length,evaluationRecords:rows.reduce((n,x)=>n+Number(x.evaluations||0),0),scoreSum:+rows.reduce((n,x)=>n+Number(x.score||0),0).toFixed(1)}});
}));
app.get('/api/ona-bola/status',asyncRoute(async(req,res)=>{if(!canReadProvinceWide(req.sessionUser))return res.status(403).json({error:'Viloyat kesimidagi ma’lumot uchun ruxsat yo‘q'});res.json(await fetchOna(req.query.refresh==='1'))}));
app.get('/api/institutions',asyncRoute(async(req,res)=>{const access=await resolveAccess(req);res.json(filterInstitutionsForUser(access.institutions,req.sessionUser))}));
app.post('/api/admin/sync-kpi-institutions',asyncRoute(async(req,res)=>{if(!requireAdmin(req,res))return;try{const out=await syncKpiInstitutions();await audit(req,'sync','kpi_institutions',out.count);res.json({ok:true,...out})}catch(e){res.status(502).json({error:'KPI muassasalari sinxronlanmadi'})}}));

app.get('/api/qr/stats',asyncRoute(async(req,res)=>{
 const {scope}=await resolveAccess(req);const ids=scope===null?null:[...scope];if(ids&&ids.length===0)return res.json({active_qr:0,ratings:0,average:0});
 const inst=await pool.query(ids?'select count(*)::int n from institutions where active and qr_enabled and id=any($1::text[])':'select count(*)::int n from institutions where active and qr_enabled',ids?[ids]:[]);
 const qr=await pool.query(ids?'select count(*)::int ratings,coalesce(round(avg(rating)::numeric,2),0)::float average from qr_ratings where institution_id=any($1::text[])':'select count(*)::int ratings,coalesce(round(avg(rating)::numeric,2),0)::float average from qr_ratings',ids?[ids]:[]);
 res.json({active_qr:inst.rows[0].n,...qr.rows[0]});
}));
app.get('/api/qr',asyncRoute(async(req,res)=>{const access=await resolveAccess(req);const ids=access.scope===null?null:[...access.scope];if(ids&&!ids.length)return res.json([]);const {rows}=await pool.query(`select q.id,q.institution_id,q.rating,q.comment,q.created_at,i.name institution_name,i.district from qr_ratings q join institutions i on i.id=q.institution_id ${ids?'where q.institution_id=any($1::text[])':''} order by q.created_at desc limit 200`,ids?[ids]:[]);res.json(filterRowsByScope(rows,access.scope,{idKeys:['institution_id'],nameKeys:['institution_name'],institutions:access.institutions}))}));
app.post('/api/qr',asyncRoute(async(req,res)=>{const institutionId=safeText(req.body.institutionId,100),rating=Number(req.body.rating),comment=safeText(req.body.comment,500);if(!institutionId||!Number.isInteger(rating)||rating<1||rating>5)return res.status(400).json({error:'Ma’lumot noto‘g‘ri'});const access=await resolveAccess(req);if(!canInstitutionMutation(req.sessionUser,access.scope,institutionId))return res.status(403).json({error:'Ruxsat yo‘q'});const exists=await pool.query('select 1 from institutions where id=$1 and active',[institutionId]);if(!exists.rowCount)return res.status(404).json({error:'Muassasa topilmadi'});const {rows}=await pool.query('insert into qr_ratings(institution_id,rating,comment) values($1,$2,$3) returning id',[institutionId,rating,comment]);await audit(req,'create','qr_rating',rows[0].id);res.json({ok:true,id:rows[0].id})}));

app.get('/api/appeals/stats',asyncRoute(async(req,res)=>{const {scope}=await resolveAccess(req);const ids=scope===null?null:[...scope];if(ids&&ids.length===0)return res.json({total:0,resolved:0,open:0});const {rows}=await pool.query(ids?`select count(*)::int total,count(*) filter(where status='resolved')::int resolved,count(*) filter(where status<>'resolved')::int open from appeals where institution_id=any($1::text[])`:`select count(*)::int total,count(*) filter(where status='resolved')::int resolved,count(*) filter(where status<>'resolved')::int open from appeals`,ids?[ids]:[]);res.json(rows[0])}));
app.get('/api/appeals',asyncRoute(async(req,res)=>{const access=await resolveAccess(req);const ids=access.scope===null?null:[...access.scope];if(ids&&!ids.length)return res.json([]);const {rows}=await pool.query(`select a.id,a.institution_id,a.text,a.status,a.created_at,a.resolved_at,i.name institution_name,i.district from appeals a join institutions i on i.id=a.institution_id ${ids?'where a.institution_id=any($1::text[])':''} order by a.created_at desc limit 300`,ids?[ids]:[]);res.json(filterRowsByScope(rows,access.scope,{idKeys:['institution_id'],nameKeys:['institution_name'],institutions:access.institutions}))}));
app.post('/api/appeals',asyncRoute(async(req,res)=>{const institutionId=safeText(req.body.institutionId,100),text=safeText(req.body.text,1500);if(!institutionId||!text)return res.status(400).json({error:'Ma’lumot yetarli emas'});const access=await resolveAccess(req);if(!canInstitutionMutation(req.sessionUser,access.scope,institutionId))return res.status(403).json({error:'Ruxsat yo‘q'});const exists=await pool.query('select 1 from institutions where id=$1 and active',[institutionId]);if(!exists.rowCount)return res.status(404).json({error:'Muassasa topilmadi'});const {rows}=await pool.query(`insert into appeals(institution_id,text,status) values($1,$2,'new') returning id`,[institutionId,text]);await audit(req,'create','appeal',rows[0].id);res.json({ok:true,id:rows[0].id})}));
function intParam(v){const n=Number(v);return Number.isSafeInteger(n)&&n>0?n:null}
app.post('/api/appeals/:id/resolve',asyncRoute(async(req,res)=>{if(!intParam(req.params.id))return res.status(400).json({error:'ID noto‘g‘ri'});const found=await pool.query('select institution_id from appeals where id=$1',[Number(req.params.id)]);if(!found.rowCount)return res.status(404).json({error:'Murojaat topilmadi'});const access=await resolveAccess(req);if(!canInstitutionMutation(req.sessionUser,access.scope,found.rows[0].institution_id))return res.status(403).json({error:'Ruxsat yo‘q'});const {rows}=await pool.query(`update appeals set status='resolved',resolved_at=now() where id=$1 returning id`,[Number(req.params.id)]);await audit(req,'resolve','appeal',rows[0].id);res.json({ok:true})}));

app.get('/api/authority',asyncRoute(async(req,res)=>{const access=await resolveAccess(req);const ids=access.scope===null?null:[...access.scope];if(ids&&!ids.length)return res.json([]);const {rows}=await pool.query(`select a.id,a.institution_id,a.score::float,a.note,a.file_name,a.created_at,i.name institution_name from authority_scores a join institutions i on i.id=a.institution_id ${ids?'where a.institution_id=any($1::text[])':''} order by a.created_at desc limit 200`,ids?[ids]:[]);res.json(filterRowsByScope(rows,access.scope,{idKeys:['institution_id'],nameKeys:['institution_name'],institutions:access.institutions}))}));
app.post('/api/authority',upload.single('file'),asyncRoute(async(req,res)=>{if(!requireAdmin(req,res))return;const institutionId=safeText(req.body.institutionId,100),score=Number(req.body.score),note=safeText(req.body.note,1000);if(!institutionId||!Number.isFinite(score)||score<0||score>40)return res.status(400).json({error:'Baho noto‘g‘ri'});const exists=await pool.query('select 1 from institutions where id=$1 and active',[institutionId]);if(!exists.rowCount)return res.status(404).json({error:'Muassasa topilmadi'});const f=req.file;const {rows}=await pool.query(`insert into authority_scores(institution_id,score,note,file_name,file_type,file_data) values($1,$2,$3,$4,$5,$6) returning id`,[institutionId,score,note,f?.originalname||null,f?.mimetype||null,f?.buffer||null]);await audit(req,'create','authority_score',rows[0].id);res.json({ok:true,id:rows[0].id})}));
app.get('/api/authority/:id/file',asyncRoute(async(req,res)=>{if(!intParam(req.params.id))return res.status(400).json({error:'ID noto‘g‘ri'});const {rows}=await pool.query('select institution_id,file_name,file_type,file_data from authority_scores where id=$1',[Number(req.params.id)]);const f=rows[0];if(!f?.file_data)return res.status(404).json({error:'Fayl topilmadi'});const access=await resolveAccess(req);if(!canAccessInstitution(access.scope,f.institution_id))return res.status(403).json({error:'Ruxsat yo‘q'});res.setHeader('Content-Type',f.file_type||'application/octet-stream');res.setHeader('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent(f.file_name||'file')}`);res.send(f.file_data)}));

app.get('/api/settings',asyncRoute(async(req,res)=>{const systemName=await getSetting('system_name','Buxoro viloyati Sog‘liqni saqlash dashboard');const kpiSourceUrl=await getSetting('kpi_source_url',DEFAULT_KPI_URL);const onaSourceUrl=await getSetting('ona_source_url',DEFAULT_ONA_URL);res.json({systemName,kpiSourceUrl,onaSourceUrl,onaStatsConfigured:Boolean(process.env.ONA_BOLA_STATS_URL)})}));
app.put('/api/settings',asyncRoute(async(req,res)=>{if(!requireAdmin(req,res))return;const systemName=safeText(req.body.systemName,200),kpi=safeText(req.body.kpiSourceUrl,500),ona=safeText(req.body.onaSourceUrl,500);if(systemName)await putSetting('system_name',systemName);if(/^https:\/\//.test(kpi))await putSetting('kpi_source_url',kpi);if(/^https:\/\//.test(ona))await putSetting('ona_source_url',ona);kpiCache={at:0,value:null,error:null};onaCache={at:0,value:null};await audit(req,'update','settings');res.json({ok:true})}));
app.get('/api/audit',asyncRoute(async(req,res)=>{if(!requireAdmin(req,res))return;const {rows}=await pool.query('select id,actor,action,entity,entity_id,created_at from audit_log order by created_at desc limit 200');res.json(rows)}));

app.get('/api/reports.xlsx',asyncRoute(async(req,res)=>{
 const wb=new ExcelJS.Workbook();wb.creator='Buxoro SSB Dashboard';wb.created=new Date();const access=await resolveAccess(req);const ids=access.scope===null?null:[...access.scope];
 const kpi=await fetchKpi().catch(()=>null);
 const qr=ids&&ids.length===0?{rows:[]}:await pool.query(ids?`select q.id,i.name muassasa,i.district hudud,q.rating baho,q.comment izoh,q.created_at sana from qr_ratings q join institutions i on i.id=q.institution_id where q.institution_id=any($1::text[]) order by q.created_at desc`:`select q.id,i.name muassasa,i.district hudud,q.rating baho,q.comment izoh,q.created_at sana from qr_ratings q join institutions i on i.id=q.institution_id order by q.created_at desc`,ids?[ids]:[]);
 const appeals=ids&&ids.length===0?{rows:[]}:await pool.query(ids?`select a.id,i.name muassasa,i.district hudud,a.text mazmun,a.status holat,a.created_at kelgan,a.resolved_at hal_qilingan from appeals a join institutions i on i.id=a.institution_id where a.institution_id=any($1::text[]) order by a.created_at desc`:`select a.id,i.name muassasa,i.district hudud,a.text mazmun,a.status holat,a.created_at kelgan,a.resolved_at hal_qilingan from appeals a join institutions i on i.id=a.institution_id order by a.created_at desc`,ids?[ids]:[]);
 function sheet(name,rows){const ws=wb.addWorksheet(name);if(!rows.length){ws.addRow(['Ma’lumot yo‘q']);return}ws.columns=Object.keys(rows[0]).map(k=>({header:k,key:k,width:Math.min(45,Math.max(14,k.length+4))}));rows.forEach(r=>ws.addRow(r));ws.getRow(1).font={bold:true};ws.views=[{state:'frozen',ySplit:1}]}
 if(kpi?.summary){const rows=access.scope===null?kpi.summary.rows:filterRowsByScope(kpi.summary.rows,access.scope,{idKeys:['id'],nameKeys:['name'],institutions:access.institutions});sheet('KPI',rows.map(x=>({muassasa:x.name,hudud:x.district,tur:x.type,yigilgan_ball:x.score,baholashlar:x.evaluations})))}
 sheet('QR',qr.rows);sheet('Murojaatlar',appeals.rows);
 res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="Buxoro_SSB_Hisobot_${new Date().toISOString().slice(0,10)}.xlsx"`);await wb.xlsx.write(res);res.end();
}));

app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));

(async()=>{try{await initDb();try{const out=await syncKpiInstitutions();console.log('KPI institutions synced',out.count)}catch(e){console.error('KPI sync warning:',e.message)}app.listen(PORT,'0.0.0.0',()=>console.log(`Buxoro SSB dashboard ${PORT}-portda ishga tushdi`))}catch(e){console.error('Startup failed:',e);process.exit(1)}})();
