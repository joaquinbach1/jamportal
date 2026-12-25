-- ============================================================
-- JAM PORTAL — un favorito por persona
-- ------------------------------------------------------------
-- La estrella de db/32 era una sola para todos. Ahora cada uno
-- tiene la suya y el clip lleva la cuenta en `favoritos`.
--
-- Cada uno lee solo sus filas: la app muestra cuántos son, no
-- quiénes. El mail sale del JWT, no del cliente. Los que marcan desde
-- el link compartido (db/35) no tienen mail: van como «link:<uuid>».
--
-- Es idempotente. La columna vieja, `favorito`, la saca db/35.
--
--   node scripts/correr-sql.js db/34-favorito-por-persona.sql
-- ============================================================

create table if not exists clip_favorito (
  clip_id text not null references clip (id) on delete cascade,
  quien   text not null,
  creado  timestamptz not null default now(),
  primary key (clip_id, quien)
);

alter table clip_favorito enable row level security;
drop policy if exists "los míos" on clip_favorito;
create policy "los míos" on clip_favorito for select to authenticated
  using (es_miembro() and quien = lower(auth.jwt() ->> 'email'));
revoke all on clip_favorito from anon, authenticated;
grant select on clip_favorito to authenticated;
grant select, insert, update, delete on clip_favorito to service_role;

alter table clip add column if not exists favoritos integer not null default 0;

-- La marca en sí, sin permisos: la llaman la de abajo y la del link.
-- Devuelve cuántos quedaron.
create or replace function poner_favorito(p_id text, p_quien text, p_si boolean) returns integer
language plpgsql set search_path = public, pg_temp as $fn$
declare
  n integer;
begin
  -- El candado hace que dos a la vez no cuenten lo mismo.
  perform 1 from clip where id = p_id for update;
  if not found then
    raise exception 'Ese clip ya no está' using errcode = 'PT404';
  end if;
  if p_si then
    insert into clip_favorito (clip_id, quien) values (p_id, p_quien) on conflict do nothing;
  else
    delete from clip_favorito where clip_id = p_id and quien = p_quien;
  end if;
  update clip set favoritos = (select count(*) from clip_favorito where clip_id = p_id)
   where id = p_id returning favoritos into n;
  return n;
end
$fn$;

-- Cambia lo que devolvía: hay que borrarla antes.
drop function if exists marcar_favorito(text, boolean);
create function marcar_favorito(p_id text, p_si boolean) returns integer
language plpgsql security definer set search_path = public, pg_temp as $fn$
begin
  if not es_miembro() then
    raise exception 'Solo la banda puede marcar los clips' using errcode = 'PT403';
  end if;
  return poner_favorito(p_id, lower(auth.jwt() ->> 'email'), p_si);
end
$fn$;

revoke all on function poner_favorito(text, text, boolean) from public, anon, authenticated;
revoke all on function marcar_favorito(text, boolean) from public, anon;
grant execute on function marcar_favorito(text, boolean) to authenticated;
