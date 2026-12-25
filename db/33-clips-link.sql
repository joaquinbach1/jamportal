-- ============================================================
-- JAM PORTAL — el link para compartir los clips de una jam
-- ------------------------------------------------------------
-- Abre sin cuenta y es de solo lectura (db/35 le deja corregir
-- quién canta y la canción): se ven los clips de ESA
-- jam y nada más. Es otro token que el de la lista (db/15), que
-- deja editar: compartir los videos no puede regalar eso.
--
-- Los filtros viajan en el link, no acá, así que quien lo abre los
-- puede sacar y ver todos los clips de la jam.
--
-- No salen: quién corrigió cada ficha, la versión de la IA ni la
-- miniatura, que está en un bucket privado. La app usa la de Drive,
-- donde los videos ya se ven con el link.
--
-- Es idempotente. Necesita db/30, db/31 y db/32.
--
--   node scripts/correr-sql.js db/33-clips-link.sql
-- ============================================================

alter table jam add column if not exists token_clips text;
create unique index if not exists jam_token_clips_uk on jam (token_clips);

create or replace function crear_token_clips(p_jam text) returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $fn$
declare t text;
begin
  if not es_miembro() then
    raise exception 'Solo la banda puede crear el link' using errcode = 'PT403';
  end if;
  -- Dos personas a la vez se llevan el mismo: gana el primero que escribe.
  update jam set token_clips = translate(encode(gen_random_bytes(12), 'base64'), '+/', '-_')
   where id = p_jam and token_clips is null;
  select token_clips into t from jam where id = p_jam;
  if t is null then raise exception 'Esa jam no existe' using errcode = 'PT404'; end if;
  return t;
end
$fn$;

create or replace function quitar_token_clips(p_jam text) returns void
language plpgsql security definer set search_path = public, pg_temp as $fn$
begin
  if not es_miembro() then
    raise exception 'Solo la banda puede quitar el link' using errcode = 'PT403';
  end if;
  update jam set token_clips = null where id = p_jam;
end
$fn$;

-- null si el link no existe o lo cortaron.
create or replace function clips_publicos(t text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $fn$
  select jsonb_build_object(
    'jam', jsonb_build_object('nombre', j.nombre, 'fecha', coalesce(to_char(j.fecha, 'YYYY-MM-DD'), '')),
    'clips', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'archivo', c.archivo, 'orden', c.orden, 'muestra', c.muestra, 'canta', c.canta,
        'estado', c.estado, 'tambien', c.tambien, 'otros', c.otros, 'tema', c.tema, 'mood', c.mood,
        'momentos', c.momentos, 'reel', c.reel, 'puntaje', c.puntaje, 'motivo', c.motivo,
        'favorito', c.favorito) order by c.orden) from clip c where c.jam_id = j.id), '[]'::jsonb))
  from jam j where j.token_clips = t and t <> ''
$fn$;

revoke all on function crear_token_clips(text), quitar_token_clips(text), clips_publicos(text) from public, anon;
grant execute on function crear_token_clips(text), quitar_token_clips(text) to authenticated;
grant execute on function clips_publicos(text) to anon, authenticated;
