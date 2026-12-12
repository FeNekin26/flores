-- 0007: gastos, cierre semanal, resumen financiero, ventas por dimensión e indicadores del panel.

create table public.gastos (
  id bigint generated always as identity primary key,
  descripcion text not null check (length(trim(descripcion)) > 0),
  categoria text not null check (categoria in ('Transporte','Combustible','Embalaje','Personal','Otros')),
  monto int not null check (monto > 0),
  fecha date not null default (now() at time zone 'America/Santiago')::date,
  metodo_pago text,
  observaciones text,
  usuario_id uuid default auth.uid(),
  creado_en timestamptz not null default now()
);
create index gastos_fecha_idx on public.gastos (fecha);

grant select, insert, update, delete on public.gastos to authenticated;
alter table public.gastos enable row level security;
create policy gastos_admin on public.gastos for all to authenticated
  using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');

-- Gastos + reposiciones de flores (solo admin; la vista corre como su dueño y filtra por rol).
create view public.v_gastos with (security_invoker = false) as
select 'gasto'::text as origen, g.id, g.descripcion, g.categoria, g.monto, g.fecha,
       g.metodo_pago, g.observaciones, false as solo_lectura
from public.gastos g
where public.rol_actual() = 'admin'
union all
select 'reposicion', m.id, p.nombre_producto, 'Compra de flores', m.cantidad * m.costo_unitario,
       (m.fecha at time zone 'America/Santiago')::date, null, m.motivo, true
from public.movimientos_stock m
join (select pr.id, t.nombre || ' ' || z.nombre as nombre_producto
        from public.productos pr join public.tipos_flor t on t.id = pr.tipo_id
        join public.tamanos_flor z on z.id = pr.tamano_id) p on p.id = m.producto_id
where m.tipo = 'reposicion' and public.rol_actual() = 'admin';
grant select on public.v_gastos to authenticated;

create function public.cerrar_semana(p_conservar bigint[] default '{}') returns bigint
language plpgsql security definer set search_path = public
as $$
declare v_semana bigint; v_nueva bigint;
begin
  if public.rol_actual() is distinct from 'admin' then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  v_semana := public.semana_actual();
  insert into public.movimientos_stock (producto_id, tipo, cantidad, costo_unitario, motivo, semana_id)
  select id, 'cierre_semanal', -stock_fisico, costo_adquisicion, 'Cierre semanal', v_semana
    from public.productos
   where stock_fisico > 0 and id <> all (coalesce(p_conservar, '{}'));
  update public.semanas_stock set cerrada_en = now(), cerrada_por = auth.uid() where id = v_semana;
  insert into public.semanas_stock default values returning id into v_nueva;
  return v_nueva;
end $$;

create function public.resumen_financiero(p_desde date, p_hasta date)
returns table(ventas bigint, cobrado bigint, pendiente bigint, costo_vendido bigint, ganancia_bruta bigint,
              gastos bigint, mermas bigint, ganancia_neta bigint, compras_flores bigint)
language plpgsql security definer set search_path = public
as $$
declare v_v bigint; v_c bigint; v_cobrado bigint; v_pend bigint; v_g bigint; v_m bigint; v_comp bigint;
begin
  if public.rol_actual() is distinct from 'admin' then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  select coalesce(sum(l.cantidad * l.precio_unitario), 0), coalesce(sum(l.cantidad * l.costo_unitario), 0)
    into v_v, v_c
    from public.lineas_pedido l join public.pedidos pe on pe.id = l.pedido_id
   where pe.estado <> 'cancelado' and pe.fecha_pedido between p_desde and p_hasta;
  select coalesce(sum(monto), 0) into v_cobrado from public.pagos where fecha between p_desde and p_hasta;
  select coalesce(sum(greatest(public.calc_saldo(pe.estado, pe.total, coalesce(pg.pagado, 0)::int), 0)), 0)
    into v_pend
    from public.pedidos pe
    left join (select pedido_id, sum(monto) as pagado from public.pagos group by pedido_id) pg on pg.pedido_id = pe.id
   where pe.estado <> 'cancelado' and pe.fecha_pedido between p_desde and p_hasta;
  select coalesce(sum(monto), 0) into v_g from public.gastos where fecha between p_desde and p_hasta;
  select coalesce(sum(abs(cantidad) * costo_unitario), 0) into v_m from public.movimientos_stock
   where tipo in ('merma','cierre_semanal')
     and (fecha at time zone 'America/Santiago')::date between p_desde and p_hasta;
  select coalesce(sum(cantidad * costo_unitario), 0) into v_comp from public.movimientos_stock
   where tipo = 'reposicion' and (fecha at time zone 'America/Santiago')::date between p_desde and p_hasta;
  return query select v_v, v_cobrado, v_pend, v_c, v_v - v_c, v_g, v_m, v_v - v_c - v_g - v_m, v_comp;
end $$;

create function public.ventas_por(p_dimension text, p_desde date, p_hasta date)
returns table(clave text, orden text, cantidad bigint, ventas bigint, ganancia_bruta bigint)
language plpgsql security definer set search_path = public
as $$
begin
  if public.rol_actual() is distinct from 'admin' then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  if p_dimension is null or p_dimension not in ('tipo','tamano','producto','ciudad','dia','semana','mes') then
    raise exception 'Dimensión no válida' using errcode = 'P0001';
  end if;
  return query
  select s.k, s.k, sum(s.cant)::bigint, sum(s.venta)::bigint, sum(s.venta - s.costo)::bigint
  from (
    select case p_dimension
             when 'tipo' then t.nombre when 'tamano' then z.nombre
             when 'producto' then t.nombre || ' ' || z.nombre
             when 'ciudad' then coalesce(ci.nombre, 'Sin ciudad')
             when 'dia' then to_char(pe.fecha_pedido, 'YYYY-MM-DD')
             when 'semana' then to_char(date_trunc('week', pe.fecha_pedido), 'YYYY-MM-DD')
             else to_char(pe.fecha_pedido, 'YYYY-MM') end as k,
           l.cantidad as cant, l.cantidad * l.precio_unitario as venta, l.cantidad * l.costo_unitario as costo
    from public.lineas_pedido l
    join public.pedidos pe on pe.id = l.pedido_id
    join public.productos pr on pr.id = l.producto_id
    join public.tipos_flor t on t.id = pr.tipo_id
    join public.tamanos_flor z on z.id = pr.tamano_id
    left join public.ciudades ci on ci.id = pe.ciudad_id
    where pe.estado <> 'cancelado' and pe.fecha_pedido between p_desde and p_hasta
  ) s
  group by s.k
  order by s.k;
end $$;

create function public.indicadores_panel(p_hoy date) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_rol text := public.rol_actual(); v_neta bigint;
begin
  if v_rol is null or v_rol not in ('admin','vendedor') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  if v_rol = 'admin' then
    select r.ganancia_neta into v_neta
      from public.resumen_financiero(date_trunc('month', p_hoy)::date,
                                     (date_trunc('month', p_hoy) + interval '1 month - 1 day')::date) r;
  end if;
  return jsonb_build_object(
    'pedidos_hoy', (select count(*) from public.pedidos where fecha_pedido = p_hoy and estado <> 'cancelado'),
    'pedidos_pendientes', (select count(*) from public.pedidos where estado in ('pendiente','preparado','listo')),
    'entregas_hoy_realizadas', (select count(*) from public.pedidos where fecha_entrega_efectiva = p_hoy),
    'entregas_pendientes', (select count(*) from public.pedidos
                             where estado in ('pendiente','preparado','listo') and fecha_entrega_programada <= p_hoy),
    'ventas_hoy', (select coalesce(sum(total), 0) from public.pedidos where fecha_pedido = p_hoy and estado <> 'cancelado'),
    'cobrado_hoy', (select coalesce(sum(monto), 0) from public.pagos where fecha = p_hoy),
    'pagos_pendientes', (select coalesce(sum(greatest(public.calc_saldo(pe.estado, pe.total, coalesce(pg.pagado, 0)::int), 0)), 0)
                           from public.pedidos pe
                           left join (select pedido_id, sum(monto) as pagado from public.pagos group by pedido_id) pg
                             on pg.pedido_id = pe.id
                          where pe.estado <> 'cancelado'),
    'ganancia_neta_mes', v_neta,
    'productos_stock_bajo', (select count(*) from public.v_stock where stock_bajo),
    'pedidos_falta_stock', (select count(*) from public.v_pedidos where falta_stock));
end $$;

grant execute on function public.cerrar_semana(bigint[]) to authenticated;
grant execute on function public.resumen_financiero(date, date) to authenticated;
grant execute on function public.ventas_por(text, date, date) to authenticated;
grant execute on function public.indicadores_panel(date) to authenticated;
