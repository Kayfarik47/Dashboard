const crypto=require('crypto');
const {promisify}=require('util');
const scryptAsync=promisify(crypto.scrypt);

const ROLES=new Set(['admin','leadership','ttb','shtb','institution','op','oshp']);

function normalizeUsername(value){
  return String(value??'').replace(/[\u0000-\u001F\u007F]/g,' ').replace(/\s+/g,' ').trim().toLowerCase().slice(0,100);
}

async function hashPassword(password){
  const value=String(password??'');
  const salt=crypto.randomBytes(16);
  const derived=await scryptAsync(value,salt,64);
  return `scrypt$${salt.toString('base64url')}$${Buffer.from(derived).toString('base64url')}`;
}

async function verifyPassword(password,encodedHash){
  try{
    const [kind,saltText,hashText]=String(encodedHash||'').split('$');
    if(kind!=='scrypt'||!saltText||!hashText)return false;
    const salt=Buffer.from(saltText,'base64url');
    const expected=Buffer.from(hashText,'base64url');
    if(!salt.length||!expected.length)return false;
    const actual=Buffer.from(await scryptAsync(String(password??''),salt,expected.length));
    return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);
  }catch{return false}
}

function permissionsForRole(role){
  const r=String(role||'');
  if(r==='admin')return {canAdmin:true,canViewAll:true,canViewChildren:true,canWriteOwn:true,readOnly:false};
  if(r==='leadership')return {canAdmin:false,canViewAll:true,canViewChildren:true,canWriteOwn:false,readOnly:true};
  if(r==='ttb'||r==='shtb')return {canAdmin:false,canViewAll:false,canViewChildren:true,canWriteOwn:false,readOnly:true};
  if(r==='institution'||r==='op'||r==='oshp')return {canAdmin:false,canViewAll:false,canViewChildren:false,canWriteOwn:true,readOnly:false};
  return {canAdmin:false,canViewAll:false,canViewChildren:false,canWriteOwn:false,readOnly:true};
}

function isKnownRole(role){return ROLES.has(String(role||''))}

module.exports={normalizeUsername,hashPassword,verifyPassword,permissionsForRole,isKnownRole};
