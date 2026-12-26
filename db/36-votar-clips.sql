-- ============================================================
-- JAM PORTAL — votar los clips para redes
-- ------------------------------------------------------------
-- De todos los clips de una jam, la IA arma una selección para
-- redes (`clip_redes`): pedacitos cortados, a veces de dos videos.
-- Cada persona tiene 10 votos por jam. El tope lo pone la base.
--
-- El resto de los clips se marcan como favoritos, sin límite, y se
-- pueden proponer para redes.
--
-- Para saber quién votó qué, el link de Clips ahora pide entrar con
-- una cuenta. Quien lo abre queda anotado en `clip_visita`, y con eso
-- ve los clips de ESA jam mientras el link siga vivo. No pasa a ser
-- miembro: el resto de la app le sigue cerrada.
--
-- Quién votó o propuso lo ve solo la banda. El mail sale del JWT.
--
-- Es idempotente. Necesita db/33, db/34 y db/35.
--
--   node scripts/correr-sql.js db/36-votar-clips.sql
-- ============================================================

create table if not exists clip_redes (
  id     text primary key,
  jam_id text not null references jam (id) on delete cascade,
  orden  integer not null default 0,
  quien  text not null default '',       -- lo que va de título: quién se ve
  tema   text not null default '',
  texto  text not null default '',       -- qué pasa
  tramo  text not null default '',       -- «0:12 a 0:28»
  clips  text[] not null default '{}',   -- de qué videos sale (clip.id)
  video  text not null,                  -- caminos adentro del bucket `clips`
  foto   text not null default '',
  creado timestamptz not null default now()
);
create index if not exists clip_redes_por_jam on clip_redes (jam_id, orden);

create table if not exists clip_voto (
  redes_id text not null references clip_redes (id) on delete cascade,
  quien    text not null,
  nombre   text not null default '',
  creado   timestamptz not null default now(),
  primary key (redes_id, quien)
);

create table if not exists clip_propuesto (
  clip_id text not null references clip (id) on delete cascade,
  quien   text not null,
  nombre  text not null default '',
  creado  timestamptz not null default now(),
  primary key (clip_id, quien)
);

create table if not exists clip_visita (
  jam_id text not null references jam (id) on delete cascade,
  quien  text not null,
  token  text not null,                  -- con qué link entró: si lo cortan, deja de servir
  creado timestamptz not null default now(),
  primary key (jam_id, quien)
);

-- A estas tablas se llega por las funciones de abajo. La banda, además,
-- lee quién propuso cada clip junto con la lista.
do $do$
declare t text;
begin
  foreach t in array array['clip_redes', 'clip_voto', 'clip_propuesto', 'clip_visita'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on %I to service_role', t);
  end loop;
end $do$;
drop policy if exists "solo la banda" on clip_propuesto;
create policy "solo la banda" on clip_propuesto for select to authenticated using (es_miembro());
grant select on clip_propuesto to authenticated;

-- ── quién es ────────────────────────────────────────────────
-- Se entra con cuenta de Supabase o con Google por Auth0. La base acepta
-- cualquier token de ese Auth0, así que acá se pide lo que solo tienen los
-- de jamportal: `role` (lo pone una Action de Auth0) y el mail verificado.
-- Los tokens de Supabase no traen `email_verified` arriba de todo.
create or replace function mi_email() returns text
language sql stable set search_path = public, pg_temp as $fn$
  select case when auth.jwt() ->> 'role' = 'authenticated'
               and coalesce(auth.jwt() ->> 'email_verified', 'true') = 'true'
              then lower(coalesce(auth.jwt() ->> 'email', '')) else '' end
$fn$;

create or replace function es_miembro() returns boolean
language sql stable security definer set search_path = public, pg_temp as $fn$
  select exists (select 1 from miembro m where lower(m.email) = mi_email() and mi_email() <> '')
$fn$;

create or replace function soy_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $fn$
  select exists (select 1 from miembro m where lower(m.email) = mi_email() and mi_email() <> '' and m.admin)
$fn$;

create or replace function yo_mail() returns text
language plpgsql stable set search_path = public, pg_temp as $fn$
declare m text := mi_email();
begin
  if m = '' then raise exception 'Hay que entrar con una cuenta' using errcode = 'PT401'; end if;
  return m;
end
$fn$;

create or replace function yo_nombre() returns text
language sql stable set search_path = public, pg_temp as $fn$
  select left(coalesce(auth.jwt() ->> 'name',
                       auth.jwt() -> 'user_metadata' ->> 'full_name',
                       auth.jwt() -> 'user_metadata' ->> 'name', ''), 80)
$fn$;

create or replace function puede_ver_clips(p_jam text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $fn$
  select es_miembro() or exists (
    select 1 from clip_visita v join jam j on j.id = v.jam_id
     where v.jam_id = p_jam and v.token = j.token_clips
       and v.quien = mi_email())
$fn$;

-- Los videos cortados y las fotos: también para quien entró con el link.
-- El camino empieza con el id de la jam.
drop policy if exists "clips: solo la banda" on storage.objects;
drop policy if exists "clips: quien ve la jam" on storage.objects;
create policy "clips: quien ve la jam" on storage.objects for select
  to authenticated using (bucket_id = 'clips' and public.puede_ver_clips(split_part(name, '/', 1)));

-- ── la selección y los votos ────────────────────────────────
-- `votaron` va solo para la banda.
create or replace function clips_para_redes(p_jam text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $fn$
declare
  yo text := yo_mail();
  banda boolean := es_miembro();
begin
  if not puede_ver_clips(p_jam) then
    raise exception 'No podés ver estos clips' using errcode = 'PT403';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', r.id, 'quien', r.quien, 'tema', r.tema, 'texto', r.texto, 'tramo', r.tramo,
        'clips', r.clips, 'video', r.video, 'foto', r.foto,
        'mio', exists (select 1 from clip_voto v where v.redes_id = r.id and v.quien = yo))
      || case when banda then jsonb_build_object('votaron', coalesce((
           select jsonb_agg(jsonb_build_object('mail', v.quien, 'nombre', v.nombre) order by v.creado)
             from clip_voto v where v.redes_id = r.id), '[]'::jsonb)) else '{}'::jsonb end
      order by r.orden)
    from clip_redes r where r.jam_id = p_jam), '[]'::jsonb);
end
$fn$;

-- Devuelve cuántos votos lleva puestos en esa jam.
create or replace function votar_clip(p_id text, p_si boolean) returns integer
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  yo text := yo_mail();
  j  text;
  n  integer;
begin
  select jam_id into j from clip_redes where id = p_id;
  if j is null or not puede_ver_clips(j) then
    raise exception 'Ese clip ya no está' using errcode = 'PT404';
  end if;
  -- De a uno por persona y jam: dos pestañas a la vez no pasan de 10.
  perform pg_advisory_xact_lock(hashtextextended('voto:' || j || ':' || yo, 0));
  if p_si then
    select count(*) into n from clip_voto v join clip_redes r on r.id = v.redes_id
     where r.jam_id = j and v.quien = yo and v.redes_id <> p_id;
    if n >= 10 then
      raise exception 'Ya usaste tus 10 votos' using errcode = 'PT400';
    end if;
    insert into clip_voto (redes_id, quien, nombre) values (p_id, yo, yo_nombre()) on conflict do nothing;
  else
    delete from clip_voto where redes_id = p_id and quien = yo;
  end if;
  select count(*) into n from clip_voto v join clip_redes r on r.id = v.redes_id
   where r.jam_id = j and v.quien = yo;
  return n;
end
$fn$;

-- ── todos los clips: favoritos y propuestas ─────────────────
create or replace function marcar_favorito(p_id text, p_si boolean) returns integer
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare yo text := yo_mail();
begin
  if not coalesce(puede_ver_clips((select jam_id from clip where id = p_id)), false) then
    raise exception 'No podés marcar ese clip' using errcode = 'PT403';
  end if;
  return poner_favorito(p_id, yo, p_si);
end
$fn$;

-- Devuelve cuántos lo proponen.
create or replace function proponer_clip(p_id text, p_si boolean) returns integer
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  yo text := yo_mail();
begin
  if not coalesce(puede_ver_clips((select jam_id from clip where id = p_id)), false) then
    raise exception 'No podés proponer ese clip' using errcode = 'PT403';
  end if;
  if p_si then
    insert into clip_propuesto (clip_id, quien, nombre) values (p_id, yo, yo_nombre()) on conflict do nothing;
  else
    delete from clip_propuesto where clip_id = p_id and quien = yo;
  end if;
  return (select count(*) from clip_propuesto where clip_id = p_id);
end
$fn$;

-- ── el link: ahora con cuenta ───────────────────────────────
drop function if exists marcar_favorito_publico(text, text, uuid, boolean);

create or replace function clip_publico(c clip) returns jsonb
language sql stable set search_path = public, pg_temp as $fn$
  select ficha_de_clip(c) || jsonb_build_object(
    'id', c.id, 'archivo', c.archivo, 'orden', c.orden, 'favoritos', c.favoritos, 'revisado_en', c.revisado_en,
    'mio', exists (select 1 from clip_favorito f where f.clip_id = c.id and f.quien = mi_email()),
    'propuestas', (select count(*) from clip_propuesto p where p.clip_id = c.id),
    'propuse', exists (select 1 from clip_propuesto p where p.clip_id = c.id and p.quien = mi_email()))
$fn$;

-- Lo mismo que antes, más anotar a quien entra. null si el link no sirve.
create or replace function clips_del_link(t text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  yo text := yo_mail();
  j  text;
begin
  select id into j from jam where token_clips = t and t <> '';
  if j is null then return null; end if;
  insert into clip_visita (jam_id, quien, token) values (j, yo, t)
    on conflict (jam_id, quien) do update set token = excluded.token;
  return clips_publicos(t) || jsonb_build_object('jam_id', j);
end
$fn$;

create or replace function corregir_clip_publico(t text, p_id text, p_cambios jsonb, p_visto timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  yo text := yo_mail();
  v clip;
  f jsonb := '{}';
  cantan text[];
begin
  select c.* into v from clip c join jam j on j.id = c.jam_id
   where c.id = p_id and j.token_clips = t and t <> '';
  if not found then
    raise exception 'Este link no sirve o fue revocado' using errcode = 'PT403';
  end if;

  if p_cambios ? 'tema' then
    if length(coalesce(p_cambios ->> 'tema', '')) > 150 then
      raise exception 'Ese nombre de canción es muy largo' using errcode = 'PT400';
    end if;
    f := f || jsonb_build_object('tema', coalesce(p_cambios ->> 'tema', ''));
  end if;

  -- Quién canta va siempre entero: el principal, los demás y qué tan seguro.
  if p_cambios ? 'canta' then
    if jsonb_typeof(p_cambios -> 'tambien') is distinct from 'array' then
      raise exception 'Falta quiénes más cantan' using errcode = 'PT400';
    end if;
    cantan := array(select btrim(x) from jsonb_array_elements_text(p_cambios -> 'tambien') x);
    if cardinality(cantan) > 20 or exists (
      select 1 from unnest(cantan || coalesce(p_cambios ->> 'canta', '')) x where length(x) > 60) then
      raise exception 'Son demasiados nombres, o muy largos' using errcode = 'PT400';
    end if;
    if (coalesce(p_cambios ->> 'canta', '') <> '') is distinct from (p_cambios ->> 'estado' in ('ok', 'dudoso')) then
      raise exception 'Falta quién canta' using errcode = 'PT400';
    end if;
    cantan := cantan || btrim(coalesce(p_cambios ->> 'canta', ''));
    f := f || jsonb_build_object(
      'canta', btrim(coalesce(p_cambios ->> 'canta', '')), 'estado', p_cambios ->> 'estado',
      'tambien', to_jsonb(cantan[1:cardinality(cantan) - 1]),
      'otros', to_jsonb(array(select x from unnest(v.otros) x where x <> all (cantan))));
  end if;

  if f = '{}' then return clip_publico(v); end if;
  return clip_publico(aplicar_correccion(p_id, f, p_visto, yo, true));
end
$fn$;

revoke all on function yo_mail(), yo_nombre(), puede_ver_clips(text), clips_para_redes(text), votar_clip(text, boolean),
                       marcar_favorito(text, boolean), proponer_clip(text, boolean), clip_publico(clip),
                       clips_publicos(text), clips_del_link(text), corregir_clip_publico(text, text, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function puede_ver_clips(text), clips_para_redes(text), votar_clip(text, boolean),
                          marcar_favorito(text, boolean), proponer_clip(text, boolean),
                          clips_del_link(text), corregir_clip_publico(text, text, jsonb, timestamptz) to authenticated;
