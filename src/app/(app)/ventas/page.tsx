import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { Card } from '@/components/ui/Card';
import { formatCLP, hoySantiago } from '@/lib/format';
import { fechaValida, rangoPeriodo, sumarDias, type TipoPeriodo } from '@/lib/periodos';

type SP = { tipo?: string; ref?: string; desde?: string; hasta?: string };
type Fila = { clave: string; cantidad: number | string; ventas: number | string; ganancia_bruta: number | string };
const TIPOS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año'], ['personalizado', 'Personalizado']] as const;
const caja = 'min-h-11 rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base';
const aviso = (t: string) => <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{t}</p>;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dmy = (s: string) => `${s.slice(8)}-${s.slice(5, 7)}-${s.slice(0, 4)}`;

function etiquetaPeriodo(tipo: string, desde: string, hasta: string) {
  if (tipo === 'dia') return dmy(desde);
  if (tipo === 'mes') return `${MESES[Number(desde.slice(5, 7)) - 1]} ${desde.slice(0, 4)}`;
  if (tipo === 'anio') return desde.slice(0, 4);
  return `${dmy(desde)} al ${dmy(hasta)}`;
}

function etiquetaClave(clave: string, dim: string) {
  if (dim === 'dia') return dmy(clave);
  if (dim === 'mes') return `${MESES[Number(clave.slice(5, 7)) - 1]} ${clave.slice(0, 4)}`;
  return clave;
}

function Tabla({ titulo, filas, dim, margen }: { titulo: string; filas: Fila[]; dim: string; margen?: boolean }) {
  return (
    <Card className="overflow-x-auto">
      <h2 className="mb-2 font-semibold">{titulo}</h2>
      {filas.length === 0 ? <p className="text-sm text-[#1f2a24]/70">Sin ventas en este período.</p> : (
        <table className="w-full text-sm [&_td]:pl-2 [&_th]:pl-2">
          <thead><tr className="border-b border-[#2f6b4f]/20 text-left"><th className="py-1">{dim === 'dia' || dim === 'mes' ? 'Período' : 'Nombre'}</th><th className="text-right">Cant.</th><th className="text-right">Ventas</th><th className="text-right">Ganancia bruta</th>{margen && <th className="text-right">Margen</th>}</tr></thead>
          <tbody>
            {filas.map((f) => {
              const v = Number(f.ventas);
              return (
                <tr key={f.clave} className="border-b border-[#2f6b4f]/10">
                  <td className="py-1">{etiquetaClave(f.clave, dim)}</td><td className="text-right">{Number(f.cantidad)}</td>
                  <td className="text-right">{formatCLP(v)}</td><td className="text-right">{formatCLP(Number(f.ganancia_bruta))}</td>
                  {margen && <td className="text-right">{v === 0 ? '—' : `${((Number(f.ganancia_bruta) / v) * 100).toFixed(1).replace('.', ',')}%`}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const hoy = hoySantiago();
  const tipo = TIPOS.some(([t]) => t === sp.tipo) ? sp.tipo! : 'mes';
  const ref = fechaValida(sp.ref) ? sp.ref : hoy;
  const pers = tipo === 'personalizado';
  const rango = pers ? { desde: sp.desde ?? '', hasta: sp.hasta ?? '' } : rangoPeriodo(tipo as TipoPeriodo, ref);
  const errorRango = pers && (!fechaValida(sp.desde) || !fechaValida(sp.hasta) || sp.desde! > sp.hasta!)
    ? 'Ingrese fechas válidas; "desde" no puede ser posterior a "hasta".' : '';

  const nav = (r: string) => `/ventas?tipo=${tipo}&ref=${r}`;
  const flecha = 'inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[#2f6b4f]/40 text-lg';

  const cabecera = (
    <>
      <h1 className="text-2xl font-semibold">Ventas y ganancias</h1>
      <div className="flex flex-wrap gap-2">
        {TIPOS.map(([t, l]) => (
          <Link key={t} href={t === 'personalizado' ? `/ventas?tipo=personalizado&desde=${rango.desde || ref}&hasta=${rango.hasta || ref}` : `/ventas?tipo=${t}&ref=${ref}`}
            aria-current={t === tipo ? 'page' : undefined}
            className={`inline-flex min-h-11 items-center rounded-lg border border-[#2f6b4f]/40 px-4 font-medium ${t === tipo ? 'bg-[#2f6b4f] text-white' : 'text-[#2f6b4f]'}`}>{l}</Link>
        ))}
      </div>
      {pers ? (
        <form className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="tipo" value="personalizado" />
          <label className="text-sm font-medium">Desde<input type="date" name="desde" defaultValue={sp.desde} required className={`${caja} mt-1 block`} /></label>
          <label className="text-sm font-medium">Hasta<input type="date" name="hasta" defaultValue={sp.hasta} required className={`${caja} mt-1 block`} /></label>
          <button className={`${caja} font-medium`}>Aplicar</button>
        </form>
      ) : (
        <div className="flex items-center gap-2">
          <Link href={nav(sumarDias(rango.desde, -1))} aria-label="Período anterior" className={flecha}>‹</Link>
          <span className={`min-w-40 text-center font-medium ${tipo === 'mes' ? 'capitalize' : ''}`}>{etiquetaPeriodo(tipo, rango.desde, rango.hasta)}</span>
          <Link href={nav(sumarDias(rango.hasta, 1))} aria-label="Período siguiente" className={flecha}>›</Link>
        </div>
      )}
    </>
  );
  if (errorRango) return <div className="max-w-5xl space-y-4">{cabecera}{aviso(errorRango)}</div>;

  const dimPeriodo = tipo === 'dia' ? null : tipo === 'anio' || (pers && rango.hasta > sumarDias(rango.desde, 92)) ? 'mes' : 'dia';
  const supabase = await createClient();
  const [res, ...tablas] = await Promise.all([
    supabase.rpc('resumen_financiero', { p_desde: rango.desde, p_hasta: rango.hasta }).single(),
    ...(['tipo', 'tamano', 'producto', 'ciudad', ...(dimPeriodo ? [dimPeriodo] : [])]).map((d) =>
      supabase.rpc('ventas_por', { p_dimension: d, p_desde: rango.desde, p_hasta: rango.hasta })),
  ]);
  const fallo = res.error ?? tablas.find((t) => t.error)?.error;
  if (fallo || !res.data) return <div className="max-w-5xl space-y-4">{cabecera}{aviso('No se pudo cargar el resumen. Intente nuevamente.')}</div>;

  const r = res.data as Record<string, number | string>;
  const n = (k: string) => Number(r[k]);
  const tarjetas = [
    ['Ventas registradas', n('ventas')], ['Cobrado', n('cobrado')], ['Pendiente de cobro', n('pendiente')],
    ['Costo de lo vendido', n('costo_vendido')], ['Ganancia bruta', n('ganancia_bruta')], ['Gastos', n('gastos')],
    ['Mermas', n('mermas')], ['Ganancia neta', n('ganancia_neta')],
  ] as const;
  const [porTipo, porTamano, porProducto, porCiudad, porPeriodo] = tablas.map((t) => (t.data ?? []) as Fila[]);

  return (
    <div className="max-w-5xl space-y-4">
      {cabecera}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {tarjetas.map(([t, v]) => (
          <Card key={t} className={`!p-3 ${t === 'Ganancia neta' ? 'bg-[#e8f3ec]' : ''}`}>
            <p className="text-sm text-[#1f2a24]/70">{t}</p><p className="text-xl font-semibold">{formatCLP(v)}</p>
          </Card>
        ))}
      </div>
      <p className="rounded-lg bg-[#e8f3ec] p-3 text-sm">Las compras de flores (reposiciones) no se restan aparte: ya están en el costo de lo vendido y en las mermas.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Tabla titulo="Por tipo" filas={porTipo} dim="tipo" />
        <Tabla titulo="Por tamaño" filas={porTamano} dim="tamano" />
        <Tabla titulo="Por producto" filas={porProducto} dim="producto" margen />
        <Tabla titulo="Por ciudad" filas={porCiudad} dim="ciudad" />
        {dimPeriodo && <Tabla titulo={dimPeriodo === 'mes' ? 'Por mes' : 'Por día'} filas={porPeriodo} dim={dimPeriodo} />}
      </div>
    </div>
  );
}
