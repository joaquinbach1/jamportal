-- ============================================================
-- JAM PORTAL — clips favoritos
-- ------------------------------------------------------------
-- La estrella es una sola para toda la banda: sirve para elegir
-- juntos qué se publica. No cuenta como corregir la ficha.
--
-- Es idempotente.
--
--   node scripts/correr-sql.js db/32-clip-favorito.sql
-- ============================================================

alter table clip add column if not exists favorito boolean not null default false;

create or replace function marcar_favorito(p_id text, p_si boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $fn$
begin
  if not es_miembro() then
    raise exception 'Solo la banda puede marcar los clips' using errcode = 'PT403';
  end if;
  update clip set favorito = p_si where id = p_id;
  if not found then
    raise exception 'Ese clip ya no está' using errcode = 'PT404';
  end if;
  return p_si;
end
$fn$;

revoke all on function marcar_favorito(text, boolean) from public, anon;
grant execute on function marcar_favorito(text, boolean) to authenticated;
