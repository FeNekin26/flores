-- 0016: importar clientes desde los contactos del teléfono (simula o inserta; los teléfonos ya existentes no se tocan).

create function public.importar_clientes(p_ciudad_id bigint, p_contactos jsonb, p_simular boolean)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_total int;
  v_nuevos int;
begin
  if public.rol_actual() is null or public.rol_actual() not in ('admin', 'vendedor') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  if p_contactos is null or jsonb_typeof(p_contactos) <> 'array' then
    raise exception 'Contactos no válidos' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_contactos) > 5000 then
    raise exception 'Máximo 5000 contactos por importación' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.ciudades where id = p_ciudad_id and activo) then
    raise exception 'Ciudad no válida' using errcode = 'P0001';
  end if;

  create temp table _imp on commit drop as
    select distinct on (telefono) btrim(nombre) as nombre, telefono
      from jsonb_to_recordset(p_contactos) as x(nombre text, telefono text)
     order by telefono;
  select count(*) into v_total from _imp;

  if p_simular then
    select count(*) into v_nuevos from _imp i
     where not exists (select 1 from public.clientes c where c.telefono = i.telefono);
  else
    with ins as (
      insert into public.clientes (nombre, telefono, ciudad_id)
      select nombre, telefono, p_ciudad_id from _imp
      on conflict (telefono) do nothing
      returning 1
    ) select count(*) into v_nuevos from ins;
  end if;
  drop table _imp;
  return jsonb_build_object('nuevos', v_nuevos, 'existentes', v_total - v_nuevos);
end $$;
grant execute on function public.importar_clientes(bigint, jsonb, boolean) to authenticated;
