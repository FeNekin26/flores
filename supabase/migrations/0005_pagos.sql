-- 0005: pagos, saldo y estado de pago en v_pedidos.

-- Formato CLP independiente de lc_numeric: 20000 → '$20.000', -3000 → '-$3.000'
create function public.formato_clp(p_monto int) returns text
language sql immutable
as $$
  select case when p_monto < 0 then '-' else '' end || '$' ||
         replace(to_char(abs(p_monto::bigint), 'FM999G999G999G999'), ',', '.')
$$;
grant execute on function public.formato_clp(int) to authenticated;

create table public.pagos (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references public.pedidos (id) on delete restrict,
  monto int not null check (monto <> 0),
  metodo text not null check (length(trim(metodo)) > 0),
  tipo text not null check (tipo in ('anticipo','parcial','total','devolucion')),
  fecha date not null default (now() at time zone 'America/Santiago')::date,
  nota text,
  usuario_id uuid default auth.uid(),
  creado_en timestamptz not null default now()
);
create index pagos_pedido_idx on public.pagos (pedido_id);
create index pagos_fecha_idx on public.pagos (fecha);

-- Lógica compartida (sin chequeo de rol; solo la invocan RPC ya autorizadas).
create function public._registrar_pago(
  p_pedido_id bigint, p_monto int, p_metodo text, p_tipo text, p_fecha date, p_nota text
) returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_ped record; v_pagado int; v_id bigint;
begin
  if p_tipo is null or p_tipo not in ('anticipo','parcial','total','devolucion') then
    raise exception 'Tipo de pago no válido' using errcode = 'P0001';
  end if;
  if p_monto is null or p_monto <= 0 then
    raise exception 'El monto debe ser mayor a cero' using errcode = 'P0001';
  end if;
  if p_metodo is null or length(trim(p_metodo)) = 0 then
    raise exception 'Indique el método de pago' using errcode = 'P0001';
  end if;
  select id, total, estado into v_ped from public.pedidos where id = p_pedido_id for update;
  if not found then
    raise exception 'Pedido no encontrado' using errcode = 'P0001';
  end if;
  select coalesce(sum(monto), 0) into v_pagado from public.pagos where pedido_id = p_pedido_id;

  if p_tipo = 'devolucion' then
    if p_monto > v_pagado then
      raise exception 'La devolución supera lo pagado (%)', public.formato_clp(v_pagado) using errcode = 'P0001';
    end if;
  else
    if v_ped.estado = 'cancelado' then
      raise exception 'No se puede registrar un pago en un pedido cancelado' using errcode = 'P0001';
    end if;
    if p_monto > v_ped.total - v_pagado then
      raise exception 'El pago supera el saldo pendiente (%)', public.formato_clp(v_ped.total - v_pagado)
        using errcode = 'P0001';
    end if;
  end if;

  insert into public.pagos (pedido_id, monto, metodo, tipo, fecha, nota)
  values (p_pedido_id, case when p_tipo = 'devolucion' then -p_monto else p_monto end, trim(p_metodo), p_tipo,
          coalesce(p_fecha, (now() at time zone 'America/Santiago')::date), nullif(trim(p_nota), ''))
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public._registrar_pago(bigint, int, text, text, date, text) from public, authenticated;

create function public.registrar_pago(
  p_pedido_id bigint, p_monto int, p_metodo text, p_tipo text,
  p_fecha date default null, p_nota text default null
) returns bigint
language plpgsql security definer set search_path = public
as $$
begin
  if public.rol_actual() is null or public.rol_actual() not in ('admin','vendedor') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  return public._registrar_pago(p_pedido_id, p_monto, p_metodo, p_tipo, p_fecha, p_nota);
end $$;
grant execute on function public.registrar_pago(bigint, int, text, text, date, text) to authenticated;

-- ───────── v_pedidos: pagado, saldo, estado_pago (columnas nuevas al final) ─────────
create or replace view public.v_pedidos with (security_invoker = true) as
select pe.*, c.nombre as cliente_nombre, ci.nombre as ciudad_nombre,
       exists (
         select 1 from public.lineas_pedido l join public.v_stock s on s.producto_id = l.producto_id
         where pe.estado not in ('entregado','cancelado')
           and l.pedido_id = pe.id and l.cantidad > l.cantidad_entregada and s.disponible < 0
       ) as falta_stock,
       coalesce(pg.pagado, 0)::int as pagado,
       case when pe.estado = 'cancelado' then -coalesce(pg.pagado, 0)
            else pe.total - coalesce(pg.pagado, 0) end::int as saldo,
       case when pe.estado = 'cancelado' then (case when coalesce(pg.pagado, 0) > 0 then 'a_favor' else 'anulado' end)
            when coalesce(pg.pagado, 0) = 0 then 'pendiente'
            when pg.pagado < pe.total then 'parcial'
            else 'pagado' end as estado_pago
from public.pedidos pe
join public.clientes c on c.id = pe.cliente_id
left join public.ciudades ci on ci.id = pe.ciudad_id
left join (select pedido_id, sum(monto) as pagado from public.pagos group by pedido_id) pg on pg.pedido_id = pe.id;

-- ───────── crear_pedido: registra pago_inicial ─────────
create or replace function public.crear_pedido(p jsonb) returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_id bigint; v_sol uuid := (p->>'solicitud_id')::uuid; v_linea jsonb; v_prod record;
  v_fecha date := (p->>'fecha_entrega_programada')::date;
  v_hoy date := (now() at time zone 'America/Santiago')::date;
  v_cant int; v_pi jsonb := p->'pago_inicial';
begin
  if public.rol_actual() is null or public.rol_actual() not in ('admin','vendedor') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  if v_sol is null then
    raise exception 'Falta el identificador de la solicitud' using errcode = 'P0001';
  end if;
  -- serializa reintentos simultáneos con el mismo solicitud_id
  perform pg_advisory_xact_lock(hashtextextended(v_sol::text, 0));
  select id into v_id from public.pedidos where solicitud_id = v_sol;
  if found then return v_id; end if;

  if jsonb_typeof(p->'lineas') is distinct from 'array' or jsonb_array_length(p->'lineas') = 0 then
    raise exception 'El pedido debe tener al menos un producto' using errcode = 'P0001';
  end if;
  if v_fecha is null or v_fecha < v_hoy then
    raise exception 'La fecha de entrega no puede ser anterior a la fecha del pedido' using errcode = 'P0001';
  end if;

  insert into public.pedidos (solicitud_id, cliente_id, telefono, ciudad_id, direccion_entrega,
                              fecha_pedido, fecha_entrega_programada, metodo_pago, repartidor_id, observaciones)
  values (v_sol, (p->>'cliente_id')::bigint, p->>'telefono', (p->>'ciudad_id')::bigint, p->>'direccion_entrega',
          v_hoy, v_fecha, p->>'metodo_pago', nullif(p->>'repartidor_id','')::uuid, nullif(p->>'observaciones',''))
  returning id into v_id;

  for v_linea in select * from jsonb_array_elements(p->'lineas') loop
    v_cant := (v_linea->>'cantidad')::int;
    if v_cant is null or v_cant <= 0 then
      raise exception 'La cantidad debe ser mayor a cero' using errcode = 'P0001';
    end if;
    select id, activo, precio_venta, costo_adquisicion into v_prod
      from public.productos where id = (v_linea->>'producto_id')::bigint;
    if not found or not v_prod.activo then
      raise exception 'El producto no está disponible' using errcode = 'P0001';
    end if;
    insert into public.lineas_pedido (pedido_id, producto_id, cantidad, precio_unitario, costo_unitario)
    values (v_id, v_prod.id, v_cant, coalesce((v_linea->>'precio_unitario')::int, v_prod.precio_venta), v_prod.costo_adquisicion);
  end loop;

  -- pago_inicial: {monto, metodo?, tipo?, fecha?, nota?}
  if jsonb_typeof(v_pi) = 'object' and coalesce((v_pi->>'monto')::int, 0) > 0 then
    perform public._registrar_pago(v_id, (v_pi->>'monto')::int,
      coalesce(nullif(v_pi->>'metodo',''), p->>'metodo_pago'),
      coalesce(nullif(v_pi->>'tipo',''), 'anticipo'),
      nullif(v_pi->>'fecha','')::date, v_pi->>'nota');
  end if;
  return v_id;
end $$;

-- ───────── cancelar_pedido: devuelve Σ pagos ─────────
create or replace function public.cancelar_pedido(p_pedido_id bigint, p_motivo text) returns int
language plpgsql security definer set search_path = public
as $$
declare v_estado text;
begin
  if public.rol_actual() is null or public.rol_actual() not in ('admin','vendedor') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  select estado into v_estado from public.pedidos where id = p_pedido_id for update;
  if not found then
    raise exception 'Pedido no encontrado' using errcode = 'P0001';
  end if;
  if v_estado in ('entregado','cancelado') then
    raise exception 'No se puede cancelar un pedido entregado o cancelado' using errcode = 'P0001';
  end if;
  update public.pedidos set estado = 'cancelado', motivo_cancelacion = nullif(trim(p_motivo), '')
   where id = p_pedido_id;
  return (select coalesce(sum(monto), 0)::int from public.pagos where pedido_id = p_pedido_id);
end $$;

-- ───────── privilegios y RLS ─────────
grant select on public.pagos to authenticated;
revoke insert, update, delete on public.pagos from authenticated;
alter table public.pagos enable row level security;
create policy pagos_select on public.pagos for select to authenticated
  using (public.rol_actual() in ('admin','vendedor'));
