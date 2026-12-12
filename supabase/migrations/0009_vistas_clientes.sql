-- 0009: vistas y funciones para la ficha de clientes.
-- Total comprado y deuda excluyen pedidos cancelados; deuda = Σ saldos positivos.

create view public.v_clientes with (security_invoker = true) as
select c.id, c.nombre, c.telefono, c.ciudad_id, ci.nombre as ciudad, c.direccion, c.observaciones,
       coalesce(sum(p.total) filter (where p.estado <> 'cancelado'), 0)::bigint as total_comprado,
       coalesce(sum(greatest(public.calc_saldo(p.estado, p.total, coalesce(pg.pagado, 0)::int), 0))
                filter (where p.estado <> 'cancelado'), 0)::bigint as deuda,
       count(p.id) filter (where p.estado <> 'cancelado') as pedidos_count,
       max(p.fecha_pedido) filter (where p.estado <> 'cancelado') as ultimo_pedido
from public.clientes c
join public.ciudades ci on ci.id = c.ciudad_id
left join public.pedidos p on p.cliente_id = c.id
left join (select pedido_id, sum(monto) as pagado from public.pagos group by pedido_id) pg on pg.pedido_id = p.id
group by c.id, ci.nombre;
grant select on public.v_clientes to authenticated;

create function public.productos_habituales(p_cliente_id bigint)
returns table (producto text, cantidad bigint, veces bigint)
language sql stable security invoker set search_path = public
as $$
  select t.nombre || ' ' || z.nombre, sum(l.cantidad)::bigint, count(distinct p.id)
  from public.pedidos p
  join public.lineas_pedido l on l.pedido_id = p.id
  join public.productos pr on pr.id = l.producto_id
  join public.tipos_flor t on t.id = pr.tipo_id
  join public.tamanos_flor z on z.id = pr.tamano_id
  where p.cliente_id = p_cliente_id and p.estado <> 'cancelado'
  group by t.nombre, z.nombre
  order by sum(l.cantidad) desc, t.nombre, z.nombre
$$;

create function public.compras_cliente(p_cliente_id bigint, p_desde date, p_hasta date)
returns table (total bigint, pedidos bigint)
language sql stable security invoker set search_path = public
as $$
  select coalesce(sum(p.total), 0)::bigint, count(*)
  from public.pedidos p
  where p.cliente_id = p_cliente_id and p.estado <> 'cancelado'
    and p.fecha_pedido between p_desde and p_hasta
$$;

grant execute on function public.productos_habituales(bigint), public.compras_cliente(bigint, date, date) to authenticated;
