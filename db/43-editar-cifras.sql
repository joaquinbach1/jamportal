-- ============================================================
-- JAM PORTAL — corregir los acordes
-- ------------------------------------------------------------
-- La banda puede cambiar, sacar y acomodar los acordes de una
-- versión. Lo corregido va en `partes_banda`, entero y con los
-- nombres y las señas de cada parte; `partes` queda como vino de
-- Cifra Club, para poder volver, y volver a cargarla no pisa nada.
--
-- Desde la app solo se pueden tocar esas dos columnas. `banda_en` es
-- de cuándo es la corrección: quien guarda dice cuál había leído, y si
-- otro guardó en el medio no se lo lleva puesto.
--
-- Lo que ya estuviera en `cifra_guia` se sigue leyendo hasta la primera
-- corrección, que lo incluye. La app no escribe más ahí.
--
-- Es idempotente. Necesita db/42.
--
--   npx -y -p pg node scripts/correr-sql.js db/43-editar-cifras.sql
-- ============================================================

alter table cifra add column if not exists partes_banda jsonb
  check (partes_banda is null or (jsonb_typeof(partes_banda) = 'array' and length(partes_banda::text) < 100000));
alter table cifra add column if not exists banda_en timestamptz;

drop policy if exists "la banda corrige" on cifra;
create policy "la banda corrige" on cifra for update
  to authenticated using (es_miembro()) with check (es_miembro());

grant update (partes_banda, banda_en) on cifra to authenticated;

-- ── la versión que eligió cada uno ──────────────────────────
-- Con cuál se quedó cada persona en cada tema, y cuántos semitonos la
-- corrió: el tema vuelve a abrir así en todos sus aparatos.
create table if not exists cifra_elegida (
  quien     text not null default mi_email() check (quien <> ''),
  song_id   text not null,
  version   text not null,
  semitonos smallint not null default 0 check (semitonos between -11 and 11),
  primary key (quien, song_id),
  foreign key (song_id, version) references cifra on delete cascade
);

alter table cifra_elegida enable row level security;
drop policy if exists "la mía" on cifra_elegida;
create policy "la mía" on cifra_elegida for all to authenticated
  using (quien = mi_email() and es_miembro()) with check (quien = mi_email() and es_miembro());

revoke all on cifra_elegida from anon, authenticated;
grant select, insert, update on cifra_elegida to authenticated;
grant select, insert, update, delete on cifra_elegida to service_role;
notify pgrst, 'reload schema';
