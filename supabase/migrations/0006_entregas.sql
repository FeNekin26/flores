-- 0006: entregas (eventos, líneas por evento), registrar_entrega, v_entregas.

create table public.eventos_entrega (
  id uuid primary key,
  pedido_id bigint not null references public.pedidos (id) on delete restrict,
  estado text not null check (estado in ('pendiente','en_preparacion','en_reparto','entregado','no_entregado','reprogramado')),
  fecha date not null default (now() at time zone 'America/Santiago')::date,
  repartidor_id uuid references public.perfiles (id) on delete set null,
  motivo text,
  nueva_fecha date,
  usuario_id uuid default auth.uid(),
  creado_en timestamptz not null default now()
);
create index eventos_entrega_pedido_idx on public.eventos_entrega (pedido_id, creado_en);

create table public.lineas_evento_entrega (
  evento_id uuid not null references public.eventos_entrega (id) on delete cascade,
  linea_pedido_id bigint not null references public.lineas_pedido (id) on delete restrict,
  cantidad int not null check (cantidad > 0),
  primary key (evento_id, linea_pedido_id)
);

-- Valida que el repartidor sea un perfil activo con rol repartidor (null = sin repartidor).
create function public._validar_repartidor(p_id uuid) returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_id is not null and not exists (select 1 from public.perfiles where id = p_id and activo and rol = 'repartidor') then
    raise exception 'El repartidor no es válido' using errcode = 'P0001';
  end if;
end $$;
revoke all on function public._validar_repartidor(uuid) from public, authenticated;

-- crear_pedido / actualizar_pedido: igual que antes, validando repartidor_id.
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
  perform public._validar_repartidor(nullif(p->>'repartidor_id','')::uuid);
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
end $$;

-- ───────── registrar_entrega ─────────
create function public.registrar_entrega(
  p_evento_id uuid, p_pedido_id bigint, p_estado text, p_lineas jsonb default '[]',
  p_motivo text default null, p_nueva_fecha date default null,
  p_repartidor_id uuid default null, p_fecha date default null
) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_rol text := public.rol_actual();
  v_ped public.pedidos%rowtype;
  v_hoy date := (now() at time zone 'America/Santiago')::date;
  v_quien uuid; v_item jsonb; v_lid bigint; v_cant int; v_lin public.lineas_pedido%rowtype;
  v_vistas bigint[] := '{}'; v_n int := 0; v_ins int;
begin
  if v_rol is null or v_rol not in ('admin','vendedor','repartidor') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  if p_evento_id is null then
    raise exception 'Falta el identificador del evento' using errcode = 'P0001';
  end if;
  if p_estado is null or p_estado not in ('pendiente','en_preparacion','en_reparto','entregado','no_entregado','reprogramado') then
    raise exception 'Estado de entrega no válido' using errcode = 'P0001';
  end if;
  perform public._validar_repartidor(p_repartidor_id);

  select * into v_ped from public.pedidos where id = p_pedido_id for update;
  if not found then
    raise exception 'Pedido no encontrado' using errcode = 'P0001';
  end if;
  if v_rol = 'repartidor' and not (
       v_ped.repartidor_id = auth.uid()
       or (v_ped.repartidor_id is null and v_ped.fecha_entrega_programada <= v_hoy)) then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  -- idempotencia: el evento ya fue aplicado (reintento o doble envío)
  if exists (select 1 from public.eventos_entrega where id = p_evento_id) then
    return;
  end if;
  if v_ped.estado in ('entregado','cancelado') then
    raise exception 'El pedido ya está entregado o cancelado' using errcode = 'P0001';
  end if;
  if p_estado = 'no_entregado' and coalesce(trim(p_motivo), '') = '' then
    raise exception 'Indique el motivo de la no entrega' using errcode = 'P0001';
  end if;
  if p_estado = 'reprogramado' and (p_nueva_fecha is null or p_nueva_fecha < v_hoy) then
    raise exception 'Indique la nueva fecha de entrega' using errcode = 'P0001';
  end if;

  v_quien := case when v_rol = 'repartidor' then auth.uid() else p_repartidor_id end;

  insert into public.eventos_entrega (id, pedido_id, estado, fecha, repartidor_id, motivo, nueva_fecha)
  values (p_evento_id, p_pedido_id, p_estado, coalesce(p_fecha, v_hoy), v_quien,
          nullif(trim(p_motivo), ''), p_nueva_fecha)
  on conflict (id) do nothing;
  get diagnostics v_ins = row_count;
  if v_ins = 0 then return; end if;

  if p_estado = 'entregado' then
    if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
      p_lineas := coalesce((select jsonb_agg(jsonb_build_object('linea_id', id, 'cantidad', cantidad - cantidad_entregada))
                              from public.lineas_pedido where pedido_id = p_pedido_id and cantidad > cantidad_entregada), '[]');
    end if;
    for v_item in select * from jsonb_array_elements(p_lineas) loop
      v_lid := coalesce(v_item->>'linea_id', v_item->>'linea_pedido_id')::bigint;
      v_cant := (v_item->>'cantidad')::int;
      if v_cant is null or v_cant <= 0 then
        raise exception 'La cantidad debe ser mayor a cero' using errcode = 'P0001';
      end if;
      if v_lid = any (v_vistas) then
        raise exception 'Línea repetida en la entrega' using errcode = 'P0001';
      end if;
      v_vistas := v_vistas || v_lid;
      select * into v_lin from public.lineas_pedido where id = v_lid and pedido_id = p_pedido_id for update;
      if not found then
        raise exception 'Línea no encontrada' using errcode = 'P0001';
      end if;
      if v_cant > v_lin.cantidad - v_lin.cantidad_entregada then
        raise exception 'Se intenta entregar más de lo pendiente' using errcode = 'P0001';
      end if;
      update public.lineas_pedido set cantidad_entregada = cantidad_entregada + v_cant where id = v_lid;
      insert into public.lineas_evento_entrega (evento_id, linea_pedido_id, cantidad) values (p_evento_id, v_lid, v_cant);
      insert into public.movimientos_stock (producto_id, tipo, cantidad, costo_unitario, pedido_id, evento_entrega_id, linea_pedido_id, motivo)
      values (v_lin.producto_id, 'salida_entrega', -v_cant, v_lin.costo_unitario, p_pedido_id, p_evento_id, v_lid, 'Entrega de pedido');
      v_n := v_n + 1;
    end loop;
    if v_n = 0 then
      raise exception 'No hay nada pendiente por entregar' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.lineas_pedido where pedido_id = p_pedido_id and cantidad > cantidad_entregada) then
      update public.pedidos set estado = 'entregado', estado_entrega = 'entregado',
             fecha_entrega_efectiva = coalesce(p_fecha, v_hoy) where id = p_pedido_id;
    else
      update public.pedidos set estado_entrega = 'en_reparto' where id = p_pedido_id;
    end if;
  else
    update public.pedidos set estado_entrega = p_estado,
           fecha_entrega_programada = case when p_estado = 'reprogramado' then p_nueva_fecha else fecha_entrega_programada end
     where id = p_pedido_id;
  end if;

  if v_quien is not null and v_ped.repartidor_id is null then
    update public.pedidos set repartidor_id = v_quien where id = p_pedido_id;
  end if;
end $$;

-- ───────── cancelar_pedido: tras entrega parcial conserva lo entregado ─────────
create or replace function public.cancelar_pedido(p_pedido_id bigint, p_motivo text) returns int
language plpgsql security definer set search_path = public
as $$
declare
  v_estado text; v_pagado int; v_total int;
  v_hoy date := (now() at time zone 'America/Santiago')::date;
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
  select coalesce(sum(monto), 0)::int into v_pagado from public.pagos where pedido_id = p_pedido_id;

  if exists (select 1 from public.lineas_pedido where pedido_id = p_pedido_id and cantidad_entregada > 0) then
    -- entrega parcial: se conserva lo entregado; el pedido queda cerrado con lo ya entregado
    delete from public.lineas_pedido where pedido_id = p_pedido_id and cantidad_entregada = 0;
    update public.lineas_pedido set cantidad = cantidad_entregada where pedido_id = p_pedido_id;
    update public.pedidos set estado = 'entregado', estado_entrega = 'entregado',
           fecha_entrega_efectiva = coalesce(fecha_entrega_efectiva, v_hoy),
           motivo_cancelacion = nullif(trim(p_motivo), '')
     where id = p_pedido_id
     returning total into v_total;
    return greatest(v_pagado - v_total, 0);
  end if;

  update public.pedidos set estado = 'cancelado', motivo_cancelacion = nullif(trim(p_motivo), '')
   where id = p_pedido_id;
  return v_pagado;
end $$;

-- v_stock: las cantidades de inventario no son visibles para el repartidor.
create or replace view public.v_stock with (security_invoker = true) as
select p.id as producto_id, t.nombre as tipo, z.nombre as tamano, t.nombre || ' ' || z.nombre as nombre,
       p.stock_fisico as fisico,
       coalesce(r.reservado, 0)::int as reservado,
       (p.stock_fisico - coalesce(r.reservado, 0))::int as disponible,
       p.umbral_stock_bajo as umbral,
       (p.stock_fisico - coalesce(r.reservado, 0)) <= p.umbral_stock_bajo as stock_bajo,
       p.costo_adquisicion as costo, p.precio_venta as precio
from public.productos p
join public.tipos_flor t on t.id = p.tipo_id
join public.tamanos_flor z on z.id = p.tamano_id
left join (
  select l.producto_id, sum(l.cantidad - l.cantidad_entregada) as reservado
  from public.lineas_pedido l join public.pedidos pe on pe.id = l.pedido_id
  where pe.estado not in ('entregado','cancelado')
  group by l.producto_id
) r on r.producto_id = p.id
where public.rol_actual() in ('admin','vendedor')
  and (p.activo or coalesce(r.reservado, 0) > 0);

-- Lógica de saldo / estado de pago compartida por v_pedidos y v_entregas.
create function public.calc_saldo(p_estado text, p_total int, p_pagado int) returns int
language sql immutable
as $$ select case when p_estado = 'cancelado' then -p_pagado else p_total - p_pagado end $$;

create function public.calc_estado_pago(p_estado text, p_total int, p_pagado int) returns text
language sql immutable
as $$
  select case when p_estado = 'cancelado' then (case when p_pagado > 0 then 'a_favor' else 'anulado' end)
              when p_pagado = 0 then 'pendiente'
              when p_pagado > p_total then 'a_favor'
              when p_pagado < p_total then 'parcial'
              else 'pagado' end
$$;
grant execute on function public.calc_saldo(text, int, int), public.calc_estado_pago(text, int, int) to authenticated;

create or replace view public.v_pedidos with (security_invoker = true) as
select pe.*, c.nombre as cliente_nombre, ci.nombre as ciudad_nombre,
       exists (
         select 1 from public.lineas_pedido l join public.v_stock s on s.producto_id = l.producto_id
         where pe.estado not in ('entregado','cancelado')
           and l.pedido_id = pe.id and l.cantidad > l.cantidad_entregada and s.disponible < 0
       ) as falta_stock,
       coalesce(pg.pagado, 0)::int as pagado,
       public.calc_saldo(pe.estado, pe.total, coalesce(pg.pagado, 0)::int) as saldo,
       public.calc_estado_pago(pe.estado, pe.total, coalesce(pg.pagado, 0)::int) as estado_pago
from public.pedidos pe
join public.clientes c on c.id = pe.cliente_id
left join public.ciudades ci on ci.id = pe.ciudad_id
left join (select pedido_id, sum(monto) as pagado from public.pagos group by pedido_id) pg on pg.pedido_id = pe.id;

-- ───────── v_entregas ─────────
-- Owner rights (security_invoker = false): el repartidor no lee pedidos; el filtro por rol va aquí.
create view public.v_entregas with (security_invoker = false) as
select vp.id as pedido_id, vp.numero, c.nombre as cliente_nombre, c.telefono as cliente_telefono,
       ci.nombre as ciudad, vp.direccion_entrega as direccion,
       (select coalesce(jsonb_agg(jsonb_build_object(
                'linea_id', l.id, 'producto', t.nombre || ' ' || z.nombre, 'cantidad', l.cantidad,
                'entregada', l.cantidad_entregada, 'pendiente', l.cantidad - l.cantidad_entregada) order by l.id), '[]')
          from public.lineas_pedido l
          join public.productos pr on pr.id = l.producto_id
          join public.tipos_flor t on t.id = pr.tipo_id
          join public.tamanos_flor z on z.id = pr.tamano_id
         where l.pedido_id = vp.id) as lineas,
       vp.total,
       public.calc_estado_pago(vp.estado, vp.total, coalesce(pg.pagado, 0)::int) as estado_pago,
       public.calc_saldo(vp.estado, vp.total, coalesce(pg.pagado, 0)::int) as saldo,
       vp.fecha_entrega_programada, vp.observaciones,
       vp.estado, vp.estado_entrega, rp.nombre as repartidor, vp.repartidor_id,
       (select e.motivo from public.eventos_entrega e
         where e.pedido_id = vp.id and e.motivo is not null order by e.creado_en desc, e.id limit 1) as ultimo_motivo
from public.pedidos vp
join public.clientes c on c.id = vp.cliente_id
left join public.ciudades ci on ci.id = vp.ciudad_id
left join public.perfiles rp on rp.id = vp.repartidor_id
left join (select pedido_id, sum(monto) as pagado from public.pagos group by pedido_id) pg on pg.pedido_id = vp.id
where public.rol_actual() in ('admin','vendedor')
   or (public.rol_actual() = 'repartidor' and vp.estado <> 'cancelado'
       and ((vp.repartidor_id = auth.uid()
             and (vp.estado <> 'entregado'
                  or vp.fecha_entrega_efectiva = (now() at time zone 'America/Santiago')::date))
            or (vp.repartidor_id is null and vp.estado <> 'entregado'
                and vp.fecha_entrega_programada <= (now() at time zone 'America/Santiago')::date)));

-- ───────── privilegios y RLS ─────────
grant select on public.v_entregas to authenticated;
grant select on public.eventos_entrega, public.lineas_evento_entrega to authenticated;
revoke insert, update, delete on public.eventos_entrega, public.lineas_evento_entrega from authenticated;
grant execute on function public.registrar_entrega(uuid, bigint, text, jsonb, text, date, uuid, date) to authenticated;
grant execute on function public.crear_pedido(jsonb) to authenticated;
grant execute on function public.actualizar_pedido(bigint, jsonb) to authenticated;
grant execute on function public.cancelar_pedido(bigint, text) to authenticated;

alter table public.eventos_entrega enable row level security;
alter table public.lineas_evento_entrega enable row level security;
create policy eventos_entrega_select on public.eventos_entrega for select to authenticated
  using (public.rol_actual() in ('admin','vendedor'));
create policy lineas_evento_entrega_select on public.lineas_evento_entrega for select to authenticated
  using (public.rol_actual() in ('admin','vendedor'));
