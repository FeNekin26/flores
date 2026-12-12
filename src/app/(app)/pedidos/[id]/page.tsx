import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { formatCLP } from '@/lib/format';
import { ESTADO_PAGO, ESTADO_PEDIDO } from '@/lib/pedido';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { PagoDialog } from '@/components/PagoDialog';
import { Acciones } from './acciones';

type Linea = { id: number; cantidad: number; cantidad_entregada: number; precio_unitario: number; subtotal: number;
  productos: { tipos_flor: { nombre: string }; tamanos_flor: { nombre: string } } };
type Evento = { id: string; estado: string; fecha: string; motivo: string | null; nueva_fecha: string | null;
  lineas_evento_entrega: { cantidad: number; lineas_pedido: { productos: { tipos_flor: { nombre: string }; tamanos_flor: { nombre: string } } } }[] };

const nombreProd = (p: Linea['productos']) => `${p.tipos_flor.nombre} ${p.tamanos_flor.nombre}`;
const ENTREGA: Record<string, string> = {
  pendiente: 'Pendiente', en_preparacion: 'En preparación', en_reparto: 'En reparto', entregado: 'Entregado', no_entregado: 'No entregado', reprogramado: 'Reprogramado',
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const pid = Number(id);
  const supabase = await createClient();
  const [{ data: p }, { data: lineas }, { data: pagos }, { data: eventos }, { data: conf }] = await Promise.all([
    supabase.from('v_pedidos').select('*').eq('id', pid).maybeSingle(),
    supabase.from('lineas_pedido').select('id, cantidad, cantidad_entregada, precio_unitario, subtotal, productos(tipos_flor(nombre), tamanos_flor(nombre))').eq('pedido_id', pid).order('id'),
    supabase.from('pagos').select('id, monto, metodo, tipo, fecha').eq('pedido_id', pid).order('id'),
    supabase.from('eventos_entrega').select('id, estado, fecha, motivo, nueva_fecha, lineas_evento_entrega(cantidad, lineas_pedido(productos(tipos_flor(nombre), tamanos_flor(nombre))))').eq('pedido_id', pid).order('creado_en'),
    supabase.from('configuracion').select('metodos_pago').eq('id', 1).single(),
  ]);
  if (!p) notFound();
  const metodos: string[] = conf?.metodos_pago ?? [];
  const abierto = ['pendiente', 'preparado', 'listo'].includes(p.estado);
  const tonoPago = ({ pagado: 'verde', parcial: 'ambar', pendiente: 'rojo', a_favor: 'azul', anulado: 'gris' } as const)[p.estado_pago as 'pagado'];

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Pedido #{p.numero}</h1>
        {abierto && <Link href={`/pedidos/${pid}/editar`} className="inline-flex min-h-11 items-center rounded-lg border border-[#2f6b4f]/40 px-4 font-medium">Editar</Link>}
      </div>

      <Card className="space-y-1">
        <p><Link className="font-medium underline" href={`/clientes/${p.cliente_id}`}>{p.cliente_nombre}</Link> · {p.telefono}</p>
        <p className="text-sm">{p.direccion_entrega}{p.ciudad_nombre ? `, ${p.ciudad_nombre}` : ''}</p>
        <p className="text-sm">Entrega: {p.fecha_entrega_programada} · Pedido: {p.fecha_pedido}</p>
        {p.observaciones && <p className="text-sm">Obs.: {p.observaciones}</p>}
        {p.motivo_cancelacion && <p className="text-sm">Motivo: {p.motivo_cancelacion}</p>}
        <p className="flex flex-wrap gap-2 pt-1">
          <Badge tono={p.estado === 'entregado' ? 'verde' : p.estado === 'cancelado' ? 'gris' : 'azul'}>{ESTADO_PEDIDO[p.estado]}</Badge>
          <Badge tono={tonoPago}>{ESTADO_PAGO[p.estado_pago]}</Badge>
          {p.falta_stock && <Badge tono="rojo">Falta stock</Badge>}
        </p>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">Productos</h2>
        <ul className="divide-y divide-[#2f6b4f]/10">
          {((lineas ?? []) as unknown as Linea[]).map((l) => (
            <li key={l.id} className="flex flex-wrap justify-between gap-x-4 py-2 text-sm">
              <span className="font-medium">{nombreProd(l.productos)}</span>
              <span>Pedido {l.cantidad} · Entregado {l.cantidad_entregada} · Pendiente {l.cantidad - l.cantidad_entregada} · {formatCLP(l.subtotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 text-right">
          <div>Total: <b>{formatCLP(p.total)}</b></div>
          <div>Pagado: <b>{formatCLP(p.pagado)}</b></div>
          <div>{p.saldo < 0 ? 'Saldo a favor del cliente' : 'Saldo'}: <b>{formatCLP(Math.abs(p.saldo))}</b></div>
        </dl>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Pagos</h2>
        {(pagos ?? []).length === 0 ? <p className="text-sm">Sin pagos registrados.</p> : (
          <ul className="text-sm">
            {pagos!.map((g) => (
              <li key={g.id} className="flex justify-between py-1"><span>{g.fecha} · {g.metodo} · {g.tipo}</span><b>{formatCLP(g.monto)}</b></li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          {p.estado !== 'cancelado' && p.saldo > 0 && <PagoDialog pedidoId={pid} monto={p.saldo} metodos={metodos} />}
          {p.saldo < 0 && <PagoDialog pedidoId={pid} monto={-p.saldo} metodos={metodos} devolucion />}
        </div>
      </Card>

      <Acciones id={pid} estado={p.estado} />

      <Card>
        <h2 className="mb-2 font-semibold">Entregas</h2>
        {(eventos ?? []).length === 0 ? <p className="text-sm">Sin entregas registradas.</p> : (
          <ul className="space-y-2 text-sm">
            {((eventos ?? []) as unknown as Evento[]).map((e) => (
              <li key={e.id}>
                <b>{ENTREGA[e.estado]}</b> · {e.fecha}{e.nueva_fecha ? ` → ${e.nueva_fecha}` : ''}{e.motivo ? ` · ${e.motivo}` : ''}
                {e.lineas_evento_entrega.map((x, i) => <span key={i} className="block pl-3">{x.cantidad} × {nombreProd(x.lineas_pedido.productos)}</span>)}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
