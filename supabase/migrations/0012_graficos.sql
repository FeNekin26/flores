-- 0012: datos de los gráficos del panel.

create function public.graficos_panel(p_hoy date) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_rol text := public.rol_actual();
  v_mes0 date := (date_trunc('month', p_hoy) - interval '5 months')::date;
  v_desde date := p_hoy - 29;
  v_ventas jsonb; v_ganancia jsonb;
begin
  if v_rol is null or v_rol not in ('admin','vendedor') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;

  select jsonb_agg(jsonb_build_object('clave', to_char(m.mes, 'YYYY-MM'), 'valor', coalesce(v.total, 0)) order by m.mes)
    into v_ventas
    from generate_series(v_mes0, date_trunc('month', p_hoy)::date, interval '1 month') as m(mes)
    left join (select date_trunc('month', fecha_pedido)::date as mes, sum(total)::bigint as total
                 from public.pedidos
                where estado <> 'cancelado' and fecha_pedido >= v_mes0 and fecha_pedido <= p_hoy
                group by 1) v on v.mes = m.mes::date;

  if v_rol = 'admin' then
    select jsonb_agg(jsonb_build_object('clave', to_char(m.mes, 'YYYY-MM'), 'valor', r.ganancia_neta) order by m.mes)
      into v_ganancia
      from generate_series(v_mes0, date_trunc('month', p_hoy)::date, interval '1 month') as m(mes)
      cross join lateral public.resumen_financiero(
        m.mes::date, (m.mes + interval '1 month - 1 day')::date) r;
  end if;

  return jsonb_build_object(
    'ventas_meses', v_ventas,
    'ganancia_meses', v_ganancia,
    'top_productos', coalesce((
      select jsonb_agg(jsonb_build_object('clave', s.nombre, 'valor', s.cant) order by s.cant desc, s.nombre)
        from (select t.nombre || ' ' || z.nombre as nombre, sum(l.cantidad)::bigint as cant
                from public.lineas_pedido l
                join public.pedidos pe on pe.id = l.pedido_id
                join public.productos pr on pr.id = l.producto_id
                join public.tipos_flor t on t.id = pr.tipo_id
                join public.tamanos_flor z on z.id = pr.tamano_id
               where pe.estado <> 'cancelado' and pe.fecha_pedido between v_desde and p_hoy
               group by 1 order by cant desc, nombre limit 5) s), '[]'::jsonb),
    'ventas_ciudad', coalesce((
      select jsonb_agg(jsonb_build_object('clave', s.ciudad, 'valor', s.ventas) order by s.ventas desc, s.ciudad)
        from (select coalesce(ci.nombre, 'Sin ciudad') as ciudad, sum(pe.total)::bigint as ventas
                from public.pedidos pe left join public.ciudades ci on ci.id = pe.ciudad_id
               where pe.estado <> 'cancelado' and pe.fecha_pedido between v_desde and p_hoy
               group by 1) s), '[]'::jsonb),
    'pedidos_estado', coalesce((
      select jsonb_agg(jsonb_build_object('clave', s.estado, 'valor', s.n) order by s.n desc, s.estado)
        from (select estado::text as estado, count(*)::bigint as n
                from public.pedidos where fecha_pedido between v_desde and p_hoy
               group by 1) s), '[]'::jsonb));
end $$;

grant execute on function public.graficos_panel(date) to authenticated;
