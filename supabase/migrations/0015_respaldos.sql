-- 0015: restauración de respaldos JSON (los genera src/lib/respaldo.ts).
-- Los triggers se desactivan por tabla (no session_replication_role: exige superusuario y en
-- Supabase el dueño `postgres` no lo es). Así no se reaplican los movimientos al stock, no se
-- recalculan totales ni se registra cada fila en historial.

create function public.restaurar_respaldo(p jsonb) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_tablas text[] := array['ciudades','tipos_flor','tamanos_flor','productos','configuracion','clientes',
    'semanas_stock','pedidos','lineas_pedido','movimientos_stock','pagos','eventos_entrega',
    'lineas_evento_entrega','gastos'];
  t text; v_cols text; v_exprs text; v_col text;
begin
  if public.rol_actual() is distinct from 'admin' then
    raise exception 'No tiene permiso para esta operación' using errcode = 'P0001';
  end if;
  if p->>'formato' is distinct from 'flores-respaldo' or p->>'version' is distinct from '1'
     or jsonb_typeof(p->'tablas') is distinct from 'object' then
    raise exception 'El archivo no es un respaldo válido' using errcode = 'P0001';
  end if;
  foreach t in array v_tablas loop
    if jsonb_typeof(p->'tablas'->t) is distinct from 'array' then
      raise exception 'El archivo no es un respaldo válido' using errcode = 'P0001';
    end if;
  end loop;

  perform set_config('flores.mov_stock', 'on', true);
  foreach t in array v_tablas loop
    execute format('alter table public.%I disable trigger user', t);
  end loop;
  execute 'truncate ' || (select string_agg(format('public.%I', x), ', ') from unnest(v_tablas) x)
    || ' restart identity cascade';

  begin -- cualquier error de carga (columnas, tipos, claves foráneas) se informa en español
    foreach t in array v_tablas loop
      select string_agg(format('%I', a.attname), ', ' order by a.attnum),
             string_agg(case a.attname
               when 'repartidor_id' then 'case when exists (select 1 from public.perfiles x where x.id = r.repartidor_id) then r.repartidor_id end'
               when 'cerrada_por' then 'case when exists (select 1 from auth.users x where x.id = r.cerrada_por) then r.cerrada_por end'
               else format('r.%I', a.attname) end, ', ' order by a.attnum)
        into v_cols, v_exprs
        from pg_attribute a
       where a.attrelid = format('public.%I', t)::regclass and a.attnum > 0
         and not a.attisdropped and a.attgenerated = '';
      execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1) r',
        t, v_cols, v_exprs, t)
        using p->'tablas'->t;

      for v_col in
        select a.attname from pg_attribute a
         where a.attrelid = format('public.%I', t)::regclass and a.attidentity <> '' and not a.attisdropped
      loop
        execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce(max(%I), 0) + 1, false) from public.%I',
          'public.' || t, v_col, v_col, t);
      end loop;
    end loop;
  exception when others then
    raise exception 'El archivo de respaldo está dañado o incompleto' using errcode = 'P0001';
  end;

  insert into public.configuracion (id) values (1) on conflict do nothing;
  if public.semana_actual() is null then
    insert into public.semanas_stock default values;
  end if;

  foreach t in array v_tablas loop
    execute format('alter table public.%I enable trigger user', t);
  end loop;
  perform set_config('flores.mov_stock', 'off', true);

  insert into public.historial (tabla, accion, despues, usuario_id)
  values ('respaldo', 'insert', jsonb_build_object('restaurado', p->>'creado_en'), auth.uid());
end $$;
grant execute on function public.restaurar_respaldo(jsonb) to authenticated;
