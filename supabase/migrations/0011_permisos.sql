-- Permisos: Supabase concede EXECUTE a anon por defecto a nivel de esquema (pg_default_acl),
-- cosa que el alter default privileges global de 0002 no puede quitar.
alter default privileges in schema public revoke execute on functions from anon, public;
revoke execute on all functions in schema public from anon, public;

-- authenticated: solo RPCs y ayudantes públicos (no funciones _internas ni triggers).
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname, p.prorettype = 'trigger'::regtype as es_trigger
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    if f.proname like '\_%' or f.es_trigger then
      execute format('revoke execute on function %s from authenticated', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

alter default privileges in schema public revoke execute on functions from authenticated;
revoke truncate, trigger, references on all tables in schema public from authenticated;
alter default privileges in schema public revoke truncate, trigger, references on tables from authenticated;

-- actualizar_pedido: cierra el pedido si todas las líneas quedan en lo ya entregado
create or replace function public.actualizar_pedido(p_pedido_id bigint, p jsonb) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_ped public.pedidos%rowtype; v_linea jsonb; v_ids bigint[] := '{}'; v_lid bigint;
  v_ent int; v_cant int; v_prod record; v_ex public.lineas_pedido%rowtype;
begin
  if public.rol_actual() is null or public.rol_actual() not in ('admin','vendedor') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  if p ? 'repartidor_id' then
    perform public._validar_repartidor(nullif(p->>'repartidor_id','')::uuid);
  end if;
  select * into v_ped from public.pedidos where id = p_pedido_id for update;
  if not found then
    raise exception 'Pedido no encontrado' using errcode = 'P0001';
  end if;
  if v_ped.estado not in ('pendiente','preparado','listo') then
    raise exception 'No se puede modificar un pedido entregado o cancelado' using errcode = 'P0001';
  end if;

  if p ? 'fecha_entrega_programada' and (p->>'fecha_entrega_programada')::date < v_ped.fecha_pedido then
    raise exception 'La fecha de entrega no puede ser anterior a la fecha del pedido' using errcode = 'P0001';
  end if;
  update public.pedidos set
    cliente_id = coalesce((p->>'cliente_id')::bigint, cliente_id),
    telefono = case when p ? 'telefono' then p->>'telefono' else telefono end,
    ciudad_id = case when p ? 'ciudad_id' then (p->>'ciudad_id')::bigint else ciudad_id end,
    direccion_entrega = coalesce(nullif(p->>'direccion_entrega',''), direccion_entrega),
    fecha_entrega_programada = coalesce((p->>'fecha_entrega_programada')::date, fecha_entrega_programada),
    metodo_pago = case when p ? 'metodo_pago' then p->>'metodo_pago' else metodo_pago end,
    repartidor_id = case when p ? 'repartidor_id' then nullif(p->>'repartidor_id','')::uuid else repartidor_id end,
    observaciones = case when p ? 'observaciones' then nullif(p->>'observaciones','') else observaciones end
  where id = p_pedido_id;

  if p ? 'lineas' then
    for v_linea in select * from jsonb_array_elements(p->'lineas') loop
      v_cant := (v_linea->>'cantidad')::int;
      if v_cant is null or v_cant <= 0 then
        raise exception 'La cantidad debe ser mayor a cero' using errcode = 'P0001';
      end if;
      v_lid := nullif(v_linea->>'id','')::bigint;
      if v_lid is not null then
        select * into v_ex from public.lineas_pedido where id = v_lid and pedido_id = p_pedido_id for update;
        if not found then
          raise exception 'Línea no encontrada' using errcode = 'P0001';
        end if;
        if v_cant < v_ex.cantidad_entregada then
          raise exception 'La cantidad no puede ser menor a lo ya entregado (%)', v_ex.cantidad_entregada using errcode = 'P0001';
        end if;
        update public.lineas_pedido set cantidad = v_cant,
          precio_unitario = coalesce((v_linea->>'precio_unitario')::int, precio_unitario)
         where id = v_lid;
        v_ids := v_ids || v_lid;
      else
        select id, activo, precio_venta, costo_adquisicion into v_prod
          from public.productos where id = (v_linea->>'producto_id')::bigint;
        if not found or not v_prod.activo then
          raise exception 'El producto no está disponible' using errcode = 'P0001';
        end if;
        insert into public.lineas_pedido (pedido_id, producto_id, cantidad, precio_unitario, costo_unitario)
        values (p_pedido_id, v_prod.id, v_cant, coalesce((v_linea->>'precio_unitario')::int, v_prod.precio_venta), v_prod.costo_adquisicion)
        returning id into v_lid;
        v_ids := v_ids || v_lid;
      end if;
    end loop;
    -- líneas omitidas: se borran solo si no tienen entregas
    if exists (select 1 from public.lineas_pedido
               where pedido_id = p_pedido_id and id <> all (v_ids) and cantidad_entregada > 0) then
      raise exception 'No se puede quitar un producto ya entregado' using errcode = 'P0001';
    end if;
    delete from public.lineas_pedido where pedido_id = p_pedido_id and id <> all (v_ids);
    if not exists (select 1 from public.lineas_pedido where pedido_id = p_pedido_id) then
      raise exception 'El pedido debe tener al menos un producto' using errcode = 'P0001';
    end if;
  end if;

  -- si ya no queda nada pendiente (todas las líneas editadas a lo entregado), el pedido queda entregado
  if exists (select 1 from public.lineas_pedido where pedido_id = p_pedido_id)
     and not exists (select 1 from public.lineas_pedido where pedido_id = p_pedido_id and cantidad > cantidad_entregada) then
    update public.pedidos set estado = 'entregado', estado_entrega = 'entregado',
      fecha_entrega_efectiva = coalesce(fecha_entrega_efectiva, (now() at time zone 'America/Santiago')::date)
     where id = p_pedido_id;
  end if;
end $$;
