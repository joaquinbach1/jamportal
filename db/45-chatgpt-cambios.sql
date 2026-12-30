-- ============================================================
-- 45 — cambiar la jam desde ChatGPT
-- ------------------------------------------------------------
-- db/44 dejaba leer y nada más. Ahora quien conecta puede además dar
-- permiso para agregar y cambiar temas. Lo elige cada uno al aceptar,
-- así que las conexiones de antes siguen siendo de solo lectura hasta
-- que se vuelvan a conectar.
--
-- Lo que se puede tocar es la lista de una jam abierta y la ficha de
-- un tema. La fecha, los ensayos, las jams cerradas o históricas y las
-- demás tablas quedan afuera acá, diga lo que diga el servidor. Y no
-- hay ninguna función para borrar.
--
-- Cada guardado de una lista pasa por guardar_jam(), así que respeta
-- el control de versión (db/06) y deja copia en «Versiones» (db/15).
--
--   npx -y -p pg node scripts/correr-sql.js db/45-chatgpt-cambios.sql
-- ============================================================

alter table chatgpt_conexion add column if not exists edita boolean not null default false;
alter table chatgpt_codigo   add column if not exists edita boolean not null default false;

-- ── el permiso, desde que se acepta hasta el token ──────────
drop function if exists chatgpt_autorizar(text, text, text);
create or replace function chatgpt_autorizar(p_cliente text, p_vuelta text, p_desafio text,
                                             p_edita boolean default false)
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
  insert into chatgpt_codigo (hash, email, cliente, vuelta, desafio, vence, edita)
  values (chatgpt_hash(codigo), mi_email(), p_cliente, p_vuelta, p_desafio,
          now() + interval '5 minutes', coalesce(p_edita, false));
  return codigo;
end $fn$;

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
  insert into chatgpt_conexion (email, edita) values (c.email, c.edita) returning id into nueva;
  return chatgpt_dar_tokens(nueva);
end $fn$;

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
    'token_type', 'Bearer', 'expires_in', 3600,
    'scope', (select case when edita then 'jam.leer jam.editar' else 'jam.leer' end
                from chatgpt_conexion where id = p_conexion));
end $fn$;

-- De quién es el token, si esa conexión puede cambiar cosas. Deja puesta la
-- identidad para lo que sigue: es lo que firma la copia en «Versiones».
create or replace function chatgpt_editor(p_token text) returns text
language plpgsql volatile set search_path = public, pg_temp as $fn$
declare mail text := chatgpt_quien(p_token);
begin
  if mail is null or not exists (
       select 1 from chatgpt_token t join chatgpt_conexion c on c.id = t.conexion
        where t.hash = chatgpt_hash(p_token) and c.edita) then
    raise exception 'Esta conexión no puede cambiar nada' using errcode = 'PT403';
  end if;
  perform set_config('request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'email', mail)::text, true);
  return mail;
end $fn$;

-- ── cambiar ─────────────────────────────────────────────────
-- Solo la lista. Lo demás de la jam sale de la base, porque guardar_jam()
-- la reescribe entera con lo que le llega.
create or replace function chatgpt_guardar_lista(p_token text, p_jam text, p_items jsonb, p_version bigint)
returns bigint
language plpgsql volatile security definer set search_path = public, pg_temp as $fn$
declare j jam; doc jsonb;
begin
  perform chatgpt_editor(p_token);
  select * into j from jam where id = p_jam for update;
  if j.id is null then raise exception 'Esa jam no existe' using errcode = 'PT404'; end if;
  if j.historica or j.cerrada then
    raise exception 'Esa jam está cerrada' using errcode = 'PT403';
  end if;
  if p_version is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Falta la lista o su versión' using errcode = 'PT400';
  end if;
  select x into doc from jsonb_array_elements(app_estado_datos() -> 'jams') x where x ->> 'id' = p_jam;
  return guardar_jam(doc || jsonb_build_object('items', p_items), p_version);
end $fn$;

-- Tema nuevo si p_id no existe; si existe, cambia solo los campos que vienen.
create or replace function chatgpt_guardar_tema(p_token text, p_id text, p_nuevo boolean, c jsonb)
returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $fn$
declare cat smallint;
begin
  perform chatgpt_editor(p_token);
  if (p_nuevo or c ? 'titulo') and coalesce(btrim(c ->> 'titulo'), '') = '' then
    raise exception 'Falta el título' using errcode = 'PT400';
  end if;
  if p_nuevo or c ? 'categoria' then
    select id into cat from categoria where nombre = c ->> 'categoria';
    if cat is null then raise exception 'Esa categoría no existe' using errcode = 'PT400'; end if;
  end if;

  if p_nuevo then
    insert into song (id, titulo, artista, categoria_id, estado, bpm, anio, notas, origen)
    values (p_id, btrim(c ->> 'titulo'), coalesce(btrim(c ->> 'artista'), ''), cat,
            case when coalesce((c ->> 'idea')::boolean, false) then 'idea'::estado_song
                 else 'repertorio'::estado_song end,
            (c ->> 'bpm')::smallint, (c ->> 'anio')::smallint, coalesce(c ->> 'notas', ''), 'chatgpt');
  else
    update song set
      titulo       = coalesce(btrim(c ->> 'titulo'), titulo),
      artista      = coalesce(btrim(c ->> 'artista'), artista),
      categoria_id = coalesce(cat, categoria_id),
      estado       = case when c ? 'idea' then case when (c ->> 'idea')::boolean then 'idea'::estado_song
                                                    else 'repertorio'::estado_song end
                          else estado end,
      bpm          = coalesce((c ->> 'bpm')::smallint, bpm),
      anio         = coalesce((c ->> 'anio')::smallint, anio),
      notas        = coalesce(c ->> 'notas', notas),
      actualizada  = now()
    where id = p_id and estado <> 'descartado';
    if not found then raise exception 'Ese tema no existe' using errcode = 'PT404'; end if;
  end if;
  perform subir_revision();
end $fn$;

-- ── permisos ────────────────────────────────────────────────
revoke all on function chatgpt_autorizar(text, text, text, boolean), chatgpt_editor(text),
                       chatgpt_guardar_lista(text, text, jsonb, bigint),
                       chatgpt_guardar_tema(text, text, boolean, jsonb),
                       chatgpt_dar_tokens(uuid)
  from public, anon, authenticated;
grant execute on function chatgpt_autorizar(text, text, text, boolean) to authenticated;
grant execute on function chatgpt_guardar_lista(text, text, jsonb, bigint),
                          chatgpt_guardar_tema(text, text, boolean, jsonb) to anon;
