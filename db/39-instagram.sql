-- ============================================================
-- JAM PORTAL — el Instagram de cada persona
-- ------------------------------------------------------------
-- Para mencionar a los artistas en el texto de los posts. Van las
-- cuentas sin arroba; si alguien usa dos, separadas por un espacio.
--
-- Las funciones que lo mueven ya están al día en db/03 y db/04. Para
-- no volver a correr db/04 —que suelta los permisos y obliga a seguir
-- con db/06 y los revoke— acá se corrigen las que están en la base.
-- Si alguna no es la que se espera, corta sin tocar nada.
--
-- Un guardado que no trae `instagram` (una pestaña abierta desde antes)
-- deja el que estaba. El link para compartir una jam no lo manda.
--
-- Es idempotente. En una base nueva va antes de db/03 y db/04, y ahí
-- alcanza con la columna.
--
--   node scripts/correr-sql.js db/39-instagram.sql
-- ============================================================

alter table persona add column if not exists instagram text not null default '';

do $do$
declare
  def text;
  cambio text[];
begin
  def := pg_get_functiondef(coalesce(to_regprocedure('app_estado_datos()'), to_regprocedure('app_estado()')));
  if position('p.instagram' in def) = 0 then
    if position($a$'contacto', p.contacto, 'notas', p.notas,$a$ in def) = 0 then
      raise exception 'app_estado() no es la que se esperaba';
    end if;
    execute replace(def, $a$'contacto', p.contacto, 'notas', p.notas,$a$,
      $a$'contacto', p.contacto, 'notas', p.notas, 'instagram', p.instagram,$a$);
  end if;

  def := pg_get_functiondef(to_regprocedure('guardar_catalogo(jsonb)'));
  if position('persona.instagram' in def) = 0 then
    foreach cambio slice 1 in array array[
      [$a$telefono, email, contacto, notas)$a$,
       $a$telefono, email, contacto, notas, instagram)$a$],
      [$a$coalesce(e->>'contacto', ''), coalesce(e->>'notas', ''))$a$,
       $a$coalesce(e->>'contacto', ''), coalesce(e->>'notas', ''),
            coalesce(e->>'instagram', ''))$a$],
      [$a$contacto = excluded.contacto, notas = excluded.notas$a$,
       $a$contacto = excluded.contacto, notas = excluded.notas,
      instagram = case when e ? 'instagram' then excluded.instagram else persona.instagram end$a$],
      [$a$or persona.notas        is distinct from excluded.notas;$a$,
       $a$or persona.notas        is distinct from excluded.notas
       or (e ? 'instagram' and persona.instagram is distinct from excluded.instagram);$a$]
    ] loop
      if position(cambio[1] in def) = 0 then
        raise exception 'guardar_catalogo() no es la que se esperaba: falta «%»', cambio[1];
      end if;
      def := replace(def, cambio[1], cambio[2]);
    end loop;
    execute def;
  end if;
end
$do$;
