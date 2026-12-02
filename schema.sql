-- Life Progress · esquema de Supabase
-- Ejecutalo completo en el SQL Editor de tu proyecto (una sola vez).
-- Requisito: Authentication > Providers > "Allow anonymous sign-ins" activado.

create extension if not exists pgcrypto;

-- Un perfil privado agrupa todos tus dispositivos. No guarda nombre, correo ni contraseña.
create table if not exists profiles (
  id uuid primary key default gen_random_uuid(),
  recovery_hash text not null,               -- SHA-256 de la clave de recuperación (la clave nunca se guarda)
  created_at timestamptz not null default now()
);

-- Cada dispositivo es un usuario anónimo de Supabase Auth vinculado a un perfil.
create table if not exists devices (
  user_id uuid primary key,
  profile_id uuid not null references profiles(id) on delete cascade,
  name text not null default 'Dispositivo',
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);

-- Códigos temporales de un solo uso para vincular otro dispositivo.
create table if not exists link_codes (
  code text primary key,
  profile_id uuid not null references profiles(id) on delete cascade,
  expires_at timestamptz not null,
  used boolean not null default false
);

-- Datos de la app, un registro por clave (goals:<id>, habits:<id>, log:<fecha>:<hábito>, etc.).
-- ts es la marca de tiempo del cliente en microsegundos; gana la escritura más reciente por clave.
create table if not exists records (
  profile_id uuid not null references profiles(id) on delete cascade,
  key text not null,
  value jsonb,
  deleted boolean not null default false,
  ts bigint not null,
  primary key (profile_id, key)
);
create index if not exists records_profile_ts on records (profile_id, ts);

-- Perfil del dispositivo actual (null si no está vinculado o fue desvinculado).
create or replace function my_profile() returns uuid
language sql security definer stable set search_path = public as $$
  select profile_id from devices where user_id = auth.uid() and not revoked
$$;

alter table profiles enable row level security;    -- sin políticas: solo accesible mediante funciones
alter table devices enable row level security;     -- idem
alter table link_codes enable row level security;  -- idem
alter table records enable row level security;

drop policy if exists records_select on records;
create policy records_select on records for select to authenticated
  using (profile_id = my_profile());                 -- las escrituras pasan solo por push_records()

create or replace function create_profile(p_name text, p_hash text) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  if my_profile() is not null then raise exception 'Este dispositivo ya está vinculado'; end if;
  insert into profiles(recovery_hash) values (p_hash) returning id into pid;
  insert into devices(user_id, profile_id, name) values (auth.uid(), pid, left(coalesce(p_name,'Dispositivo'),40))
    on conflict (user_id) do update set profile_id = excluded.profile_id, name = excluded.name, revoked = false;
  return pid;
end $$;

create or replace function create_link_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if my_profile() is null then raise exception 'Sin perfil'; end if;
  c := upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 10));
  insert into link_codes(code, profile_id, expires_at) values (c, my_profile(), now() + interval '10 minutes');
  return c;
end $$;

create or replace function redeem_link_code(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare r link_codes;
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  select * into r from link_codes where code = upper(trim(p_code)) and not used and expires_at > now() for update;
  if not found then raise exception 'Código inválido o vencido'; end if;
  update link_codes set used = true where code = r.code;
  insert into devices(user_id, profile_id, name) values (auth.uid(), r.profile_id, left(coalesce(p_name,'Dispositivo'),40))
    on conflict (user_id) do update set profile_id = excluded.profile_id, name = excluded.name, revoked = false;
  return r.profile_id;
end $$;

-- Escritura con resolución de conflictos: solo se reemplaza un registro si el nuevo ts es mayor.
create or replace function push_records(rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid := my_profile();
begin
  if pid is null then raise exception 'Sin acceso'; end if;
  insert into records(profile_id, key, value, deleted, ts)
  select pid, r->>'key', r->'value', coalesce((r->>'deleted')::boolean, false), (r->>'ts')::bigint
  from jsonb_array_elements(rows) r
  on conflict (profile_id, key) do update
    set value = excluded.value, deleted = excluded.deleted, ts = excluded.ts
    where records.ts < excluded.ts;
end $$;

create or replace function list_devices() returns table(user_id uuid, name text, revoked boolean, created_at timestamptz, is_me boolean)
language sql security definer stable set search_path = public as $$
  select d.user_id, d.name, d.revoked, d.created_at, d.user_id = auth.uid()
  from devices d where d.profile_id = my_profile() order by d.created_at
$$;

create or replace function revoke_device(p_user uuid) returns void
language sql security definer set search_path = public as $$
  update devices set revoked = true where user_id = p_user and profile_id = my_profile()
$$;

-- Recuperación: si perdés todos los dispositivos, la clave "idPerfil:clave" vuelve a vincular uno nuevo.
create or replace function recover_profile(p_profile uuid, p_hash text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  if not exists (select 1 from profiles where id = p_profile and recovery_hash = p_hash) then
    raise exception 'Clave de recuperación inválida';
  end if;
  insert into devices(user_id, profile_id, name) values (auth.uid(), p_profile, left(coalesce(p_name,'Dispositivo'),40))
    on conflict (user_id) do update set profile_id = excluded.profile_id, name = excluded.name, revoked = false;
  return p_profile;
end $$;

revoke all on all functions in schema public from public, anon;
grant execute on function my_profile(), create_profile(text,text), create_link_code(), redeem_link_code(text,text),
  push_records(jsonb), list_devices(), revoke_device(uuid), recover_profile(uuid,text,text) to authenticated;
