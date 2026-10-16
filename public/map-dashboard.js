
'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>v===null||v===undefined||v===''?'—':Number(v).toLocaleString('uz-UZ',{maximumFractionDigits:1});
const monthNow=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit'}).formatToParts(new Date());return p.find(x=>x.type==='year').value+'-'+p.find(x=>x.type==='month').value};
const S={data:null,month:monthNow(),district:'',query:'',selected:null};
function norm(s){return String(s||'').toLowerCase().replace(/[‘’ʻʼ`]/g,"'").replace(/[^a-z0-9а-яёўқғҳ' ]/gi,' ').replace(/\s+/g,' ').trim()}
function sameName(a,b){return norm(a)===norm(b)}
function districtMatch(rowDistrict,key){const a=norm(rowDistrict),b=norm(key);if(a===b)return true;if(b==='buxoro tumani')return a==='buxoro tumani';if(b==='kogon tumani')return a==='kogon tumani';if(b==='buxoro shahri')return a==='buxoro shahri'||a==='buxoro shahar';if(b==='kogon shahri')return a==='kogon shahri'||a==='kogon shahar';return a===b||a===b+' tumani'||a.replace(/ tumani$/,'')===b.replace(/ tumani$/,'')}
async function api(url,opt={}){const r=await fetch(url,{credentials:'same-origin',...opt,headers:{'content-type':'application/json',...(opt.headers||{})}});let d={};try{d=await r.json()}catch{}if(r.status===401)throw Error('LOGIN');if(!r.ok)throw Error(d.error||'Ma’lumot olinmadi');return d}
function showLogin(){
 $('#login').hidden=false;$('#shell').hidden=true;
 $('#loginForm').onsubmit=async e=>{e.preventDefault();$('#loginError').textContent='';const b=e.target.querySelector('button');b.disabled=true;try{const out=await api('/api/login',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});if(out.user?.mustChangePassword){location.href='/parol.html';return}await boot()}catch(err){$('#loginError').textContent=err.message==='LOGIN'?'Login yoki parol noto‘g‘ri':err.message}finally{b.disabled=false}};
}
async function load(){S.data=await api('/api/nazorat/live?month='+encodeURIComponent(S.month));render()}
function allKpi(){return S.data?.kpi?.rows||[]}
function allQr(){return S.data?.qr?.rows||[]}
function allAppeals(){return S.data?.appeals?.rows||[]}
function rowsForDistrict(key){return allKpi().filter(r=>districtMatch(r.district,key)).filter(r=>!S.query||norm(r.name).includes(norm(S.query)))}
function statsForDistrict(key){const k=rowsForDistrict(key),evaluated=k.filter(r=>r.score!==null&&r.score!==undefined),qr=allQr().filter(r=>districtMatch(r.district,key));return {count:k.length,avg:evaluated.length?evaluated.reduce((s,r)=>s+Number(r.score||0),0)/evaluated.length:null,qr:qr.reduce((s,r)=>s+Number(r.count||0),0)}}
function mapClass(avg){return avg===null?'none':avg<65?'bad':avg<80?'warn':'good'}
function renderMap(){const root=$('#mapSvg');root.innerHTML='';const ns='http://www.w3.org/2000/svg';for(const item of window.BUKHARA_MAP.items){const p=document.createElementNS(ns,'path');const st=statsForDistrict(item.key);p.setAttribute('d',item.d);p.setAttribute('class','district '+mapClass(st.avg)+(S.district===item.key?' selected':''));p.dataset.key=item.key;p.setAttribute('tabindex','0');p.setAttribute('role','button');p.setAttribute('aria-label',`${item.name}: ${st.count} muassasa`);const t=document.createElementNS(ns,'title');t.textContent=`${item.name} · ${st.count} muassasa · KPI ${st.avg===null?'—':fmt(st.avg)}`;p.appendChild(t);p.addEventListener('click',()=>selectDistrict(item.key));p.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectDistrict(item.key)}});root.appendChild(p)}
}
function selectDistrict(key){S.district=key;S.selected=null;render()}
function selectedRows(){return S.district?rowsForDistrict(S.district):allKpi().filter(r=>!S.query||norm(r.name).includes(norm(S.query)))}
function institutionDetail(r){const qr=allQr().find(x=>sameName(x.name,r.name));const ap=allAppeals().find(x=>sameName(x.name,r.name));const parts=r.parts||{};return `<div class="detail-head"><div><span class="eyebrow">${esc(r.district||'')}</span><h2>${esc(r.name)}</h2><p>${esc(r.type||'Turi ko‘rsatilmagan')}</p></div><span class="score-pill ${mapClass(r.score)}">${r.score===null?'Baholanmagan':fmt(r.score)+'/100'}</span></div>
<div class="metric-grid">
<div><span>Ijro intizomi</span><b>${parts.ijro==null?'N/A':fmt(parts.ijro)}</b></div>
<div><span>Birlamchi yordam</span><b>${parts.birlamchi==null?'N/A':fmt(parts.birlamchi)}</b></div>
<div><span>Statsionar</span><b>${parts.statsionar==null?'N/A':fmt(parts.statsionar)}</b></div>
<div><span>Raqamlashtirish</span><b>${parts['raqam']==null?'N/A':fmt(parts['raqam'])}</b></div>
<div><span>Moliya</span><b>${parts.moliya==null?'N/A':fmt(parts.moliya)}</b></div>
<div><span>Baholashlar</span><b>${fmt(r.evaluations)}</b></div>
</div>
<div class="detail-section"><h3>QR baholash</h3>${qr?`<div class="detail-line"><span>Baholashlar</span><b>${fmt(qr.count)}</b></div><div class="detail-line"><span>O‘rtacha</span><b>${fmt(qr.average)} / 5</b></div><div class="detail-line"><span>Shikoyatlar</span><b>${fmt(qr.complaints)}</b></div>`:'<p class="muted">QR manbasida aynan shu nom bilan mos yozuv topilmadi.</p>'}</div>
<div class="detail-section"><h3>Murojaatlar</h3>${ap?`<div class="detail-line"><span>Jami</span><b>${fmt(ap.total)}</b></div><div class="detail-line"><span>Hal qilingan</span><b>${fmt(ap.resolved)}</b></div><div class="detail-line"><span>Jarayonda</span><b>${fmt(ap.in_progress)}</b></div><div class="detail-line"><span>48+ soat</span><b>${fmt(ap.overdue48)}</b></div>`:'<p class="muted">Murojaatlar manbasida aynan shu nom bilan mos yozuv topilmadi.</p>'}</div>
<div class="detail-actions"><a href="/nazorat.html" class="btn">To‘liq nazorat paneli</a><a href="/dmed.html" class="btn primary">DMED / Ona-bola</a></div>`}
function renderSide(){const list=selectedRows();$('#districtTitle').textContent=S.district||'Barcha hududlar';$('#districtCount').textContent=`${list.length} ta muassasa`;const wrap=$('#institutionList');wrap.innerHTML=list.length?list.map((r,i)=>`<button class="inst ${S.selected&&sameName(S.selected.name,r.name)?'active':''}" data-i="${i}"><span><b>${esc(r.name)}</b><small>${esc(r.type||'')} · ${esc(r.district||'')}</small></span><strong>${r.score===null?'—':fmt(r.score)}</strong></button>`).join(''):'<div class="empty">Bu tanlov bo‘yicha muassasa topilmadi.</div>';$$('.inst').forEach((b,i)=>b.onclick=()=>{S.selected=list[i];renderSide()});$('#detail').innerHTML=S.selected?institutionDetail(S.selected):'<div class="detail-placeholder"><div class="pin">+</div><h3>Muassasani tanlang</h3><p>Xaritadan hududni, so‘ng ro‘yxatdan muassasani tanlang. KPI, QR va murojaat ma’lumotlari shu yerda chiqadi.</p></div>'}
function renderCards(){const k=allKpi(),ev=k.filter(r=>r.score!==null),q=allQr(),a=allAppeals();$('#cards').innerHTML=`<div class="stat"><span>Muassasalar</span><b>${fmt(k.length)}</b><small>KPI reyestri</small></div><div class="stat"><span>O‘rtacha KPI</span><b>${ev.length?fmt(ev.reduce((s,r)=>s+Number(r.score||0),0)/ev.length):'—'}</b><small>/100</small></div><div class="stat"><span>QR baholashlar</span><b>${fmt(q.reduce((s,r)=>s+Number(r.count||0),0))}</b><small>tanlangan oy</small></div><div class="stat"><span>Murojaatlar</span><b>${fmt(a.reduce((s,r)=>s+Number(r.total||0),0))}</b><small>tanlangan oy</small></div>`}
function renderLegend(){const box=$('#districtLegend');box.innerHTML=window.BUKHARA_MAP.items.filter((x,i,a)=>a.findIndex(y=>y.key===x.key)===i).map(x=>{const s=statsForDistrict(x.key);return `<button data-d="${esc(x.key)}"><span class="dot ${mapClass(s.avg)}"></span><span>${esc(x.key)}</span><b>${s.count}</b></button>`}).join('');$$('#districtLegend button').forEach(b=>b.onclick=()=>selectDistrict(b.dataset.d))}
function render(){renderCards();renderMap();renderLegend();renderSide();$('#periodLabel').textContent=S.month;$('#refreshTime').textContent=new Date().toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tashkent'})}
async function boot(){try{const ses=await api('/api/session');if(!ses.authenticated)return showLogin();if(ses.user?.mustChangePassword){location.href='/parol.html';return}$('#login').hidden=true;$('#shell').hidden=false;$('#month').value=S.month;await load()}catch(e){if(e.message==='LOGIN')return showLogin();$('#fatal').textContent=e.message;$('#fatal').hidden=false}}
$('#month').addEventListener('change',async e=>{S.month=e.target.value;S.selected=null;await load()});
$('#search').addEventListener('input',e=>{S.query=e.target.value;S.selected=null;render()});
$('#reset').addEventListener('click',()=>{S.district='';S.query='';S.selected=null;$('#search').value='';render()});
$('#refresh').addEventListener('click',load);
$('#logout').addEventListener('click',async()=>{try{await api('/api/logout',{method:'POST',body:'{}'})}catch{}showLogin()});
boot();
