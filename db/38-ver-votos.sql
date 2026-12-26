-- ============================================================
-- JAM PORTAL — quién ve los votos
-- ------------------------------------------------------------
-- Hasta acá, quién votó cada clip para redes lo veía toda la banda.
-- Ahora lo ven solo los mails de `ve_votos`. Ser admin no alcanza, y
-- desde la app nadie se puede agregar: la tabla se toca solo con la
-- clave de servicio. Los mails no van en este archivo, que es público.
--
-- La app no cambia: el botón «Ver votos» sale si la base manda `votaron`.
--
-- Es idempotente. Necesita db/36.
--
--   node scripts/correr-sql.js db/38-ver-votos.sql
-- ============================================================

create table if not exists ve_votos (
  mail text primary key check (mail = lower(mail))
);
alter table ve_votos enable row level security;
revoke all on ve_votos from anon, authenticated;
grant select, insert, update, delete on ve_votos to service_role;

create or replace function puede_ver_votos() returns boolean
language sql stable security definer set search_path = public, pg_temp as $fn$
  select es_miembro() and exists (select 1 from ve_votos where mail = mi_email())
$fn$;
revoke all on function puede_ver_votos() from public, anon, authenticated;

-- Igual que en db/36, salvo a quién le manda `votaron`.
create or replace function clips_para_redes(p_jam text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $fn$
declare
  yo text := yo_mail();
  ve boolean := puede_ver_votos();
begin
  if not puede_ver_clips(p_jam) then
    raise exception 'No podés ver estos clips' using errcode = 'PT403';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', r.id, 'quien', r.quien, 'tema', r.tema, 'texto', r.texto, 'tramo', r.tramo,
        'clips', r.clips, 'video', r.video, 'foto', r.foto,
        'mio', exists (select 1 from clip_voto v where v.redes_id = r.id and v.quien = yo))
      || case when ve then jsonb_build_object('votaron', coalesce((
           select jsonb_agg(jsonb_build_object('mail', v.quien, 'nombre', v.nombre) order by v.creado)
             from clip_voto v where v.redes_id = r.id), '[]'::jsonb)) else '{}'::jsonb end
      order by r.orden)
    from clip_redes r where r.jam_id = p_jam), '[]'::jsonb);
end
$fn$;
