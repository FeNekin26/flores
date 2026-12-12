-- 0002: clientes y búsqueda de similares.

-- En Supabase real, los objetos nuevos de public se otorgan a anon por defecto.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon, public;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.rol_actual() to authenticated;
grant execute on function public.unaccent_inmutable(text) to authenticated;

create table public.clientes (
  id bigint generated always as identity primary key,
  nombre text not null check (length(trim(nombre)) >= 2),
  telefono text not null unique check (telefono ~ '^\+56[2-9][0-9]{8}$'),
  ciudad_id bigint not null references public.ciudades (id) on delete restrict,
  direccion text,
  observaciones text,
  creado_en timestamptz not null default now()
);
create index clientes_ciudad_idx on public.clientes (ciudad_id);

create function public.clientes_similares(p_nombre text, p_ciudad_id bigint)
returns table (id bigint, nombre text, telefono text)
language sql stable security invoker set search_path = public
as $$
  select c.id, c.nombre, c.telefono
  from public.clientes c
  where c.ciudad_id = p_ciudad_id
    and extensions.similarity(
          public.unaccent_inmutable(lower(c.nombre)),
          public.unaccent_inmutable(lower(p_nombre))) > 0.55
  order by extensions.similarity(
          public.unaccent_inmutable(lower(c.nombre)),
          public.unaccent_inmutable(lower(p_nombre))) desc, c.id
  limit 5
$$;
grant execute on function public.clientes_similares(text, bigint) to authenticated;

grant select, insert, update, delete on public.clientes to authenticated;

alter table public.clientes enable row level security;
create policy clientes_select on public.clientes for select to authenticated
  using (public.rol_actual() in ('admin', 'vendedor'));
create policy clientes_insert on public.clientes for insert to authenticated
  with check (public.rol_actual() in ('admin', 'vendedor'));
create policy clientes_update on public.clientes for update to authenticated
  using (public.rol_actual() in ('admin', 'vendedor'))
  with check (public.rol_actual() in ('admin', 'vendedor'));
create policy clientes_delete on public.clientes for delete to authenticated
  using (public.rol_actual() in ('admin', 'vendedor'));
