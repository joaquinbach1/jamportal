-- ============================================================
-- 46 — la jam también en Claude
-- ------------------------------------------------------------
-- Lo de db/44 y db/45, ahora para dos aplicaciones: el código de entrada
-- puede volver a ChatGPT o a Claude, y a ningún otro lado. Los permisos
-- son los mismos. Las funciones siguen llamándose chatgpt_*.
--
-- Cada conexión anota de qué aplicación es, para poder cortar una sin
-- cortar la otra. Las que ya estaban son todas de ChatGPT.
--
--   npx -y -p pg node scripts/correr-sql.js db/46-claude.sql
-- ============================================================

alter table chatgpt_conexion add column if not exists app text not null default 'ChatGPT';

-- De qué aplicación es un pedido. Null si no es de ninguna de las dos. El
-- cliente y la vuelta van de a pares: el de uno no sirve con la del otro.
create or replace function chatgpt_app(p_cliente text, p_vuelta text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $fn$
  select case
    when p_cliente ~ '^https://chatgpt\.com/oauth/([A-Za-z0-9_-]+/)?client\.json$'
     and p_vuelta ~ '^https://chatgpt\.com/(connector_platform_oauth_redirect|connector/oauth/[A-Za-z0-9_-]+)$'
    then 'ChatGPT'
    when p_cliente = 'https://claude.ai/oauth/mcp-oauth-client-metadata'
     and p_vuelta = 'https://claude.ai/api/mcp/auth_callback'
    then 'Claude' end
$fn$;

create or replace function chatgpt_autorizar(p_cliente text, p_vuelta text, p_desafio text,
                                             p_edita boolean default false)
returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $fn$
declare codigo text := chatgpt_azar();
begin
  if not es_miembro() then
    raise exception 'Tu mail todavía no está en la lista de la banda' using errcode = 'PT403';
  end if;
  if chatgpt_app(p_cliente, p_vuelta) is null
     or coalesce(p_desafio, '') !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'El pedido no viene de ChatGPT ni de Claude' using errcode = 'PT400';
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
  insert into chatgpt_conexion (email, edita, app)
  values (c.email, c.edita, chatgpt_app(c.cliente, c.vuelta)) returning id into nueva;
  return chatgpt_dar_tokens(nueva);
end $fn$;

-- ── ver y cortar las propias, por aplicación ────────────────
create or replace function chatgpt_mis_apps() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $fn$
  select coalesce(jsonb_agg(distinct c.app), '[]'::jsonb) from chatgpt_conexion c
   where c.email = mi_email() and mi_email() <> ''
     and exists (select 1 from chatgpt_token t where t.conexion = c.id and t.vence > now())
$fn$;

create or replace function chatgpt_cortar_app(p_app text) returns void
language sql volatile security definer set search_path = public, pg_temp as $fn$
  delete from chatgpt_conexion where email = mi_email() and mi_email() <> '' and app = p_app
$fn$;

revoke all on function chatgpt_app(text, text), chatgpt_mis_apps(), chatgpt_cortar_app(text)
  from public, anon, authenticated;
grant execute on function chatgpt_mis_apps(), chatgpt_cortar_app(text) to authenticated;
