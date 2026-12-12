-- 0004: pedidos, líneas, reservas de stock y vistas de stock disponible.

create table public.pedidos (
  id bigint generated always as identity primary key,
  numero bigint generated always as identity unique,
  solicitud_id uuid not null unique,
  cliente_id bigint not null references public.clientes (id) on delete restrict,
  telefono text,
  ciudad_id bigint references public.ciudades (id) on delete restrict,
  direccion_entrega text not null check (length(trim(direccion_entrega)) > 0),
  fecha_pedido date not null default (now() at time zone 'America/Santiago')::date,
  fecha_entrega_programada date not null,
  fecha_entrega_efectiva date,
  estado text not null default 'pendiente'
    check (estado in ('pendiente','preparado','listo','entregado','cancelado')),
  estado_entrega text not null default 'pendiente'
    check (estado_entrega in ('pendiente','en_preparacion','en_reparto','entregado','no_entregado','reprogramado')),
  metodo_pago text,
  repartidor_id uuid references public.perfiles (id) on delete set null,
  observaciones text,
  motivo_cancelacion text,
  total int not null default 0,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  constraint pedidos_fecha_entrega_ck check (fecha_entrega_programada >= fecha_pedido)
);
create index pedidos_cliente_idx on public.pedidos (cliente_id);
create index pedidos_estado_idx on public.pedidos (estado);
create index pedidos_entrega_idx on public.pedidos (fecha_entrega_programada);

create table public.lineas_pedido (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references public.pedidos (id) on delete cascade,
  producto_id bigint not null references public.productos (id) on delete restrict,
  cantidad int not null check (cantidad > 0),
  precio_unitario int not null check (precio_unitario >= 0),
  costo_unitario int not null check (costo_unitario >= 0),
  cantidad_entregada int not null default 0,
  subtotal int generated always as (cantidad * precio_unitario) stored,
  constraint lineas_entregada_ck check (cantidad_entregada >= 0 and cantidad_entregada <= cantidad)
);
create index lineas_pedido_pedido_idx on public.lineas_pedido (pedido_id);
create index lineas_pedido_producto_idx on public.lineas_pedido (producto_id);

alter table public.movimientos_stock
  add constraint movimientos_stock_pedido_fk foreign key (pedido_id) references public.pedidos (id) on delete restrict,
  add constraint movimientos_stock_linea_fk foreign key (linea_pedido_id) references public.lineas_pedido (id) on delete restrict;

-- total = Σ subtotal
create function public.recalcular_total_pedido() returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_id bigint := coalesce(new.pedido_id, old.pedido_id);
begin
  update public.pedidos set total = coalesce((select sum(subtotal) from public.lineas_pedido where pedido_id = v_id), 0)
   where id = v_id;
  return null;
end $$;
create trigger lineas_pedido_total after insert or update or delete on public.lineas_pedido
  for each row execute function public.recalcular_total_pedido();

-- ───────── vistas ─────────
create view public.v_stock with (security_invoker = true) as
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
where p.activo or coalesce(r.reservado, 0) > 0;

create view public.v_pedidos with (security_invoker = true) as
select pe.*, c.nombre as cliente_nombre, ci.nombre as ciudad_nombre,
       exists (
         select 1 from public.lineas_pedido l join public.v_stock s on s.producto_id = l.producto_id
         where pe.estado not in ('entregado','cancelado')
           and l.pedido_id = pe.id and l.cantidad > l.cantidad_entregada and s.disponible < 0
       ) as falta_stock
from public.pedidos pe
join public.clientes c on c.id = pe.cliente_id
left join public.ciudades ci on ci.id = pe.ciudad_id;

-- ───────── RPC ─────────
create function public.crear_pedido(p jsonb) returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_id bigint; v_sol uuid := (p->>'solicitud_id')::uuid; v_linea jsonb; v_prod record;
  v_fecha date := (p->>'fecha_entrega_programada')::date;
  v_hoy date := (now() at time zone 'America/Santiago')::date;
  v_cant int;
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
  -- pago_inicial: lo registra la Tarea 6.
  return v_id;
end $$;

create function public.actualizar_pedido(p_pedido_id bigint, p jsonb) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_ped public.pedidos%rowtype; v_linea jsonb; v_ids bigint[] := '{}'; v_lid bigint;
  v_ent int; v_cant int; v_prod record; v_ex public.lineas_pedido%rowtype;
begin
  if public.rol_actual() is null or public.rol_actual() not in ('admin','vendedor') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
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

create function public.cambiar_estado_pedido(p_pedido_id bigint, p_estado text) returns void
language plpgsql security definer set search_path = public
as $$
declare v_estado text;
begin
  if public.rol_actual() is null or public.rol_actual() not in ('admin','vendedor') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  if p_estado is null or p_estado not in ('pendiente','preparado','listo') then
    raise exception 'Estado no válido' using errcode = 'P0001';
  end if;
  select estado into v_estado from public.pedidos where id = p_pedido_id for update;
  if not found then
    raise exception 'Pedido no encontrado' using errcode = 'P0001';
  end if;
  if v_estado not in ('pendiente','preparado','listo') then
    raise exception 'No se puede modificar un pedido entregado o cancelado' using errcode = 'P0001';
  end if;
  update public.pedidos set estado = p_estado where id = p_pedido_id;
end $$;

create function public.cancelar_pedido(p_pedido_id bigint, p_motivo text) returns int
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
  return 0; -- saldo a favor: la Tarea 6 lo calcula desde pagos
end $$;

-- ───────── privilegios y RLS ─────────
grant select on public.pedidos, public.lineas_pedido, public.v_stock, public.v_pedidos to authenticated;
revoke insert, update, delete on public.pedidos, public.lineas_pedido from authenticated;
grant execute on function public.crear_pedido(jsonb) to authenticated;
grant execute on function public.actualizar_pedido(bigint, jsonb) to authenticated;
grant execute on function public.cambiar_estado_pedido(bigint, text) to authenticated;
grant execute on function public.cancelar_pedido(bigint, text) to authenticated;

alter table public.pedidos enable row level security;
alter table public.lineas_pedido enable row level security;
create policy pedidos_select on public.pedidos for select to authenticated
  using (public.rol_actual() in ('admin','vendedor'));
create policy lineas_pedido_select on public.lineas_pedido for select to authenticated
  using (public.rol_actual() in ('admin','vendedor'));
