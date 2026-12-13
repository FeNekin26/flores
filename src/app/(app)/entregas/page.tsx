import { createClient, getSesion, rpc } from '@/lib/supabase/server';
import { hoySantiago } from '@/lib/format';
import { agruparPorCiudad, ESTADO_ENTREGA } from '@/lib/pedido';
import { Card } from '@/components/ui/Card';
import { BotonWhatsapp } from '@/components/BotonWhatsapp';
import { msgRuta, type Miembro } from '@/lib/whatsapp';
import { EntregaCard, type Entrega } from '@/components/EntregaCard';

type Filtros = { ciudad: string; ver: string; estado: string; repartidor: string };
const caja = 'min-h-11 rounded-lg border border-tierra/30 bg-white px-3 py-2 text-base';
const abiertas = (es: Entrega[]) => es.filter((e) => ['pendiente', 'preparado', 'listo'].includes(e.estado));
const uuid = /^[0-9a-f-]{36}$/i;

export default async function Page({ searchParams }: { searchParams: Promise<Partial<Filtros>> }) {
  const f: Filtros = { ciudad: '', ver: '', estado: '', repartidor: '', ...(await searchParams) };
  const [sesion, supabase, hoy] = [await getSesion(), await createClient(), hoySantiago()];
  const gestiona = sesion?.rol === 'admin' || sesion?.rol === 'vendedor';

  let q = supabase.from('v_entregas').select('*').order('fecha_entrega_programada').order('numero');
  if (f.ver !== 'todas') q = q.lte('fecha_entrega_programada', hoy).neq('estado', 'entregado').neq('estado', 'cancelado');
  if (f.estado in ESTADO_ENTREGA) q = q.eq('estado_entrega', f.estado);
  if (f.repartidor === 'sin') q = q.is('repartidor_id', null);
  else if (uuid.test(f.repartidor)) q = q.eq('repartidor_id', f.repartidor);
  const [{ data, error }, { data: reps }, eq] = await Promise.all([
    q,
    gestiona ? supabase.from('perfiles').select('id, nombre').eq('rol', 'repartidor').eq('activo', true).order('nombre') : Promise.resolve({ data: null }),
    rpc<Miembro[]>('equipo_whatsapp', {}),
  ]);
  const equipo = eq.ok ? eq.data : [];
  if (error) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">No se pudieron cargar las entregas; recargue la página</p>;

  const todas = ((data ?? []) as (Omit<Entrega, 'ciudad'> & { ciudad: string | null })[]).map((e) => ({ ...e, ciudad: e.ciudad ?? 'Sin ciudad' }));
  const ciudades = [...new Set(todas.map((e) => e.ciudad))].sort((a, b) => a.localeCompare(b, 'es'));
  const grupos = agruparPorCiudad(todas.filter((e) => !f.ciudad || e.ciudad === f.ciudad));

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Entregas</h1>
      <form className="grid grid-cols-2 gap-2 md:flex md:flex-wrap">
        <select name="ver" defaultValue={f.ver} aria-label="Fecha" className={caja}>
          <option value="">Hoy y atrasadas</option><option value="todas">Ver todas</option>
        </select>
        <select name="ciudad" defaultValue={f.ciudad} aria-label="Ciudad" className={caja}>
          <option value="">Todas las ciudades</option>
          {ciudades.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select name="estado" defaultValue={f.estado} aria-label="Estado" className={caja}>
          <option value="">Todos los estados</option>
          {Object.entries(ESTADO_ENTREGA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {gestiona && (
          <select name="repartidor" defaultValue={f.repartidor} aria-label="Repartidor" className={caja}>
            <option value="">Todos los repartidores</option><option value="sin">Sin asignar</option>
            {reps?.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
          </select>
        )}
        <button className="min-h-11 rounded-lg bg-fucsia px-4 font-medium text-white">Filtrar</button>
      </form>
      {grupos.length === 0 ? <Card><p className="text-sm">No hay entregas que mostrar.</p></Card> : grupos.map((g) => (
        <section key={g.ciudad} className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-fucsia">{g.ciudad} ({g.items.length})</h2>
            {gestiona && abiertas(g.items).length > 0 && <BotonWhatsapp etiqueta="Enviar ruta" equipo={equipo.filter((m) => m.rol === 'repartidor')} texto={msgRuta(g.ciudad, hoy, abiertas(g.items))} />}
          </div>
          <ul className="space-y-3">
            {g.items.map((e) => <EntregaCard key={e.pedido_id} e={e} hoy={hoy} repartidores={gestiona ? (reps ?? []) : null} equipo={equipo} rol={sesion?.rol} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
