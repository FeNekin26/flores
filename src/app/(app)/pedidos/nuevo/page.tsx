import { createClient } from '@/lib/supabase/server';
import { hoySantiago } from '@/lib/format';
import { PedidoForm, type ProductoStock } from '@/components/PedidoForm';

export default async function Page() {
  const supabase = await createClient();
  const [{ data: ciudades }, { data: productos }, { data: conf }] = await Promise.all([
    supabase.from('ciudades').select('id, nombre').eq('activo', true).order('nombre'),
    supabase.from('v_stock').select('producto_id, nombre, disponible, precio').order('nombre'),
    supabase.from('configuracion').select('metodos_pago').eq('id', 1).single(),
  ]);
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Nuevo pedido</h1>
      <PedidoForm ciudades={ciudades ?? []} productos={(productos ?? []) as ProductoStock[]} metodos={conf?.metodos_pago ?? []} hoy={hoySantiago()} />
    </div>
  );
}
