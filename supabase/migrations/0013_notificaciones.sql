-- 0013: avisos de la campana de la barra superior.

create function public.notificaciones(p_hoy date) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_rol text := public.rol_actual();
  v_dias int;
  v_prox bigint; v_atr bigint; v_saldo bigint := 0; v_stock bigint := 0; v_falta bigint := 0;
begin
  if v_rol is null then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  select dias_alerta_entrega into v_dias from public.configuracion where id = 1;

  select count(*) filter (where fecha_entrega_programada between p_hoy and p_hoy + v_dias),
         count(*) filter (where fecha_entrega_programada < p_hoy)
    into v_prox, v_atr
    from public.pedidos
   where estado in ('pendiente','preparado','listo')
     and (v_rol <> 'repartidor' or repartidor_id is null or repartidor_id = auth.uid());

  if v_rol in ('admin','vendedor') then
    select count(*) into v_saldo
      from public.pedidos pe
      left join (select pedido_id, sum(monto) as pagado from public.pagos group by pedido_id) pg on pg.pedido_id = pe.id
     where pe.estado = 'entregado' and public.calc_saldo(pe.estado, pe.total, coalesce(pg.pagado, 0)::int) > 0;
    select count(*) into v_stock from public.v_stock where stock_bajo;
    select count(*) into v_falta from public.v_pedidos where falta_stock;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object('tipo', t.tipo, 'cantidad', t.cantidad) order by t.ord)
      from (values (1, 'entregas_proximas', v_prox), (2, 'entregas_atrasadas', v_atr),
                   (3, 'saldo_pendiente', v_saldo), (4, 'stock_bajo', v_stock), (5, 'falta_stock', v_falta))
           as t(ord, tipo, cantidad)
     where t.cantidad > 0), '[]'::jsonb);
end $$;
grant execute on function public.notificaciones(date) to authenticated;
