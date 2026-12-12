-- 0003: semanas de stock y movimientos de inventario.

create table public.semanas_stock (
  id bigint generated always as identity primary key,
  inicio timestamptz not null default now(),
  cerrada_en timestamptz,
  cerrada_por uuid references auth.users (id)
);
create unique index semanas_stock_una_abierta on public.semanas_stock ((true)) where cerrada_en is null;
insert into public.semanas_stock default values;

create function public.semana_actual() returns bigint
language sql stable security definer set search_path = public
as $$ select id from public.semanas_stock where cerrada_en is null $$;

create table public.movimientos_stock (
  id bigint generated always as identity primary key,
  producto_id bigint not null references public.productos (id) on delete restrict,
  tipo text not null check (tipo in ('inicial','reposicion','salida_entrega','merma','ajuste','cierre_semanal')),
  cantidad int not null check (cantidad <> 0),
  costo_unitario int not null default 0,
  pedido_id bigint,
  evento_entrega_id uuid,
  linea_pedido_id bigint,
  motivo text,
  usuario_id uuid default auth.uid(),
  fecha timestamptz not null default now(),
  semana_id bigint not null default public.semana_actual() references public.semanas_stock (id)
);
create unique index movimientos_stock_evento_linea_uq
  on public.movimientos_stock (evento_entrega_id, linea_pedido_id) where evento_entrega_id is not null;
create index movimientos_stock_producto_idx on public.movimientos_stock (producto_id, fecha);

create function public.aplicar_movimiento_stock() returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_nuevo int; v_antes int; v_nombre text;
begin
  perform set_config('flores.mov_stock', 'on', true);
  update public.productos set stock_fisico = stock_fisico + new.cantidad
   where id = new.producto_id returning stock_fisico into v_nuevo;
  perform set_config('flores.mov_stock', 'off', true);
  if v_nuevo < 0 then
    v_antes := v_nuevo - new.cantidad;
    select t.nombre || ' ' || z.nombre into v_nombre
      from public.productos p join public.tipos_flor t on t.id = p.tipo_id
      join public.tamanos_flor z on z.id = p.tamano_id where p.id = new.producto_id;
    raise exception 'Stock insuficiente de %: hay %, se intenta sacar %', v_nombre, v_antes, -new.cantidad
      using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger movimientos_stock_aplicar after insert on public.movimientos_stock
  for each row execute function public.aplicar_movimiento_stock();

create function public.registrar_movimiento(
  p_producto_id bigint, p_tipo text, p_cantidad int,
  p_costo_unitario int default null, p_motivo text default null,
  p_actualizar_costo boolean default false
) returns bigint
language plpgsql security definer set search_path = public
as $$
declare v_rol text := public.rol_actual(); v_costo int; v_cant int; v_id bigint;
begin
  if v_rol is null or v_rol not in ('admin','vendedor') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  if p_tipo not in ('inicial','reposicion','merma','ajuste') then
    raise exception 'Tipo de movimiento no válido' using errcode = 'P0001';
  end if;
  if v_rol = 'vendedor' and p_tipo not in ('reposicion','merma') then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  if p_cantidad is null or p_cantidad = 0 or (p_tipo <> 'ajuste' and p_cantidad < 0) then
    raise exception 'La cantidad debe ser mayor a cero' using errcode = 'P0001';
  end if;
  if p_tipo in ('merma','ajuste') and coalesce(trim(p_motivo), '') = '' then
    raise exception 'Debe indicar un motivo' using errcode = 'P0001';
  end if;
  select costo_adquisicion into v_costo from public.productos where id = p_producto_id for update;
  if not found then
    raise exception 'Producto no encontrado' using errcode = 'P0001';
  end if;
  if p_tipo = 'reposicion' then
    v_costo := coalesce(p_costo_unitario, v_costo);
  elsif p_tipo in ('inicial','ajuste') then
    v_costo := coalesce(p_costo_unitario, v_costo);
  end if;
  v_cant := case when p_tipo = 'merma' then -p_cantidad else p_cantidad end;
  insert into public.movimientos_stock (producto_id, tipo, cantidad, costo_unitario, motivo)
    values (p_producto_id, p_tipo, v_cant, v_costo, nullif(trim(p_motivo), ''))
    returning id into v_id;
  if p_tipo = 'reposicion' and p_actualizar_costo and p_costo_unitario is not null then
    update public.productos set costo_adquisicion = p_costo_unitario where id = p_producto_id;
  end if;
  return v_id;
end $$;

grant select on public.semanas_stock, public.movimientos_stock to authenticated;
revoke insert, update, delete on public.semanas_stock, public.movimientos_stock from authenticated;
grant execute on function public.semana_actual() to authenticated;
grant execute on function public.registrar_movimiento(bigint, text, int, int, text, boolean) to authenticated;

alter table public.semanas_stock enable row level security;
alter table public.movimientos_stock enable row level security;
create policy semanas_stock_select on public.semanas_stock for select to authenticated
  using (public.rol_actual() in ('admin','vendedor'));
create policy movimientos_stock_select on public.movimientos_stock for select to authenticated
  using (public.rol_actual() in ('admin','vendedor'));
