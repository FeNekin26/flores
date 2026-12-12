-- Tiempo real para el panel. En PostgreSQL sin Supabase la publicación no existe y se omite.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.pedidos, public.pagos, public.gastos, public.movimientos_stock, public.eventos_entrega;
  end if;
end $$;
