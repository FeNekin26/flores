import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { formatCLP, hoySantiago } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { ClienteForm } from '@/components/ClienteForm';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ desde?: string; hasta?: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const hoy = hoySantiago();
  const sp = await searchParams;
  const fecha = /^\d{4}-\d{2}-\d{2}$/;
  const desde = sp.desde && fecha.test(sp.desde) ? sp.desde : `${hoy.slice(0, 4)}-01-01`;
  const hasta = sp.hasta && fecha.test(sp.hasta) ? sp.hasta : hoy;

  const supabase = await createClient();
  const { data: c } = await supabase.from('v_clientes').select('*').eq('id', Number(id)).maybeSingle();
  if (!c) notFound();
  const [{ data: ciudades }, { data: habituales }, { data: compras }, { data: pedidos }] = await Promise.all([
    supabase.from('ciudades').select('id, nombre').order('nombre'),
    supabase.rpc('productos_habituales', { p_cliente_id: c.id }),
    supabase.rpc('compras_cliente', { p_cliente_id: c.id, p_desde: desde, p_hasta: hasta }),
    supabase.from('v_pedidos').select('id, numero, fecha_pedido, total, estado, estado_pago, saldo').eq('cliente_id', c.id).order('numero', { ascending: false }),
  ]);
  const periodo = compras?.[0];

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">{c.nombre}</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card><p className="text-sm">Deuda</p><p className={`text-2xl font-semibold ${Number(c.deuda) > 0 ? 'text-red-700' : 'text-[#2f6b4f]'}`}>{formatCLP(Number(c.deuda))}</p></Card>
        <Card>
          <p className="text-sm">Total comprado en el período</p>
          <p className="text-2xl font-semibold">{formatCLP(Number(periodo?.total ?? 0))} <span className="text-sm font-normal">({Number(periodo?.pedidos ?? 0)} pedidos)</span></p>
          <form className="mt-2 flex flex-wrap items-end gap-2 text-sm">
            <label>Desde<input type="date" name="desde" defaultValue={desde} className="block min-h-11 rounded-lg border border-[#2f6b4f]/30 px-2" /></label>
            <label>Hasta<input type="date" name="hasta" defaultValue={hasta} className="block min-h-11 rounded-lg border border-[#2f6b4f]/30 px-2" /></label>
            <button className="min-h-11 rounded-lg border border-[#2f6b4f] px-3 text-[#2f6b4f]">Ver</button>
          </form>
        </Card>
      </div>
      <Card>
        <h2 className="mb-3 font-semibold">Datos</h2>
        <ClienteForm ciudades={ciudades ?? []} cliente={c} />
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">Productos habituales</h2>
        {habituales?.length ? (
          <ul className="text-sm">{(habituales as { producto: string; cantidad: number; veces: number }[]).map((h) => <li key={h.producto}>{h.producto}: {Number(h.cantidad)} unidades en {Number(h.veces)} pedidos</li>)}</ul>
        ) : <p className="text-sm">Aún sin compras.</p>}
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">Pedidos</h2>
        {pedidos?.length ? (
          <ul className="text-sm">
            {pedidos.map((p) => (
              <li key={p.id}>
                <Link href={`/pedidos/${p.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 hover:bg-[#e8f3ec]">
                  <span>#{p.numero} · {p.fecha_pedido} · {p.estado}</span>
                  <span>{formatCLP(p.total)} {p.estado_pago === 'anulado' ? '—' : p.estado_pago}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm">Aún sin pedidos.</p>}
      </Card>
    </div>
  );
}
