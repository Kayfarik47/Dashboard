'use strict';
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let users=[],institutions=[],session=null;
async function api(url,opt={}){const r=await fetch(url,{credentials:'same-origin',...opt,headers:{'content-type':'application/json',...(opt.headers||{})}});let d={};try{d=await r.json()}catch{}if(r.status===401){location.href='/';throw Error('LOGIN')}if(r.status===403)throw Error(d.error||'Ruxsat yo‘q');if(!r.ok)throw Error(d.error||'Xatolik');return d}
function toast(t){$('#toast').textContent=t;$('#toast').hidden=false;setTimeout(()=>$('#toast').hidden=true,2500)}
function roleLabel(r){return ({admin:'Administrator',leadership:'Rahbariyat',ttb:'TTB',shtb:'SHTB',institution:'Muassasa',op:'OP',oshp:'OShP'})[r]||r}
function status(u){if(u.blocked_at)return '<span class="badge bad">Bloklangan</span>';if(!u.active)return '<span class="badge bad">Nofaol</span>';return '<span class="badge good">Faol</span>'}
function render(){const q=$('#search').value.trim().toLowerCase();const rows=users.filter(u=>!q||[u.username,u.display_name,u.institution_name,u.role].some(v=>String(v||'').toLowerCase().includes(q)));$('#usersBody').innerHTML=rows.map(u=>`<tr><td><b>${esc(u.username)}</b></td><td>${esc(u.display_name||'')}</td><td>${esc(roleLabel(u.role))}</td><td>${esc(u.institution_name||'—')}</td><td>${status(u)}</td><td>${u.last_login_at?new Date(u.last_login_at).toLocaleString('uz-UZ'):'—'}</td><td><div class="row-actions"><button data-a="edit" data-id="${u.id}">Tahrir</button><button data-a="${u.blocked_at?'unblock':'block'}" data-id="${u.id}">${u.blocked_at?'Ochish':'Bloklash'}</button><button data-a="reset" data-id="${u.id}">Parol</button><button data-a="delete" data-id="${u.id}">O‘chirish</button></div></td></tr>`).join('');$('#totalUsers').textContent=users.length;$('#activeUsers').textContent=users.filter(u=>u.active&&!u.blocked_at).length;$('#blockedUsers').textContent=users.filter(u=>u.blocked_at).length;$('#totalInst').textContent=institutions.length;document.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>action(b.dataset.a,Number(b.dataset.id)))}
function isParentType(i){return ['TTB','SHTB'].includes(String(i?.type||'').toUpperCase())}
function syncSelectedParent(){const id=$('#childInst').value;$('#parentInst').value=institutions.find(i=>String(i.id)===id)?.parent_id||''}
function fillInstitutionSelects(){
 const previous=$('#childInst').value;
 const allOpts='<option value="">— Tanlanmagan —</option>'+institutions.map(i=>`<option value="${esc(i.id)}">${esc(i.name)} · ${esc(i.district||'')} · ${esc(i.type||'')}</option>`).join('');
 const parentOpts='<option value="">— Bog‘lanmagan —</option>'+institutions.filter(isParentType).map(i=>`<option value="${esc(i.id)}">${esc(i.name)} · ${esc(i.district||'')}</option>`).join('');
 $('#userForm select[name=institutionId]').innerHTML=allOpts;
 $('#childInst').innerHTML=institutions.map(i=>`<option value="${esc(i.id)}">${esc(i.name)} · ${esc(i.type||'')}</option>`).join('');
 $('#parentInst').innerHTML=parentOpts;
 $('#newParentInst').innerHTML=parentOpts;
 if(previous&&institutions.some(i=>String(i.id)===previous))$('#childInst').value=previous;
 syncSelectedParent();
}
async function load(){[users,institutions]=await Promise.all([api('/api/admin/users'),api('/api/institutions')]);fillInstitutionSelects();render()}
function openNew(){const f=$('#userForm');f.reset();f.id.value='';f.username.disabled=false;$('#passwordRow').hidden=false;f.password.required=true;$('#dialogTitle').textContent='Foydalanuvchi yaratish';$('#userDialog').showModal()}
function openEdit(u){const f=$('#userForm');f.id.value=u.id;f.username.value=u.username;f.username.disabled=true;f.displayName.value=u.display_name||'';f.role.value=u.role;f.institutionId.value=u.institution_id||'';$('#passwordRow').hidden=true;f.password.required=false;$('#dialogTitle').textContent='Foydalanuvchini tahrirlash';$('#userDialog').showModal()}
async function action(a,id){const u=users.find(x=>Number(x.id)===id);try{if(a==='edit')return openEdit(u);if(a==='block')await api(`/api/admin/users/${id}/block`,{method:'POST',body:'{}'});if(a==='unblock')await api(`/api/admin/users/${id}/unblock`,{method:'POST',body:'{}'});if(a==='reset'){const p=prompt('Yangi vaqtinchalik parol (kamida 8 belgi):');if(!p)return;const out=await api(`/api/admin/users/${id}/reset-password`,{method:'POST',body:JSON.stringify({password:p})});alert('Vaqtinchalik parol: '+out.temporaryPassword)}if(a==='delete'){if(!confirm(`${u.username} foydalanuvchisini o‘chirasizmi?`))return;await api(`/api/admin/users/${id}`,{method:'DELETE'})}toast('Saqlandi');await load()}catch(e){toast(e.message)}}
$('#userForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;const fd=Object.fromEntries(new FormData(f));try{if(fd.id){await api(`/api/admin/users/${fd.id}`,{method:'PUT',body:JSON.stringify({displayName:fd.displayName,role:fd.role,institutionId:fd.institutionId||null})})}else{await api('/api/admin/users',{method:'POST',body:JSON.stringify({username:fd.username,displayName:fd.displayName,role:fd.role,institutionId:fd.institutionId||null,password:fd.password})})}$('#userDialog').close();toast('Saqlandi');await load()}catch(err){toast(err.message)}};
$('#institutionForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;const fd=Object.fromEntries(new FormData(f));try{await api('/api/admin/institutions',{method:'POST',body:JSON.stringify({name:fd.name,district:fd.district,type:fd.type,parentId:fd.parentId||null})});f.reset();toast('Muassasa reyestrga qo‘shildi');await load()}catch(err){toast(err.message)}};
$('#newUser').onclick=openNew;
$('#cancelDialog').onclick=()=>$('#userDialog').close();
$('#search').oninput=render;
$('#childInst').onchange=syncSelectedParent;
$('#saveParent').onclick=async()=>{try{const id=$('#childInst').value;if(!id)return;await api(`/api/admin/institutions/${encodeURIComponent(id)}/parent`,{method:'PUT',body:JSON.stringify({parentId:$('#parentInst').value||null})});toast('Bog‘lanish saqlandi');await load()}catch(e){toast(e.message)}};
$('#deleteInst').onclick=async()=>{const id=$('#childInst').value;const inst=institutions.find(i=>String(i.id)===id);if(!inst)return;if(!confirm(`${inst.name} muassasasini o‘chirasizmi? Faol login yoki quyi muassasa biriktirilgan bo‘lsa tizim bunga ruxsat bermaydi.`))return;try{await api(`/api/admin/institutions/${encodeURIComponent(id)}`,{method:'DELETE'});toast('Muassasa o‘chirildi');await load()}catch(e){toast(e.message)}};
$('#logout').onclick=async()=>{await api('/api/logout',{method:'POST',body:'{}'});location.href='/'};
(async()=>{try{const s=await api('/api/session');if(!s.authenticated){location.href='/';return}session=s.user;if(session.mustChangePassword){location.href='/parol.html';return}if(session.role!=='admin'){throw Error('Bu sahifa faqat administrator uchun')}$('#who').textContent=`${session.displayName||session.username} · ${session.roleLabel}`;$('#app').hidden=false;await load()}catch(e){$('#fatal').textContent=e.message;$('#fatal').hidden=false}})();
