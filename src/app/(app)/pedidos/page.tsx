import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { formatCLP, limpiarBusqueda } from '@/lib/format';
import { ESTADO_PAGO, ESTADO_PEDIDO } from '@/lib/pedido';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Filtros, type FiltrosPedido } from './filtros';

type Fila = { id: number; numero: number; cliente_nombre: string; ciudad_nombre: string | null; fecha_entrega_programada: string;
  estado: string; estado_pago: string; total: number; saldo: number; falta_stock: boolean };

const tonoEstado = (e: string) => (e === 'entregado' ? 'verde' : e === 'cancelado' ? 'gris' : e === 'listo' ? 'azul' : 'ambar') as 'verde' | 'gris' | 'azul' | 'ambar';
const tonoPago = (e: string) => ({ pagado: 'verde', parcial: 'ambar', pendiente: 'rojo', a_favor: 'azul', anulado: 'gris' } as const)[e as 'pagado'];
const Insignias = ({ f }: { f: Fila }) => (
  <span className="flex flex-wrap gap-1">
    <Badge tono={tonoEstado(f.estado)}>{ESTADO_PEDIDO[f.estado]}</Badge>
    <Badge tono={tonoPago(f.estado_pago)}>{ESTADO_PAGO[f.estado_pago]}</Badge>
    {f.falta_stock && <Badge tono="rojo">Falta stock</Badge>}
  </span>
);

export default async function Page({ searchParams }: { searchParams: Promise<Partial<FiltrosPedido>> }) {
  const sp = await searchParams;
  const f: FiltrosPedido = { q: '', ciudad: '', estado: '', pago: '', por: '', desde: '', hasta: '', falta: '', ...sp };
  const supabase = await createClient();
  let query = supabase.from('v_pedidos')
    .select('id, numero, cliente_nombre, ciudad_nombre, fecha_entrega_programada, estado, estado_pago, total, saldo, falta_stock')
    .order('fecha_entrega_programada', { ascending: false }).order('numero', { ascending: false }).limit(200);
  const limpio = limpiarBusqueda(f.q);
  if (limpio) {
    const digitos = limpio.replace(/\D/g, '');
    query = query.or(`cliente_nombre.ilike.%${limpio}%,ciudad_nombre.ilike.%${limpio}%${digitos ? `,telefono.ilike.%${digitos}%,numero.eq.${digitos.slice(0, 15)}` : ''}`);
  }
  if (/^\d+$/.test(f.ciudad)) query = query.eq('ciudad_id', Number(f.ciudad));
  if (f.estado in ESTADO_PEDIDO) query = query.eq('estado', f.estado);
  if (f.pago in ESTADO_PAGO) query = query.eq('estado_pago', f.pago);
  const col = f.por === 'pedido' ? 'fecha_pedido' : 'fecha_entrega_programada';
  const fecha = /^\d{4}-\d{2}-\d{2}$/;
  if (fecha.test(f.desde)) query = query.gte(col, f.desde);
  if (fecha.test(f.hasta)) query = query.lte(col, f.hasta);
  if (f.falta === '1') query = query.eq('falta_stock', true);
  const [{ data }, { data: ciudades }] = await Promise.all([query, supabase.from('ciudades').select('id, nombre').order('nombre')]);
  const filas = (data ?? []) as Fila[];

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Pedidos</h1>
        <Link href="/pedidos/nuevo" className="inline-flex min-h-11 items-center rounded-lg bg-[#2f6b4f] px-4 font-medium text-white">Nuevo pedido</Link>
      </div>
      <Filtros inicial={f} ciudades={ciudades ?? []} />
      {filas.length === 0 ? <Card><p className="text-sm">No hay pedidos que coincidan.</p></Card> : (
        <>
          <ul className="space-y-2 md:hidden">
            {filas.map((x) => (
              <li key={x.id}>
                <Link href={`/pedidos/${x.id}`} className="block space-y-1 rounded-xl border border-[#2f6b4f]/15 bg-white p-3">
                  <span className="flex justify-between gap-2"><b>#{x.numero} {x.cliente_nombre}</b><b>{formatCLP(x.total)}</b></span>
                  <span className="block text-sm text-[#1f2a24]/70">{x.ciudad_nombre} · Entrega {x.fecha_entrega_programada}</span>
                  <Insignias f={x} />
                </Link>
              </li>
            ))}
          </ul>
          <table className="hidden w-full rounded-xl border border-[#2f6b4f]/15 bg-white text-left text-sm md:table">
            <thead className="bg-[#e8f3ec]"><tr>
              {['N°', 'Cliente', 'Ciudad', 'Entrega', 'Estado', 'Total', 'Saldo'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {filas.map((x) => (
                <tr key={x.id} className="border-t border-[#2f6b4f]/10 hover:bg-[#e8f3ec]/50">
                  <td className="px-3 py-2"><Link className="underline" href={`/pedidos/${x.id}`}>#{x.numero}</Link></td>
                  <td className="px-3 py-2">{x.cliente_nombre}</td>
                  <td className="px-3 py-2">{x.ciudad_nombre}</td>
                  <td className="px-3 py-2">{x.fecha_entrega_programada}</td>
                  <td className="px-3 py-2"><Insignias f={x} /></td>
                  <td className="px-3 py-2">{formatCLP(x.total)}</td>
                  <td className="px-3 py-2">{x.estado_pago === 'anulado' ? '—' : formatCLP(x.saldo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
