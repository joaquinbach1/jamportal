-- ============================================================
-- JAM PORTAL — los clips de cada jam
-- ------------------------------------------------------------
-- Una fila por video filmado esa noche, con lo que se ve en él:
-- quién canta, el mood, los momentos y si sirve para un reel.
-- El video sigue en Drive; acá va la ficha y, en un bucket
-- privado, la miniatura.
--
-- Hay caras y nombres, así que solo lo ve la banda: la tabla con
-- la misma policy que el resto y el bucket con una propia. La app
-- únicamente lee; se cargan con scripts/subir-clips.py.
--
-- Es idempotente y no toca ninguna tabla que ya exista.
--
--   npx -y -p pg node scripts/correr-sql.js db/30-clips.sql
-- ============================================================

create table if not exists clip (
  id        text primary key,               -- el id del archivo en Drive
  jam_id    text not null references jam (id) on delete cascade,
  archivo   text not null,                  -- A0001, como salió de la cámara
  orden     integer not null default 0,
  muestra   text not null default '',       -- cantante, banda, público…
  canta     text not null default '',       -- vacío: no se ve o no se sabe
  estado    text not null default 'ok'
            check (estado in ('ok', 'dudoso', 'sin identificar', 'no se ve')),
  tambien   text[] not null default '{}',   -- quiénes más cantan
  otros     text[] not null default '{}',   -- quiénes aparecen sin cantar
  tema      text not null default '',       -- aproximado, por el orden del show
  mood      text[] not null default '{}',
  momentos  jsonb not null default '[]',    -- [{ "seg": 12, "tipo": …, "texto": … }]
  reel      text not null default 'no' check (reel in ('sí', 'quizás', 'no')),
  puntaje   smallint not null default 0 check (puntaje between 0 and 10),
  motivo    text not null default '',
  miniatura text not null default '',       -- camino adentro del bucket `clips`
  creado    timestamptz not null default now()
);

create index if not exists clip_por_jam on clip (jam_id, orden);

alter table clip enable row level security;
drop policy if exists "solo la banda" on clip;
create policy "solo la banda" on clip for select
  to authenticated using (es_miembro());

revoke all on clip from anon, authenticated;
grant select on clip to authenticated;
grant select, insert, update, delete on clip to service_role;

-- Cuántos tiene cada jam, para la grilla: contarlos en el navegador
-- se quedaría corto en cuanto haya más de mil filas.
create or replace function clips_por_jam() returns jsonb
language sql stable security invoker set search_path = public as $fn$
  select coalesce(jsonb_object_agg(jam_id, n), '{}'::jsonb)
    from (select jam_id, count(*) as n from clip group by jam_id) x
$fn$;

revoke all on function clips_por_jam() from public, anon;
grant execute on function clips_por_jam() to authenticated, service_role;

-- ── las miniaturas ──────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('clips', 'clips', false)
on conflict (id) do nothing;

drop policy if exists "clips: solo la banda" on storage.objects;
create policy "clips: solo la banda" on storage.objects for select
  to authenticated using (bucket_id = 'clips' and public.es_miembro());
