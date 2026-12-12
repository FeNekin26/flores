-- 0001: perfiles, roles, catálogos, productos, configuración y RLS base.

create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

create or replace function public.unaccent_inmutable(t text) returns text
language sql immutable parallel safe
as $$ select extensions.unaccent('extensions.unaccent'::regdictionary, t) $$;

-- ───────── perfiles ─────────
create table public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null,
  rol text not null check (rol in ('admin', 'vendedor', 'repartidor')),
  telefono text,
  activo boolean not null default true
);

create function public.rol_actual() returns text
language sql stable security definer set search_path = public
as $$ select rol from public.perfiles where id = auth.uid() and activo $$;

-- ───────── catálogos ─────────
create table public.ciudades (
  id bigint generated always as identity primary key,
  nombre text not null check (length(trim(nombre)) > 0),
  activo boolean not null default true
);
create unique index ciudades_nombre_uq on public.ciudades (lower(public.unaccent_inmutable(trim(nombre))));

create table public.tipos_flor (
  id bigint generated always as identity primary key,
  nombre text not null unique,
  orden int not null default 0,
  activo boolean not null default true
);
create table public.tamanos_flor (
  id bigint generated always as identity primary key,
  nombre text not null unique,
  orden int not null default 0,
  activo boolean not null default true
);

insert into public.tipos_flor (nombre, orden) values ('Rosa', 1), ('Astromelia', 2), ('Girasol', 3);
insert into public.tamanos_flor (nombre, orden) values
  ('Pequeña', 1), ('Mediana', 2), ('Grande', 3), ('Extra grande', 4);

create table public.productos (
  id bigint generated always as identity primary key,
  tipo_id bigint not null references public.tipos_flor (id) on delete restrict,
  tamano_id bigint not null references public.tamanos_flor (id) on delete restrict,
  costo_adquisicion int not null check (costo_adquisicion >= 0),
  precio_venta int not null check (precio_venta >= 0),
  umbral_stock_bajo int not null default 10 check (umbral_stock_bajo >= 0),
  stock_fisico int not null default 0,
  activo boolean not null default true,
  unique (tipo_id, tamano_id)
);

create function public.proteger_stock_fisico() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('flores.mov_stock', true), '') <> 'on'
     and ((tg_op = 'INSERT' and new.stock_fisico <> 0)
          or (tg_op = 'UPDATE' and new.stock_fisico is distinct from old.stock_fisico)) then
    raise exception 'El stock solo cambia mediante movimientos' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger productos_proteger_stock before insert or update on public.productos
  for each row execute function public.proteger_stock_fisico();

create table public.configuracion (
  id int primary key default 1 check (id = 1),
  nombre_empresa text,
  rut text,
  direccion text,
  telefono text,
  dias_alerta_entrega int not null default 1 check (dias_alerta_entrega >= 0),
  metodos_pago text[] not null default '{Efectivo,Transferencia,Tarjeta,Otro}'
);
insert into public.configuracion (id) values (1);

create view public.v_productos with (security_invoker = true) as
select p.id, t.nombre as tipo, z.nombre as tamano, t.nombre || ' ' || z.nombre as nombre,
       p.tipo_id, p.tamano_id, p.costo_adquisicion, p.precio_venta,
       p.umbral_stock_bajo, p.stock_fisico, p.activo
from public.productos p
join public.tipos_flor t on t.id = p.tipo_id
join public.tamanos_flor z on z.id = p.tamano_id;

-- ───────── privilegios ─────────
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon;
grant select, insert, update, delete on
  public.perfiles, public.ciudades, public.tipos_flor, public.tamanos_flor,
  public.productos, public.configuracion to authenticated;
grant select on public.v_productos to authenticated;
grant execute on function public.rol_actual() to authenticated;
grant execute on function public.unaccent_inmutable(text) to authenticated;

-- ───────── RLS ─────────
alter table public.perfiles enable row level security;
alter table public.ciudades enable row level security;
alter table public.tipos_flor enable row level security;
alter table public.tamanos_flor enable row level security;
alter table public.productos enable row level security;
alter table public.configuracion enable row level security;

create policy perfiles_select on public.perfiles for select to authenticated
  using (id = auth.uid() or public.rol_actual() = 'admin');
create policy perfiles_admin_ins on public.perfiles for insert to authenticated
  with check (public.rol_actual() = 'admin');
create policy perfiles_admin_upd on public.perfiles for update to authenticated
  using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');
create policy perfiles_admin_del on public.perfiles for delete to authenticated
  using (public.rol_actual() = 'admin');

do $$
declare t text;
begin
  foreach t in array array['ciudades','tipos_flor','tamanos_flor','productos','configuracion'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.rol_actual() is not null)', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.rol_actual() = ''admin'')', t || '_admin_ins', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.rol_actual() = ''admin'') with check (public.rol_actual() = ''admin'')', t || '_admin_upd', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.rol_actual() = ''admin'')', t || '_admin_del', t);
  end loop;
end $$;

create policy ciudades_vendedor_ins on public.ciudades for insert to authenticated
  with check (public.rol_actual() = 'vendedor');
