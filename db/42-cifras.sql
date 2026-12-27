-- ============================================================
-- JAM PORTAL — los acordes de cada tema
-- ------------------------------------------------------------
-- Una fila por versión de Cifra Club: en qué tono está, el capo y
-- los acordes de cada parte, renglón por renglón. La letra no se
-- guarda —es material de otros, igual que en js/letras.js— y para
-- leerla entera queda el link a esa versión.
--
-- Solo lo ve la banda. Los acordes la app únicamente los lee; se
-- cargan con scripts/subir-cifras.py. Lo que escribe la banda —dónde
-- empieza cada parte, cómo se llama y una seña corta— va aparte, en
-- `cifra_guia`: volver a cargar los acordes no lo pisa.
--
-- Es idempotente y no toca ninguna tabla que ya exista.
--
--   npx -y -p pg node scripts/correr-sql.js db/42-cifras.sql
-- ============================================================

create table if not exists cifra (
  song_id  text not null references song (id) on delete cascade,
  version  text not null,                     -- el nombre en la dirección: principal, versao-2…
  orden    integer not null default 0,        -- como las ordena Cifra Club
  nombre   text not null default '',
  url      text not null,
  tono     text not null default '',          -- el que suena, con el capo puesto
  capo     smallint not null default 0 check (capo between 0 and 12),
  partes   jsonb not null default '[]',       -- [{ "nombre": "Estribillo", "lineas": [["Bm", "G"], …] }]
  traida   timestamptz not null default now(),
  primary key (song_id, version)
);

alter table cifra enable row level security;
drop policy if exists "solo la banda" on cifra;
create policy "solo la banda" on cifra for select
  to authenticated using (es_miembro());

revoke all on cifra from anon, authenticated;
grant select on cifra to authenticated;
grant select, insert, update, delete on cifra to service_role;

create table if not exists cifra_guia (
  song_id  text not null,
  version  text not null,
  renglon  integer not null check (renglon >= 0),   -- el renglón de acordes donde empieza la parte
  nombre   text not null default '' check (length(nombre) <= 40),
  nota     text not null default '' check (length(nota) <= 80),
  primary key (song_id, version, renglon),
  foreign key (song_id, version) references cifra (song_id, version) on delete cascade
);

alter table cifra_guia enable row level security;
drop policy if exists "solo la banda" on cifra_guia;
create policy "solo la banda" on cifra_guia for all
  to authenticated using (es_miembro()) with check (es_miembro());

revoke all on cifra_guia from anon, authenticated;
grant select, insert, update, delete on cifra_guia to authenticated, service_role;

-- Qué temas tienen, para saber si el 🎸 abre acá o en Cifra Club.
create or replace function temas_con_cifra() returns jsonb
language sql stable security invoker set search_path = public as $fn$
  select coalesce(jsonb_agg(distinct song_id), '[]'::jsonb) from cifra
$fn$;

revoke all on function temas_con_cifra() from public, anon;
grant execute on function temas_con_cifra() to authenticated, service_role;
