-- 0014: equipo con teléfono para los botones de WhatsApp (la RLS de perfiles no deja a no-admin leer a otros).

create function public.equipo_whatsapp() returns table (id uuid, nombre text, rol text, telefono text)
language plpgsql stable security definer set search_path = public
as $$
begin
  if public.rol_actual() is null then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  return query
    select p.id, p.nombre, p.rol, p.telefono
      from public.perfiles p
     where p.activo and nullif(btrim(p.telefono), '') is not null
     order by p.nombre;
end $$;
grant execute on function public.equipo_whatsapp() to authenticated;
