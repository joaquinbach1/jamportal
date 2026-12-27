-- ============================================================
-- JAM PORTAL — app_estado() pregunta una sola vez quién sos
-- ------------------------------------------------------------
-- Leer el estado tardaba más de tres segundos. Corría con los
-- permisos de quien llama, así que las policies preguntaban
-- es_miembro() unas cinco mil veces por carga, y desde db/36 cada
-- una arma de nuevo el mail del que entró por cada miembro.
--
-- Ahora la pregunta se hace una vez, en la puerta: si sos de la
-- banda, la base arma el estado sin volver a preguntar; si no, no
-- devuelve nada. Lo que arma es lo de siempre, que pasó a llamarse
-- app_estado_datos() y no se puede llamar desde afuera.
--
-- La clave de servicio y la conexión directa a la base pasan sin
-- ser miembros, igual que antes: a ellas no las miraba el RLS.
--
-- Es idempotente. En una base nueva no hace falta: db/03 ya la crea así.
--
--   npx -y -p pg node scripts/correr-sql.js db/41-app-estado-rapido.sql
-- ============================================================

do $do$ begin
  if to_regprocedure('app_estado_datos()') is null then
    alter function app_estado() rename to app_estado_datos;
  end if;
end $do$;

create or replace function app_estado() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $fn$
  select case when current_setting('role', true) in ('none', 'service_role') or es_miembro()
              then app_estado_datos() end
$fn$;

revoke all on function app_estado_datos() from public, anon, authenticated;
revoke all on function app_estado() from public, anon;
grant execute on function app_estado() to authenticated, service_role;
