'use strict';
(async()=>{
  try{
    const r=await fetch('/api/session',{credentials:'same-origin'});
    if(!r.ok)return;
    const data=await r.json();
    if(!data?.authenticated||!data.user)return;
    const role=String(data.user.role||'');
    const cabinet=document.getElementById('cabinetNav');
    const admin=document.getElementById('adminNav');
    if(cabinet&&['admin','ttb','shtb','institution','op','oshp'].includes(role))cabinet.hidden=false;
    if(admin&&role==='admin')admin.hidden=false;
    const map3d=document.getElementById('map3dNav');
    if(map3d&&role==='leadership')map3d.hidden=false;
  }catch{}
})();
