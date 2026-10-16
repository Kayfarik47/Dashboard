'use strict';
/*
 * Rahbariyat 3D xaritasi uchun himoyalangan marshrutlar.
 * Fayllar public/ ichida emas (u yer autentifikatsiyasiz ochiq) — private/rahbariyat/ dan
 * faqat tizimga kirgan va roli `leadership` bo'lgan foydalanuvchiga beriladi.
 * Fayllar ro'yxati qat'iy (whitelist): papkadagi boshqa narsa hech qachon berilmaydi.
 */
const path=require('path');

const ROOT=path.join(__dirname,'private','rahbariyat');
const MAP_ROLES=new Set(['leadership']); // admin kerak bo'lsa: new Set(['leadership','admin'])

const PAGE_PATHS=new Set(['/rahbariyat/xarita3d','/rahbariyat/xarita3d.html']);
const ASSETS=new Map([
  ['xarita3d.css','text/css; charset=utf-8'],
  ['xarita3d.js','application/javascript; charset=utf-8'],
  ['map3d-core.js','application/javascript; charset=utf-8'],
  ['dash-view.js','application/javascript; charset=utf-8'],
  ['geo3d.js','application/javascript; charset=utf-8'],
  ['three.min.js','application/javascript; charset=utf-8']
]);

function canViewMap3d(user){
  return Boolean(user)&&MAP_ROLES.has(String(user.role||''));
}
const mustChange=u=>Boolean(u&&(u.must_change_password||u.mustChangePassword));

/** So'rov yo'lini (query'siz) tekshiradi; ruxsat etilgan fayl bo'lsa {file,type,page} qaytaradi. */
function resolveTarget(pathname){
  if(PAGE_PATHS.has(pathname))return {file:path.join(ROOT,'xarita3d.html'),type:'text/html; charset=utf-8',page:true};
  const m=/^\/rahbariyat\/assets\/([A-Za-z0-9._-]+)$/.exec(pathname);
  if(m&&ASSETS.has(m[1]))return {file:path.join(ROOT,'assets',m[1]),type:ASSETS.get(m[1]),page:false};
  return null;
}

/**
 * app.get('/rahbariyat/*') ni ulaydi. server.js dagi `app.get('*')` dan OLDIN chaqirilishi shart.
 * resolveUser(req) -> foydalanuvchi yoki null (rbac-auth.sessionUser orqali).
 */
function mountLeadershipMap(app,{resolveUser}){
  if(typeof resolveUser!=='function')throw new TypeError('resolveUser kerak');
  app.get(/^\/rahbariyat(\/.*)?$/,async(req,res)=>{
    res.set('X-Robots-Tag','noindex, nofollow');
    let user=null;
    try{user=await resolveUser(req)}
    catch(e){console.error('rahbariyat auth',e.message);return res.status(503).type('text/plain').send('Autentifikatsiya vaqtincha ishlamayapti')}
    if(!user)return res.redirect(302,'/');
    if(mustChange(user))return res.redirect(302,'/parol.html');
    if(!canViewMap3d(user))return res.status(403).type('text/plain; charset=utf-8').send('Bu sahifa faqat rahbariyat uchun');
    const target=resolveTarget(req.path);
    if(!target)return res.status(404).type('text/plain; charset=utf-8').send('Topilmadi');
    res.set('Cache-Control',target.page?'private, no-store':'private, max-age=3600');
    res.type(target.type);
    res.sendFile(target.file,{dotfiles:'deny',cacheControl:false,headers:{'Content-Type':target.type}},err=>{
      if(err&&!res.headersSent)res.status(err.status||500).type('text/plain').send('Fayl berilmadi');
    });
  });
}

module.exports={mountLeadershipMap,canViewMap3d,resolveTarget,ROOT,MAP_ROLES};
