const {hashPassword,normalizeUsername}=require('./auth-core');

async function ensureRbacSchema(pool){
  await pool.query(`alter table institutions add column if not exists parent_id text`);
  await pool.query(`create index if not exists idx_institutions_parent on institutions(parent_id)`);
  await pool.query(`
    create table if not exists app_users(
      id bigserial primary key,
      username text not null unique,
      display_name text not null default '',
      role text not null check(role in ('admin','leadership','ttb','shtb','institution','op','oshp')),
      password_hash text not null,
      institution_id text references institutions(id) on delete set null,
      active boolean not null default true,
      blocked_at timestamptz,
      deleted_at timestamptz,
      must_change_password boolean not null default false,
      last_login_at timestamptz,
      failed_login_count integer not null default 0,
      created_by text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `);
  await pool.query(`create index if not exists idx_app_users_institution on app_users(institution_id)`);
  await pool.query(`create index if not exists idx_app_users_active on app_users(active,deleted_at,blocked_at)`);
  await pool.query(`
    create table if not exists institution_reports(
      id bigserial primary key,
      institution_id text not null references institutions(id) on delete cascade,
      period text not null check(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
      section text not null,
      payload jsonb not null default '{}'::jsonb,
      status text not null default 'draft' check(status in ('draft','submitted')),
      created_by text not null,
      updated_by text not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      submitted_at timestamptz,
      unique(institution_id,period,section)
    )
  `);
  await pool.query(`create index if not exists idx_reports_period_inst on institution_reports(period,institution_id)`);
}

async function ensureBootstrapAdmin(pool,{username,password}={}){
  const normalized=normalizeUsername(username);
  if(!normalized||!String(password||''))return;
  const existing=await pool.query('select id from app_users where username=$1 limit 1',[normalized]);
  if(existing.rowCount)return;
  const passwordHash=await hashPassword(password);
  await pool.query(`insert into app_users(username,display_name,role,password_hash,active,must_change_password,created_by)
                    values($1,$2,$3,$4,true,false,'bootstrap')`,[normalized,'Tizim administratori','admin',passwordHash]);
}

module.exports={ensureRbacSchema,ensureBootstrapAdmin};
