-- ============================================================
-- 44 — consultar la jam desde ChatGPT
-- ------------------------------------------------------------
-- Cada uno conecta su ChatGPT con su cuenta de jamportal (OAuth, ver
-- api/oauth.js y api/mcp.js). La base guarda las conexiones y decide
-- todo: el servidor de Vercel no tiene ninguna clave, solo pasa lo que
-- le mandan. Con una conexión se puede leer y nada más.
--
-- Los códigos y tokens se guardan hasheados: el que lea estas tablas no
-- puede hacerse pasar por nadie.
--
-- Al sacar a alguien de `miembro`, su conexión deja de contestar en el acto.
--
--   npx -y -p pg node scripts/correr-sql.js db/44-chatgpt.sql
-- ============================================================

create table if not exists chatgpt_conexion (
  id     uuid        primary key default gen_random_uuid(),
  email  text        not null,
  creada timestamptz not null default now()
);
create index if not exists chatgpt_conexion_email on chatgpt_conexion (email);

-- Lo que se le da a ChatGPT al aceptar. Dura cinco minutos y sirve una vez.
create table if not exists chatgpt_codigo (
  hash    bytea       primary key,
  email   text        not null,
  cliente text        not null,
  vuelta  text        not null,
  desafio text        not null,
  vence   timestamptz not null
);

create table if not exists chatgpt_token (
  hash     bytea       primary key,
  conexion uuid        not null references chatgpt_conexion on delete cascade,
  tipo     text        not null check (tipo in ('acceso', 'renueva')),
  vence    timestamptz not null,
  usado    timestamptz            -- solo 'renueva': cuándo se cambió por otro
);
create index if not exists chatgpt_token_conexion on chatgpt_token (conexion);

-- Sin policies a propósito: solo se llega por las funciones de abajo.
alter table chatgpt_conexion enable row level security;
alter table chatgpt_codigo   enable row level security;
alter table chatgpt_token    enable row level security;
revoke all on chatgpt_conexion, chatgpt_codigo, chatgpt_token from public, anon, authenticated;

-- ── ayudas (no se llaman desde afuera) ──────────────────────
create or replace function chatgpt_hash(t text) returns bytea
language sql immutable set search_path = pg_catalog, pg_temp as $fn$
  select sha256(convert_to(coalesce(t, ''), 'UTF8'))
$fn$;

create or replace function chatgpt_azar() returns text
language sql volatile set search_path = pg_catalog, pg_temp as $fn$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
$fn$;

create or replace function chatgpt_dar_tokens(p_conexion uuid) returns jsonb
language plpgsql volatile set search_path = public, pg_temp as $fn$
declare
  acceso  text := chatgpt_azar();
  renueva text := chatgpt_azar();
begin
  delete from chatgpt_token where conexion = p_conexion and vence < now();
  insert into chatgpt_token (hash, conexion, tipo, vence) values
    (chatgpt_hash(acceso),  p_conexion, 'acceso',  now() + interval '1 hour'),
    (chatgpt_hash(renueva), p_conexion, 'renueva', now() + interval '1 year');
  return jsonb_build_object('access_token', acceso, 'refresh_token', renueva,
                            'token_type', 'Bearer', 'expires_in', 3600, 'scope', 'jam.leer');
end $fn$;

-- De quién es un token de acceso. Null si no sirve o si ya no es miembro.
create or replace function chatgpt_quien(p_token text) returns text
language sql stable security definer set search_path = public, pg_temp as $fn$
  select c.email
    from chatgpt_token t
    join chatgpt_conexion c on c.id = t.conexion
   where t.hash = chatgpt_hash(p_token) and t.tipo = 'acceso' and t.vence > now()
     and exists (select 1 from miembro m where lower(m.email) = c.email)
$fn$;

-- ── desde jamportal, con la sesión de cada uno ──────────────
-- La dirección de vuelta se controla acá y no solo en la página: el código
-- únicamente puede ir a parar a ChatGPT.
create or replace function chatgpt_autorizar(p_cliente text, p_vuelta text, p_desafio text)
returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $fn$
declare codigo text := chatgpt_azar();
begin
  if not es_miembro() then
    raise exception 'Tu mail todavía no está en la lista de la banda' using errcode = 'PT403';
  end if;
  if coalesce(p_cliente, '') !~ '^https://chatgpt\.com/oauth/([A-Za-z0-9_-]+/)?client\.json$'
     or coalesce(p_vuelta, '') !~ '^https://chatgpt\.com/(connector_platform_oauth_redirect|connector/oauth/[A-Za-z0-9_-]+)$'
     or coalesce(p_desafio, '') !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'El pedido no es de ChatGPT' using errcode = 'PT400';
  end if;
  delete from chatgpt_codigo where vence < now();
  insert into chatgpt_codigo (hash, email, cliente, vuelta, desafio, vence)
  values (chatgpt_hash(codigo), mi_email(), p_cliente, p_vuelta, p_desafio, now() + interval '5 minutes');
  return codigo;
end $fn$;

create or replace function chatgpt_conexiones() returns integer
language sql stable security definer set search_path = public, pg_temp as $fn$
  select count(*)::int from chatgpt_conexion c
   where c.email = mi_email() and mi_email() <> ''
     and exists (select 1 from chatgpt_token t where t.conexion = c.id and t.vence > now())
$fn$;

create or replace function chatgpt_desconectar() returns void
language sql volatile security definer set search_path = public, pg_temp as $fn$
  delete from chatgpt_conexion where email = mi_email() and mi_email() <> ''
$fn$;

-- ── desde api/oauth.js y api/mcp.js, sin sesión ─────────────
-- Null quiere decir que el código o el token no sirven.
create or replace function chatgpt_canjear(p_codigo text, p_cliente text, p_vuelta text, p_verificador text)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $fn$
declare c chatgpt_codigo; nueva uuid;
begin
  -- Se borra al usarlo, salga bien o mal.
  delete from chatgpt_codigo where hash = chatgpt_hash(p_codigo) returning * into c;
  if c.hash is null or c.vence < now()
     or c.cliente is distinct from p_cliente
     or c.vuelta is distinct from coalesce(p_vuelta, c.vuelta)
     or c.desafio is distinct from
        translate(encode(chatgpt_hash(p_verificador), 'base64'), '+/=', '-_')
     or not exists (select 1 from miembro m where lower(m.email) = c.email) then
    return null;
  end if;
  insert into chatgpt_conexion (email) values (c.email) returning id into nueva;
  return chatgpt_dar_tokens(nueva);
end $fn$;

-- El token de renovar cambia cada vez. El anterior sigue sirviendo dos
-- minutos, por si la respuesta se perdió en el camino; si aparece después de
-- eso, alguien lo copió y se corta la conexión.
create or replace function chatgpt_renovar(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $fn$
declare t chatgpt_token;
begin
  select * into t from chatgpt_token
   where hash = chatgpt_hash(p_token) and tipo = 'renueva' and vence > now()
     for update;
  if t.hash is null then return null; end if;
  if t.usado < now() - interval '2 minutes'
     or not exists (select 1 from chatgpt_conexion c join miembro m on lower(m.email) = c.email
                     where c.id = t.conexion) then
    delete from chatgpt_conexion where id = t.conexion;
    return null;
  end if;
  update chatgpt_token set usado = coalesce(usado, now()) where hash = t.hash;
  return chatgpt_dar_tokens(t.conexion);
end $fn$;

-- Lo mismo que ve la app, sin teléfonos, mails ni notas de las personas, y
-- sin las notas privadas de nadie, que app_estado_datos() nunca trae.
create or replace function chatgpt_estado(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $fn$
declare d jsonb;
begin
  if chatgpt_quien(p_token) is null then return null; end if;
  d := app_estado_datos();
  return jsonb_build_object(
    'categorias', d -> 'categorias',
    'songs',      d -> 'songs',
    'jams',       d -> 'jams',
    'personas',   (select coalesce(jsonb_agg(jsonb_build_object(
                            'nombre', p -> 'nombre', 'rol', p -> 'rol', 'activo', p -> 'activo',
                            'instrumentos', p -> 'instrumentos', 'instagram', p -> 'instagram')), '[]'::jsonb)
                     from jsonb_array_elements((d -> 'cantantes') || (d -> 'musicos')) p));
end $fn$;

-- ── permisos ────────────────────────────────────────────────
revoke all on function chatgpt_hash(text), chatgpt_azar(), chatgpt_dar_tokens(uuid),
                       chatgpt_quien(text), chatgpt_autorizar(text, text, text),
                       chatgpt_conexiones(), chatgpt_desconectar(),
                       chatgpt_canjear(text, text, text, text), chatgpt_renovar(text),
                       chatgpt_estado(text)
  from public, anon, authenticated;
grant execute on function chatgpt_autorizar(text, text, text), chatgpt_conexiones(),
                          chatgpt_desconectar() to authenticated;
grant execute on function chatgpt_quien(text), chatgpt_canjear(text, text, text, text),
                          chatgpt_renovar(text), chatgpt_estado(text) to anon;
