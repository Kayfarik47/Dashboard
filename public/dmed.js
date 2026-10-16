const dashboards=[
  {id:211,title:'DMED Dashboard 211',url:'https://bi.dmed.uz/superset/dashboard/211/?native_filters_key=DMTQe52lAog',note:'DMED Superset dashboard · OneID/JShShIR sessiyasi talab qilinishi mumkin.'},
  {id:112,title:'DMED Dashboard 112',url:'https://bi.dmed.uz/superset/dashboard/112/?native_filters_key=_vByOAPc9m0',note:'DMED Superset dashboard · OneID/JShShIR sessiyasi talab qilinishi mumkin.'},
  {id:98,title:'DMED Dashboard 98',url:'https://bi.dmed.uz/superset/dashboard/98/?native_filters_key=yaB3f_2w8as',note:'DMED Superset dashboard · OneID/JShShIR sessiyasi talab qilinishi mumkin.'},
  {id:115,title:'DMED Dashboard 115',url:'https://bi.dmed.uz/superset/dashboard/115/?native_filters_key=VnDhZ7hegFg',note:'DMED Superset dashboard · HTTPS varianti ishlatiladi.'},
  {id:136,title:'DMED Dashboard 136',url:'https://bi.dmed.uz/superset/dashboard/136/?native_filters_key=_TGanBop3gs',note:'DMED Superset dashboard · OneID/JShShIR sessiyasi talab qilinishi mumkin.'},
  {id:'ona-bola',title:'Ona-bola Registry',url:'https://ona-bola-registry.vercel.app/#/dashboard',note:'Ona va bola registrining dashboard sahifasi.'}
];
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cards=document.getElementById('cards');
const viewer=document.getElementById('viewer');
const frame=document.getElementById('frame');
const viewerTitle=document.getElementById('viewerTitle');
const viewerNote=document.getElementById('viewerNote');
const viewerExternal=document.getElementById('viewerExternal');

cards.innerHTML=dashboards.map(d=>`<article class="card">
  <span class="tag">${d.id==='ona-bola'?'ONA-BOLA':'DMED · '+d.id}</span>
  <h2>${esc(d.title)}</h2>
  <p>${esc(d.note)}</p>
  <div class="card-actions">
    <button class="btn primary" data-view="${esc(d.id)}">Ichida ko‘rish</button>
    <a class="btn" href="${esc(d.url)}" target="_blank" rel="noopener">Alohida ochish ↗</a>
  </div>
</article>`).join('');

function openViewer(id){
  const d=dashboards.find(x=>String(x.id)===String(id));
  if(!d)return;
  viewer.hidden=false;
  viewerTitle.textContent=d.title;
  viewerNote.textContent=d.note;
  viewerExternal.href=d.url;
  frame.src=d.url;
  viewer.scrollIntoView({behavior:'smooth',block:'start'});
}

document.addEventListener('click',e=>{
  const b=e.target.closest('[data-view]');
  if(b)openViewer(b.dataset.view);
});

document.getElementById('closeViewer').onclick=()=>{frame.src='about:blank';viewer.hidden=true};
document.getElementById('openAll').onclick=()=>{
  dashboards.filter(d=>d.id!=='ona-bola').forEach((d,i)=>setTimeout(()=>window.open(d.url,'_blank','noopener'),i*180));
};
