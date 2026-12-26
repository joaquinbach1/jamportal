-- ============================================================
-- 37 — quién ya entró, también con Google
-- ------------------------------------------------------------
-- Quien entra con Google (Auth0) no queda en auth.users, así que en
-- Datos → Miembros seguía figurando como que nunca entró. La app avisa
-- al volver de Google y se anota acá la primera vez.
-- ============================================================

alter table miembro add column if not exists entro_en timestamptz;

create or replace function anotar_entrada() returns void
language sql security definer set search_path = public, pg_temp as $fn$
  update miembro set entro_en = now()
   where lower(email) = mi_email() and mi_email() <> '' and entro_en is null
$fn$;
revoke all on function anotar_entrada() from public, anon;
grant execute on function anotar_entrada() to authenticated;

create or replace function listar_miembros()
returns table (email text, admin boolean, alta timestamptz, tiene_cuenta boolean, soy_yo boolean)
language plpgsql security definer set search_path = public, auth, pg_temp as $fn$
begin
  if not soy_admin() then
    raise exception 'Solo un admin puede ver la lista de miembros'
      using errcode = 'PT403';
  end if;
  return query
    select m.email, m.admin, m.alta,
           m.entro_en is not null
             or exists (select 1 from auth.users u where lower(u.email) = lower(m.email)),
           lower(m.email) = mi_email()
    from miembro m
    order by m.admin desc, m.alta;
end $fn$;
