import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { hoySantiago } from '@/lib/format';
import { PedidoForm, type ProductoStock } from '@/components/PedidoForm';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: p } = await supabase.from('pedidos')
    .select('id, numero, estado, ciudad_id, direccion_entrega, fecha_entrega_programada, observaciones, clientes(id, nombre, telefono), lineas_pedido(id, producto_id, cantidad, cantidad_entregada, precio_unitario)')
    .eq('id', Number(id)).maybeSingle();
  if (!p) notFound();
  const cliente = p.clientes as unknown as { id: number; nombre: string; telefono: string };
  if (!['pendiente', 'preparado', 'listo'].includes(p.estado)) {
    return (
      <div className="max-w-2xl space-y-3">
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">No se puede modificar un pedido entregado o cancelado.</p>
        <Link className="underline" href={`/pedidos/${p.id}`}>Volver al pedido</Link>
      </div>
    );
  }
  const [{ data: ciudades }, { data: productos }, { data: conf }] = await Promise.all([
    supabase.from('ciudades').select('id, nombre').order('nombre'),
    supabase.from('v_stock').select('producto_id, nombre, disponible, precio').order('nombre'),
    supabase.from('configuracion').select('metodos_pago').eq('id', 1).single(),
  ]);
  const lineas = [...(p.lineas_pedido as { id: number; producto_id: number; cantidad: number; cantidad_entregada: number; precio_unitario: number }[])].sort((a, b) => a.id - b.id);
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Editar pedido #{p.numero}</h1>
      <PedidoForm ciudades={ciudades ?? []} productos={(productos ?? []) as ProductoStock[]} metodos={conf?.metodos_pago ?? []} hoy={hoySantiago()}
        pedido={{ id: p.id, cliente, ciudad_id: p.ciudad_id, direccion_entrega: p.direccion_entrega, fecha_entrega_programada: p.fecha_entrega_programada, observaciones: p.observaciones, lineas }} />
    </div>
  );
}
