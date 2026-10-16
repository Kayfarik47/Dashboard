const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const express=require('express');
const {mountLeadershipMap,canViewMap3d,resolveTarget,ROOT}=require('../leadership-map');

function startApp(users){
  const app=express();
  mountLeadershipMap(app,{resolveUser:async req=>{
    const tok=String(req.headers.cookie||'').match(/ssb_session=([^;]+)/)?.[1];
    if(tok==='boom')throw new Error('db down');
    return users[tok]||null;
  }});
  app.get('*',(req,res)=>res.status(200).send('SPA'));
  return new Promise(resolve=>{const srv=app.listen(0,'127.0.0.1',()=>resolve({srv,base:`http://127.0.0.1:${srv.address().port}`}))});
}
// fetch() "../" ni o'zi normallashtiradi, shuning uchun xom yo'lni node:http bilan yuboramiz
function get(base,url,tok){
  const u=new URL(base);
  return new Promise((resolve,reject)=>{
    const req=http.request({host:u.hostname,port:u.port,path:url,method:'GET',headers:tok?{cookie:'ssb_session='+tok}:{}},res=>{
      const chunks=[];res.on('data',c=>chunks.push(c));
      res.on('end',()=>{const body=Buffer.concat(chunks).toString('utf8');
        resolve({status:res.statusCode,headers:{get:k=>res.headers[String(k).toLowerCase()]??null},text:async()=>body})});
    });
    req.on('error',reject);req.end();
  });
}
const USERS={
  lead:{role:'leadership',username:'rahbar'},
  admin:{role:'admin',username:'admin'},
  ttb:{role:'ttb',username:'t'},
  op:{role:'op',username:'o'},
  inst:{role:'institution',username:'i'},
  shtb:{role:'shtb',username:'s'},
  oshp:{role:'oshp',username:'oo'},
  fresh:{role:'leadership',username:'new',must_change_password:true}
};

test('only the leadership role may view the 3D map',()=>{
  assert.equal(canViewMap3d({role:'leadership'}),true);
  for(const role of ['admin','ttb','shtb','op','oshp','institution','','x'])assert.equal(canViewMap3d({role}),false,role);
  assert.equal(canViewMap3d(null),false);
  assert.equal(canViewMap3d(undefined),false);
});

test('anonymous users are redirected to the login page, never served the map',async()=>{
  const {srv,base}=await startApp(USERS);
  try{
    for(const url of ['/rahbariyat/xarita3d','/rahbariyat/xarita3d.html','/rahbariyat/assets/geo3d.js','/rahbariyat/assets/xarita3d.js','/rahbariyat/assets/dash-view.js','/rahbariyat/assets/map3d-core.js','/rahbariyat/assets/xarita3d.css','/rahbariyat/','/rahbariyat/../server.js']){
      const r=await get(base,url);
      assert.equal(r.status,302,url);
      assert.equal(r.headers.get('location'),'/',url);
    }
  }finally{srv.close()}
});

test('a stale or invalid session cookie is treated as anonymous',async()=>{
  const {srv,base}=await startApp(USERS);
  try{const r=await get(base,'/rahbariyat/xarita3d','nonsense');assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/')}
  finally{srv.close()}
});

test('every non-leadership role gets 403 for the page and for all assets',async()=>{
  const {srv,base}=await startApp(USERS);
  try{
    for(const tok of ['admin','ttb','op','inst','shtb','oshp'])for(const url of ['/rahbariyat/xarita3d','/rahbariyat/assets/geo3d.js','/rahbariyat/assets/three.min.js','/rahbariyat/assets/dash-view.js','/rahbariyat/assets/map3d-core.js']){
      const r=await get(base,url,tok);
      assert.equal(r.status,403,tok+' '+url);
      const body=await r.text();
      assert.ok(!body.includes('BUXORO_GEO3D')&&!body.includes('<canvas'),'no content leaked to '+tok);
    }
  }finally{srv.close()}
});

test('leadership with a pending password change is sent to the password page',async()=>{
  const {srv,base}=await startApp(USERS);
  try{const r=await get(base,'/rahbariyat/xarita3d','fresh');assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/parol.html')}
  finally{srv.close()}
});

test('leadership gets the page and assets with private cache headers',async()=>{
  const {srv,base}=await startApp(USERS);
  try{
    const page=await get(base,'/rahbariyat/xarita3d','lead');
    assert.equal(page.status,200);
    assert.match(page.headers.get('content-type'),/text\/html/);
    assert.match(page.headers.get('cache-control'),/no-store/);
    assert.match(page.headers.get('x-robots-tag'),/noindex/);
    const html=await page.text();
    assert.match(html,/xarita3d\.js/);
    assert.equal((await get(base,'/rahbariyat/xarita3d.html','lead')).status,200);
    for(const [f,type] of [['xarita3d.js','javascript'],['dash-view.js','javascript'],['map3d-core.js','javascript'],['geo3d.js','javascript'],['three.min.js','javascript'],['xarita3d.css','css']]){
      const r=await get(base,'/rahbariyat/assets/'+f,'lead');
      assert.equal(r.status,200,f);
      assert.match(r.headers.get('content-type'),new RegExp(type),f);
      assert.match(r.headers.get('cache-control'),/private/,f);
      assert.ok((await r.text()).length>200,f);
    }
  }finally{srv.close()}
});

test('only whitelisted files are served: no traversal, no stray files',async()=>{
  const {srv,base}=await startApp(USERS);
  try{
    for(const url of [
      '/rahbariyat/assets/../../server.js','/rahbariyat/assets/%2e%2e/%2e%2e/server.js','/rahbariyat/assets/..%2f..%2fserver.js',
      '/rahbariyat/assets/nope.js','/rahbariyat/assets/','/rahbariyat/xarita3d/x','/rahbariyat/xarita3d.html/../../package.json','/rahbariyat/server.js','/rahbariyat/%00'
    ]){
      const r=await get(base,url,'lead');
      assert.ok([400,403,404].includes(r.status),url+' -> '+r.status);
      const body=await r.text();
      assert.ok(!body.includes('express')&&!body.includes('AUTH_SECRET'),'leak '+url);
    }
  }finally{srv.close()}
});

test('an auth backend failure fails closed with 503',async()=>{
  const {srv,base}=await startApp(USERS);
  try{const r=await get(base,'/rahbariyat/xarita3d','boom');assert.equal(r.status,503)}
  finally{srv.close()}
});

test('whitelist and files on disk agree',()=>{
  assert.equal(resolveTarget('/rahbariyat/xarita3d').page,true);
  assert.equal(resolveTarget('/rahbariyat/assets/geo3d.js').page,false);
  assert.equal(resolveTarget('/rahbariyat/assets/other.js'),null);
  assert.equal(resolveTarget('/rahbariyat/assets/../x.js'),null);
  for(const p of ['/rahbariyat/xarita3d','/rahbariyat/assets/xarita3d.css','/rahbariyat/assets/xarita3d.js','/rahbariyat/assets/dash-view.js','/rahbariyat/assets/map3d-core.js','/rahbariyat/assets/geo3d.js','/rahbariyat/assets/three.min.js']){
    const t=resolveTarget(p);assert.ok(t,p);assert.ok(fs.existsSync(t.file),t.file);assert.ok(t.file.startsWith(ROOT));
  }
});

test('the real server mounts the guarded route before the catch-all and the page honours the CSP',()=>{
  const server=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
  const mount=server.indexOf('mountLeadershipMap(app');
  const catchAll=server.indexOf("app.get('*',");
  assert.ok(mount>0&&catchAll>mount,'mount must precede catch-all');
  const html=fs.readFileSync(path.join(ROOT,'xarita3d.html'),'utf8');
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html),'no inline scripts');
  assert.ok(!/\son[a-z]+\s*=/i.test(html),'no inline event handlers');
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/i.test(html),'no external resources');
  for(const f of ['xarita3d.js','dash-view.js','map3d-core.js']){
    const js=fs.readFileSync(path.join(ROOT,'assets',f),'utf8');
    assert.ok(!/\beval\s*\(|new Function\s*\(/.test(js),f+': no eval');
    assert.ok(!/fetch\(\s*['"`]https?:/.test(js),f+': no cross-origin fetch');
    // muassasa nomlari tashqi manbadan keladi: matn faqat textContent/createTextNode orqali qo'yiladi
    assert.ok(!/\.(innerHTML|outerHTML)\b|insertAdjacentHTML|document\.write/.test(js),f+': no HTML string injection');
    assert.ok(!/\b(localStorage|sessionStorage|XMLHttpRequest|WebSocket|sendBeacon)\b/.test(js),f+': no storage or side channels');
  }
});

test('the dashboard only reads same-origin API endpoints (GET) and never writes',()=>{
  const js=fs.readFileSync(path.join(ROOT,'assets','xarita3d.js'),'utf8');
  const urls=[...js.matchAll(/\bapi\(\s*(['"`])([^'"`]*)\1/g)].map(m=>m[2]);
  assert.ok(urls.length>=6,'api() calls found: '+urls.length);
  for(const u of urls)assert.match(u,/^\/api\/(session|institutions|nazorat\/live|reports|ona-bola\/status|qr|appeals)(\?|$)/,u);
  assert.ok(!/method\s*:\s*['"`](POST|PUT|PATCH|DELETE)/i.test(js),'no write requests');
  const view=fs.readFileSync(path.join(ROOT,'assets','dash-view.js'),'utf8');
  assert.ok(!/\bfetch\s*\(/.test(view),'the view layer makes no network calls');
});

test('the nav link is hidden by default and only revealed for leadership',()=>{
  const nav=fs.readFileSync(path.join(__dirname,'..','public','role-nav.js'),'utf8');
  const index=fs.readFileSync(path.join(__dirname,'..','public','index.html'),'utf8');
  assert.match(index,/id="map3dNav"[^>]*\bhidden\b/);
  assert.match(nav,/role==='leadership'/);
  assert.ok(!/map3dNav[^;\n]*role==='admin'/.test(nav));
  // Dockerfile image ichiga nusxalanmaydi, shuning uchun bu tekshiruv faqat repo/CI da ishlaydi (build paytida o'tkazib yuboriladi)
  const dockerPath=path.join(__dirname,'..','Dockerfile');
  if(fs.existsSync(dockerPath)){
    const docker=fs.readFileSync(dockerPath,'utf8');
    assert.ok(docker.indexOf('COPY private ./private')>0&&docker.indexOf('COPY private ./private')<docker.indexOf('RUN npm test'),'private papka npm test dan oldin nusxalanishi kerak');
  }
});
