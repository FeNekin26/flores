import { createClient } from '@/lib/supabase/server';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { GastoDialog } from '@/components/GastoDialog';
import { formatCLP, hoySantiago } from '@/lib/format';
import { fechaValida, rangoPeriodo } from '@/lib/periodos';
import { CATEGORIAS_GASTO } from '@/lib/schemas';

type Fila = { origen: string; id: number; descripcion: string; categoria: string; monto: number; fecha: string; metodo_pago: string | null; observaciones: string | null; solo_lectura: boolean };
const caja = 'min-h-11 rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base';
const dmy = (s: string) => `${s.slice(8)}-${s.slice(5, 7)}-${s.slice(0, 4)}`;

export default async function Page({ searchParams }: { searchParams: Promise<{ categoria?: string; desde?: string; hasta?: string }> }) {
  const sp = await searchParams;
  const hoy = hoySantiago();
  // Sin fechas en la URL se muestra el mes actual; si vienen vacías, no se filtra por fecha.
  const mes = rangoPeriodo('mes', hoy);
  const desde = sp.desde === undefined ? mes.desde : fechaValida(sp.desde) ? sp.desde : '';
  const hasta = sp.hasta === undefined ? mes.hasta : fechaValida(sp.hasta) ? sp.hasta : '';
  const categorias = [...CATEGORIAS_GASTO, 'Compra de flores'];

  const supabase = await createClient();
  let q = supabase.from('v_gastos').select('origen, id, descripcion, categoria, monto, fecha, metodo_pago, observaciones, solo_lectura').order('fecha', { ascending: false }).order('id', { ascending: false });
  if (sp.categoria && categorias.includes(sp.categoria)) q = q.eq('categoria', sp.categoria);
  if (desde) q = q.gte('fecha', desde);
  if (hasta) q = q.lte('fecha', hasta);
  const [{ data, error }, cfg] = await Promise.all([q, supabase.from('configuracion').select('metodos_pago').eq('id', 1).single()]);
  if (error || cfg.error) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">No se pudieron cargar los gastos. Intente nuevamente.</p>;
  const filas = (data ?? []) as Fila[];
  const metodos = cfg.data.metodos_pago as string[];
  const total = filas.reduce((a, f) => a + Number(f.monto), 0);

  const Accion = ({ f }: { f: Fila }) => f.solo_lectura
    ? <Badge>Desde reposición</Badge>
    : <GastoDialog gasto={{ id: f.id, descripcion: f.descripcion, categoria: f.categoria, monto: Number(f.monto), fecha: f.fecha, metodo_pago: f.metodo_pago, observaciones: f.observaciones }} metodos={metodos} hoy={hoy} />;

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Gastos</h1>
        <GastoDialog metodos={metodos} hoy={hoy} />
      </div>
      <form className="flex flex-wrap items-end gap-2">
        <label className="text-sm font-medium">Categoría
          <select name="categoria" defaultValue={sp.categoria ?? ''} className={`${caja} mt-1 block`}><option value="">Todas</option>{categorias.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label className="text-sm font-medium">Desde<input type="date" name="desde" defaultValue={desde} className={`${caja} mt-1 block`} /></label>
        <label className="text-sm font-medium">Hasta<input type="date" name="hasta" defaultValue={hasta} className={`${caja} mt-1 block`} /></label>
        <button className={`${caja} font-medium`}>Filtrar</button>
      </form>
      <Card className="!p-3"><p className="text-sm text-[#1f2a24]/70">Total del período</p><p className="text-2xl font-semibold">{formatCLP(total)}</p></Card>
      {filas.length === 0 ? <Card><p className="text-sm">No hay gastos en este período.</p></Card> : (
        <>
          <ul className="space-y-2 md:hidden">
            {filas.map((f) => (
              <li key={`${f.origen}-${f.id}`} className="space-y-2 rounded-xl border border-[#2f6b4f]/15 bg-white p-3">
                <span className="flex items-center justify-between gap-2"><b>{f.descripcion}</b><b>{formatCLP(Number(f.monto))}</b></span>
                <span className="block text-sm">{dmy(f.fecha)} · {f.categoria}{f.metodo_pago ? ` · ${f.metodo_pago}` : ''}</span>
                {f.observaciones && <span className="block text-sm text-[#1f2a24]/70">{f.observaciones}</span>}
                <Accion f={f} />
              </li>
            ))}
          </ul>
          <table className="hidden w-full text-sm md:table">
            <thead><tr className="border-b border-[#2f6b4f]/20 text-left"><th className="py-2">Fecha</th><th>Descripción</th><th>Categoría</th><th>Método</th><th className="text-right">Monto</th><th></th></tr></thead>
            <tbody>
              {filas.map((f) => (
                <tr key={`${f.origen}-${f.id}`} className="border-b border-[#2f6b4f]/10">
                  <td className="py-2">{dmy(f.fecha)}</td><td>{f.descripcion}{f.observaciones && <span className="block text-xs text-[#1f2a24]/70">{f.observaciones}</span>}</td>
                  <td>{f.categoria}</td><td>{f.metodo_pago ?? '—'}</td><td className="text-right">{formatCLP(Number(f.monto))}</td>
                  <td className="py-2 pl-2"><Accion f={f} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
