-- ============================================================
-- JAM PORTAL — corregir clips desde el link compartido
-- ------------------------------------------------------------
-- Quien abre el link de Clips puede corregir dos cosas y nada más:
-- quién canta y qué canción es. Lo demás que mande se ignora acá,
-- no en la pantalla. También puede marcar favoritos: su navegador
-- se inventa un uuid y cuenta uno por navegador.
--
-- Como no hay cuenta, no se sabe quién fue. Por eso el primer
-- cambio del link guarda cómo estaba la ficha en `antes_link`, y
-- la banda puede volver. Cuando un miembro corrige, da por bueno
-- lo que hay y esa copia se borra.
--
-- Es idempotente. Necesita db/33 y db/34.
--
--   node scripts/correr-sql.js db/35-clips-link-corregir.sql
-- ============================================================

alter table clip add column if not exists antes_link jsonb;   -- null: el link no tocó nada

create or replace function ficha_de_clip(c clip) returns jsonb
language sql immutable set search_path = public, pg_temp as $fn$
  select jsonb_build_object(
    'muestra', c.muestra, 'canta', c.canta, 'estado', c.estado, 'tema', c.tema,
    'reel', c.reel, 'puntaje', c.puntaje, 'motivo', c.motivo, 'momentos', c.momentos,
    'tambien', c.tambien, 'otros', c.otros, 'mood', c.mood)
$fn$;

-- La corrección en sí, sin permisos: la llaman las dos de abajo.
-- p_cambios en null vuelve a la ficha de la IA.
create or replace function aplicar_correccion(
  p_id text, p_cambios jsonb, p_visto timestamptz, p_quien text, p_link boolean) returns clip
language plpgsql set search_path = public, pg_temp as $fn$
declare
  v clip;
  f jsonb;
begin
  select * into v from clip where id = p_id for update;
  if not found then
    raise exception 'Ese clip ya no está' using errcode = 'PT404';
  end if;
  if v.revisado_en is distinct from p_visto then
    raise exception 'Alguien más corrigió este clip recién' using errcode = 'PT409';
  end if;

  if jsonb_typeof(p_cambios) = 'null' then p_cambios := null; end if;
  f := coalesce(p_cambios, v.original);
  if f is null then return v; end if;

  update clip set
    muestra  = coalesce(f ->> 'muestra', v.muestra),
    canta    = coalesce(f ->> 'canta',   v.canta),
    estado   = coalesce(f ->> 'estado',  v.estado),
    tema     = coalesce(f ->> 'tema',    v.tema),
    reel     = coalesce(f ->> 'reel',    v.reel),
    puntaje  = coalesce((f ->> 'puntaje')::smallint, v.puntaje),
    motivo   = coalesce(f ->> 'motivo',  v.motivo),
    momentos = coalesce(f -> 'momentos', v.momentos),
    tambien  = case when f ? 'tambien' then array(select jsonb_array_elements_text(f -> 'tambien')) else v.tambien end,
    otros    = case when f ? 'otros'   then array(select jsonb_array_elements_text(f -> 'otros'))   else v.otros   end,
    mood     = case when f ? 'mood'    then array(select jsonb_array_elements_text(f -> 'mood'))    else v.mood    end,
    original     = case when p_cambios is null then null else coalesce(v.original, ficha_de_clip(v)) end,
    revisado_por = case when p_cambios is null then '' else p_quien end,
    revisado_en  = case when p_cambios is null then null else clock_timestamp() end,
    antes_link   = case when p_link then coalesce(v.antes_link, ficha_de_clip(v)) end
  where id = p_id
  returning * into v;
  return v;
end
$fn$;

create or replace function corregir_clip(p_id text, p_cambios jsonb, p_visto timestamptz default null)
returns clip
language plpgsql security definer set search_path = public, pg_temp as $fn$
begin
  if not es_miembro() then
    raise exception 'Solo la banda puede corregir los clips' using errcode = 'PT403';
  end if;
  return aplicar_correccion(p_id, p_cambios, p_visto, lower(coalesce(auth.jwt() ->> 'email', '')), false);
end
$fn$;

-- Lo que el link muestra de cada clip: ni quién lo corrigió ni las copias.
create or replace function clip_publico(c clip) returns jsonb
language sql stable set search_path = public, pg_temp as $fn$
  select ficha_de_clip(c) || jsonb_build_object(
    'id', c.id, 'archivo', c.archivo, 'orden', c.orden, 'favoritos', c.favoritos, 'revisado_en', c.revisado_en)
$fn$;

create or replace function corregir_clip_publico(t text, p_id text, p_cambios jsonb, p_visto timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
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
  return clip_publico(aplicar_correccion(p_id, f, p_visto, 'link', true));
end
$fn$;

create or replace function marcar_favorito_publico(t text, p_id text, p_yo uuid, p_si boolean) returns integer
language plpgsql security definer set search_path = public, pg_temp as $fn$
begin
  if p_yo is null or not exists (
    select 1 from clip c join jam j on j.id = c.jam_id where c.id = p_id and j.token_clips = t and t <> '') then
    raise exception 'Este link no sirve o fue revocado' using errcode = 'PT403';
  end if;
  return poner_favorito(p_id, 'link:' || p_yo, p_si);
end
$fn$;

-- Además de los clips van la lista de la jam, con quién canta cada tema,
-- y los nombres para elegir. Solo nombres: sin mails, teléfonos ni notas.
create or replace function clips_publicos(t text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $fn$
  select jsonb_build_object(
    'jam', jsonb_build_object(
      'nombre', j.nombre, 'fecha', coalesce(to_char(j.fecha, 'YYYY-MM-DD'), ''),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'tipo', i.tipo, 'tema', s.titulo, 'cantantes', cantantes_de(i.id),
          'songs', coalesce((select jsonb_agg(jsonb_build_object(
              'tema', hs.titulo, 'cantantes', cantantes_de(h.id)) order by h.orden)
            from setlist_item h join song hs on hs.id = h.song_id where h.parent_id = i.id), '[]'::jsonb))
          order by i.orden)
        from setlist_item i left join song s on s.id = i.song_id
        where i.jam_id = j.id and i.parent_id is null and i.tipo in ('song', 'medley')), '[]'::jsonb)),
    'nombres', coalesce((select jsonb_agg(p.nombre order by p.nombre) from persona p), '[]'::jsonb),
    'clips', coalesce((select jsonb_agg(clip_publico(c) order by c.orden) from clip c where c.jam_id = j.id), '[]'::jsonb))
  from jam j where j.token_clips = t and t <> ''
$fn$;

-- Recién ahora no la usa nadie. Si alguien llegó a marcar algo con la
-- estrella vieja, la columna se queda: no dice quién fue.
do $do$
declare hay boolean;
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'clip' and column_name = 'favorito') then
    execute 'select exists (select 1 from clip where favorito)' into hay;
    if hay then raise notice 'Hay estrellas viejas: dejo clip.favorito';
    else alter table clip drop column favorito; end if;
  end if;
end $do$;

revoke all on function ficha_de_clip(clip), clip_publico(clip), corregir_clip(text, jsonb, timestamptz),
                      aplicar_correccion(text, jsonb, timestamptz, text, boolean),
                      corregir_clip_publico(text, text, jsonb, timestamptz), clips_publicos(text),
                      marcar_favorito_publico(text, text, uuid, boolean)
  from public, anon, authenticated;
grant execute on function corregir_clip(text, jsonb, timestamptz) to authenticated;
grant execute on function corregir_clip_publico(text, text, jsonb, timestamptz), clips_publicos(text),
                          marcar_favorito_publico(text, text, uuid, boolean) to anon, authenticated;
