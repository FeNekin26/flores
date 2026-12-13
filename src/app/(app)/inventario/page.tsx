import Link from 'next/link';
import { createClient, getSesion, rpc } from '@/lib/supabase/server';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { CierreSemanaDialog } from '@/components/CierreSemanaDialog';
import { BotonWhatsapp } from '@/components/BotonWhatsapp';
import { msgReposicion, type Miembro } from '@/lib/whatsapp';
import { MovimientoDialog } from '@/components/MovimientoDialog';

type Fila = { producto_id: number; tipo: string; tamano: string; nombre: string; fisico: number; reservado: number; disponible: number; stock_bajo: boolean; umbral: number; costo: number };
const caja = 'min-h-11 rounded-lg border border-tierra/30 bg-white px-3 py-2 text-base';

export default async function Page({ searchParams }: { searchParams: Promise<{ tipo?: string; tamano?: string }> }) {
  const sp = await searchParams;
  const esAdmin = (await getSesion())?.rol === 'admin';
  const supabase = await createClient();
  const { data, error } = await supabase.from('v_stock').select('producto_id, tipo, tamano, nombre, fisico, reservado, disponible, stock_bajo, umbral, costo').order('tipo').order('tamano');
  if (error) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">No se pudo cargar el inventario. Intente nuevamente.</p>;
  const todas = (data ?? []) as Fila[];
  // cerrar_semana da de baja todo producto con stock físico, activo o no
  const { data: conStock } = await supabase.from('v_productos').select('id, nombre, stock_fisico, costo_adquisicion, activo').gt('stock_fisico', 0).order('nombre');
  const sobrantes = (conStock ?? []).map((p) => ({ id: p.id, nombre: p.activo ? p.nombre : `${p.nombre} (inactivo)`, fisico: p.stock_fisico, costo: p.costo_adquisicion }));
  const eq = await rpc<Miembro[]>('equipo_whatsapp', {});
  const bajos = todas.filter((f) => f.stock_bajo).map((f) => ({ nombre: f.nombre, disponible: f.disponible, umbral: f.umbral }));
  const tipos = [...new Set(todas.map((f) => f.tipo))];
  const tamanos = [...new Set(todas.map((f) => f.tamano))];
  const filas = todas.filter((f) => (!sp.tipo || f.tipo === sp.tipo) && (!sp.tamano || f.tamano === sp.tamano));
  const suma = (k: 'fisico' | 'reservado' | 'disponible') => filas.reduce((a, f) => a + f[k], 0);
  const resumen = [['Físico', suma('fisico')], ['Reservado', suma('reservado')], ['Disponible', suma('disponible')], ['Stock bajo', filas.filter((f) => f.stock_bajo).length]] as const;

  const Acciones = ({ f }: { f: Fila }) => (
    <span className="flex flex-wrap gap-2">
      {esAdmin && <MovimientoDialog tipo="inicial" productoId={f.producto_id} nombre={f.nombre} costo={f.costo} />}
      <MovimientoDialog tipo="reposicion" productoId={f.producto_id} nombre={f.nombre} costo={f.costo} />
      <MovimientoDialog tipo="merma" productoId={f.producto_id} nombre={f.nombre} costo={f.costo} />
      {esAdmin && <MovimientoDialog tipo="ajuste" productoId={f.producto_id} nombre={f.nombre} costo={f.costo} />}
    </span>
  );

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Inventario</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/inventario/movimientos" className="inline-flex min-h-11 items-center rounded-lg border border-fucsia/40 px-4 font-medium text-fucsia">Movimientos</Link>
          {bajos.length > 0 && <BotonWhatsapp etiqueta="Enviar lista de reposición" equipo={eq.ok ? eq.data : []} texto={msgReposicion(bajos)} />}
          {esAdmin && <CierreSemanaDialog sobrantes={sobrantes} />}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {resumen.map(([t, v]) => <Card key={t} className="!p-3"><p className="text-sm text-tinta/70">{t}</p><p className="text-2xl font-semibold">{v}</p></Card>)}
      </div>
      <form className="flex flex-wrap gap-2">
        <select name="tipo" aria-label="Tipo" defaultValue={sp.tipo ?? ''} className={caja}><option value="">Todos los tipos</option>{tipos.map((t) => <option key={t}>{t}</option>)}</select>
        <select name="tamano" aria-label="Tamaño" defaultValue={sp.tamano ?? ''} className={caja}><option value="">Todos los tamaños</option>{tamanos.map((t) => <option key={t}>{t}</option>)}</select>
        <button className={`${caja} font-medium`}>Filtrar</button>
      </form>
      {filas.length === 0 ? <Card><p className="text-sm">No hay productos que coincidan.</p></Card> : (
        <>
          <ul className="space-y-2 md:hidden">
            {filas.map((f) => (
              <li key={f.producto_id} className="space-y-2 rounded-xl border border-tierra/15 bg-white p-3">
                <span className="flex items-center justify-between gap-2"><b>{f.nombre}</b>{f.stock_bajo && <Badge tono="rojo">Stock bajo</Badge>}</span>
                <span className="block text-sm">Físico {f.fisico} · Reservado {f.reservado} · Disponible {f.disponible}</span>
                <Acciones f={f} />
              </li>
            ))}
          </ul>
          <table className="hidden w-full text-sm md:table">
            <thead><tr className="border-b border-tierra/20 text-left"><th className="py-2">Tipo</th><th>Tamaño</th><th>Físico</th><th>Reservado</th><th>Disponible</th><th></th><th></th></tr></thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.producto_id} className="border-b border-tierra/10">
                  <td className="py-2">{f.tipo}</td><td>{f.tamano}</td><td>{f.fisico}</td><td>{f.reservado}</td><td>{f.disponible}</td>
                  <td>{f.stock_bajo && <Badge tono="rojo">Stock bajo</Badge>}</td>
                  <td className="py-2"><Acciones f={f} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
