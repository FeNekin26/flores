import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { Card } from '@/components/ui/Card';

const TIPO: Record<string, string> = { inicial: 'Stock inicial', reposicion: 'Reposición', salida_entrega: 'Entrega', merma: 'Merma', ajuste: 'Ajuste', cierre_semanal: 'Cierre semanal' };
const fechaCL = (iso: string) => new Date(iso).toLocaleString('es-CL', { timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'short' });
type Mov = { id: number; tipo: string; cantidad: number; motivo: string | null; usuario_id: string | null; fecha: string;
  productos: { tipos_flor: { nombre: string }; tamanos_flor: { nombre: string } } | null };

export default async function Page({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: semanas, error: e1 } = await supabase.from('semanas_stock').select('id, inicio, cerrada_en').order('id', { ascending: false });
  if (e1 || !semanas) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">No se pudo cargar el historial. Intente nuevamente.</p>;
  const elegida = semanas.find((s) => String(s.id) === sp.semana) ?? semanas.find((s) => !s.cerrada_en) ?? semanas[0];
  const [{ data, error: e2 }, { data: perfiles }] = await Promise.all([
    supabase.from('movimientos_stock').select('id, tipo, cantidad, motivo, usuario_id, fecha, productos(tipos_flor(nombre), tamanos_flor(nombre))')
      .eq('semana_id', elegida?.id ?? 0).order('fecha', { ascending: false }).order('id', { ascending: false }).limit(500),
    supabase.from('perfiles').select('id, nombre'),
  ]);
  const nombres = new Map((perfiles ?? []).map((p) => [p.id, p.nombre]));
  const filas = (data ?? []) as unknown as Mov[];

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Movimientos de stock</h1>
        <Link href="/inventario" className="inline-flex min-h-11 items-center rounded-lg border border-[#2f6b4f]/40 px-4 font-medium text-[#2f6b4f]">Volver al inventario</Link>
      </div>
      <form className="flex gap-2">
        <select name="semana" aria-label="Semana" defaultValue={String(elegida?.id)} className="min-h-11 rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base">
          {semanas.map((s) => <option key={s.id} value={s.id}>{s.cerrada_en ? `Semana N.º ${s.id} (${fechaCL(s.inicio).split(",")[0]})` : 'Semana actual'}</option>)}
        </select>
        <button className="min-h-11 rounded-lg border border-[#2f6b4f]/30 bg-white px-3 font-medium">Ver</button>
      </form>
      {e2 ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">No se pudieron cargar los movimientos. Intente nuevamente.</p>
        : filas.length === 0 ? <Card><p className="text-sm">No hay movimientos en esta semana.</p></Card> : (
        <ul className="space-y-2">
          {filas.map((m) => (
            <li key={m.id} className="rounded-xl border border-[#2f6b4f]/15 bg-white p-3 text-sm">
              <span className="flex justify-between gap-2">
                <b>{TIPO[m.tipo] ?? m.tipo} · {m.productos?.tipos_flor.nombre} {m.productos?.tamanos_flor.nombre}</b>
                <b className={m.cantidad < 0 ? 'text-red-700' : 'text-[#2f6b4f]'}>{m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}</b>
              </span>
              <span className="block text-[#1f2a24]/70">{fechaCL(m.fecha)} · {m.usuario_id ? nombres.get(m.usuario_id) ?? '—' : 'Sistema'}{m.motivo ? ` · ${m.motivo}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
