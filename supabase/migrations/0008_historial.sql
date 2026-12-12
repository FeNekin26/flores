-- Historial de cambios: registro de insert/update/delete en tablas clave.
create table public.historial (
  id bigint generated always as identity primary key,
  tabla text not null,
  registro_id text,
  accion text not null check (accion in ('insert', 'update', 'delete')),
  antes jsonb,
  despues jsonb,
  usuario_id uuid,
  fecha timestamptz not null default now()
);
create index historial_tabla_registro_idx on public.historial (tabla, registro_id);

alter table public.historial enable row level security;
create policy historial_admin_sel on public.historial for select to authenticated
  using (public.rol_actual() = 'admin');
grant select on public.historial to authenticated;
revoke insert, update, delete on public.historial from authenticated;

create function public.registrar_historial() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_antes jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_despues jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
begin
  insert into public.historial (tabla, registro_id, accion, antes, despues, usuario_id)
  values (tg_table_name, coalesce(v_despues, v_antes)->>'id', lower(tg_op), v_antes, v_despues, auth.uid());
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['clientes','pedidos','lineas_pedido','pagos','gastos','productos',
    'movimientos_stock','eventos_entrega','tipos_flor','tamanos_flor','ciudades'] loop
    execute format('create trigger %I after insert or update or delete on public.%I
      for each row execute function public.registrar_historial()', 'historial_' || t, t);
  end loop;
end $$;
