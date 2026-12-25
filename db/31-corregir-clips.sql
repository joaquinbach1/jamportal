-- ============================================================
-- JAM PORTAL — corregir la ficha de un clip
-- ------------------------------------------------------------
-- La ficha la arma una IA y a veces no sabe quién canta, o se
-- equivoca. Cualquiera de la banda puede corregirla desde la app.
--
-- La primera corrección guarda la ficha de la IA en `original`,
-- así siempre se puede volver. `revisado_por` sale del JWT, no
-- del cliente.
--
-- Es idempotente.
--
--   npx -y -p pg node scripts/correr-sql.js db/31-corregir-clips.sql
-- ============================================================

alter table clip add column if not exists original     jsonb;        -- null: nunca se corrigió
alter table clip add column if not exists revisado_por text not null default '';
alter table clip add column if not exists revisado_en  timestamptz;

-- p_cambios: solo los campos que cambian. null: volver a la ficha de la IA.
-- p_visto:   el `revisado_en` que tenía quien corrige; si ya no es ese,
--            alguien lo corrigió en el medio y no se pisa.
create or replace function corregir_clip(p_id text, p_cambios jsonb, p_visto timestamptz default null)
returns clip
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v clip;
  f jsonb;
begin
  if not es_miembro() then
    raise exception 'Solo la banda puede corregir los clips' using errcode = 'PT403';
  end if;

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
    original = case when p_cambios is null then null
      else coalesce(v.original, jsonb_build_object(
        'muestra', v.muestra, 'canta', v.canta, 'estado', v.estado, 'tema', v.tema,
        'reel', v.reel, 'puntaje', v.puntaje, 'motivo', v.motivo, 'momentos', v.momentos,
        'tambien', v.tambien, 'otros', v.otros, 'mood', v.mood)) end,
    revisado_por = case when p_cambios is null then '' else lower(coalesce(auth.jwt() ->> 'email', '')) end,
    revisado_en  = case when p_cambios is null then null else clock_timestamp() end
  where id = p_id
  returning * into v;
  return v;
end
$fn$;

revoke all on function corregir_clip(text, jsonb, timestamptz) from public, anon;
grant execute on function corregir_clip(text, jsonb, timestamptz) to authenticated;
