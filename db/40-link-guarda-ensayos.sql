-- ============================================================
-- JAM PORTAL — guardar por el link no borra los ensayos
-- ------------------------------------------------------------
-- El link no recibe los ensayos ni los músicos sumados a mano:
-- estado_publico() los manda vacíos a propósito. Pero guardar_jam()
-- reescribe la jam entera con lo que le llega, así que un cambio
-- hecho desde el link los borraba.
--
-- Ahora esas dos partes salen siempre de la base, diga lo que diga
-- el que guarda: por el link no se ven ni se cambian.
--
-- Es idempotente. Va antes de publicar el arreglo de
-- js/drivers/publico.js, que hace que el link vuelva a guardar.
--
--   npx -y -p pg node scripts/correr-sql.js db/40-link-guarda-ensayos.sql
-- ============================================================

create or replace function guardar_jam_publica(t text, j jsonb,
                                               version_esperada bigint default null)
returns bigint
language plpgsql security definer set search_path = public as $fn$
declare jid text := jam_del_token(t);
begin
  if jid is null then
    raise exception 'Ese link no sirve o fue revocado' using errcode = '42501';
  end if;
  if j->>'id' is distinct from jid then
    raise exception 'Ese link no abre esa jam' using errcode = '42501';
  end if;

  j := j || jsonb_build_object(
    'musicosExtra', (
      select coalesce(jsonb_agg(p.nombre), '[]'::jsonb)
      from jam_musico_extra x join persona p on p.id = x.persona_id
      where x.jam_id = jid),
    'ensayos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'fecha', e.fecha, 'hora', e.hora, 'horaFin', e.hora_fin,
               'lugar', e.lugar, 'notas', e.notas,
               'convocados', (
                 select coalesce(jsonb_agg(jsonb_build_object(
                          'nombre', p.nombre, 'hora', c.hora,
                          'instrumento', c.instrumento, 'aviso', c.aviso) order by c.orden), '[]'::jsonb)
                 from convocado c join persona p on p.id = c.persona_id
                 where c.ensayo_id = e.id)) order by e.orden), '[]'::jsonb)
      from ensayo e where e.jam_id = jid));

  return guardar_jam(j, version_esperada);
end $fn$;

revoke all on function guardar_jam_publica(text, jsonb, bigint) from public;
grant execute on function guardar_jam_publica(text, jsonb, bigint) to anon, authenticated;
