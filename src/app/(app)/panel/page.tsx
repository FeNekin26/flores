import { getSesion, rpc } from '@/lib/supabase/server';
import { hoySantiago } from '@/lib/format';
import type { Miembro } from '@/lib/whatsapp';
import { IndicadoresPanel, type Indicadores, type Graficos } from '@/components/IndicadoresPanel';

export default async function Page() {
  const hoy = hoySantiago();
  const [sesion, r, g, eq] = [
    await getSesion(),
    await rpc<Indicadores>('indicadores_panel', { p_hoy: hoy }),
    await rpc<Graficos>('graficos_panel', { p_hoy: hoy }),
    await rpc<Miembro[]>('equipo_whatsapp', {}),
  ];
  return (
    <div className="max-w-5xl space-y-4">
      <h1 className="text-2xl font-semibold">Panel</h1>
      {r.ok
        ? <IndicadoresPanel datos={r.data} graficos={g.ok ? g.data : null} equipo={eq.ok ? eq.data : []} hoy={hoy} esAdmin={sesion?.rol === 'admin'} />
        : <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">No se pudieron cargar los indicadores: {r.error}</p>}
    </div>
  );
}
