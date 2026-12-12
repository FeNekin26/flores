'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { asignarRepartidor, registrarEntrega } from '@/app/(app)/entregas/actions';

export type LineaEntrega = { linea_id: number; producto: string; cantidad: number; entregada: number; pendiente: number };
type Accion = 'en_reparto' | 'entregado' | 'no_entregado' | 'reprogramado';
const TITULO: Record<Accion, string> = { en_reparto: 'En reparto', entregado: 'Entregado', no_entregado: 'No entregado', reprogramado: 'Reprogramar' };
const FALLO = 'No se pudo guardar; revise antes de reintentar';
const caja = 'mt-1 block min-h-11 w-full rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base';

/** Botones grandes de acción + diálogo. El evento_id se genera al abrir y se reutiliza en los reintentos. */
export function EntregaDialog({ pedidoId, lineas, enReparto, hoy, repartidores, actual }: { pedidoId: number; lineas: LineaEntrega[]; enReparto: boolean; hoy: string; repartidores: { id: string; nombre: string }[] | null; actual: string | null }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [pendiente, empezar] = useTransition();
  const [abierto, setAbierto] = useState<{ accion: Accion; eventoId: string } | null>(null);
  const [error, setError] = useState('');
  const abiertas = lineas.filter((l) => l.pendiente > 0);

  function abrir(accion: Accion) {
    setError('');
    setAbierto({ accion, eventoId: crypto.randomUUID() });
    ref.current?.showModal();
  }

  function enviar(f: FormData) {
    if (!abierto) return;
    const { accion, eventoId } = abierto;
    const cantidades = accion === 'entregado'
      ? abiertas.map((l) => ({ linea_id: l.linea_id, cantidad: Number(f.get(`l${l.linea_id}`) || 0) })).filter((l) => l.cantidad > 0)
      : [];
    if (accion === 'entregado' && cantidades.length === 0) { setError('Indique al menos una cantidad entregada'); return; }
    if (abiertas.some((l) => Number(f.get(`l${l.linea_id}`) ?? 0) > l.pendiente)) { setError('Se intenta entregar más de lo pendiente'); return; }
    empezar(async () => {
      try {
        const r = await registrarEntrega({ evento_id: eventoId, pedido_id: pedidoId, estado: accion, lineas: cantidades, motivo: f.get('motivo'), nueva_fecha: f.get('nueva_fecha'), repartidor_id: f.get('repartidor_id') });
        if (!r.ok) { setError(r.error); return; }
        ref.current?.close();
        setAbierto(null);
        router.refresh();
      } catch {
        setError(FALLO);
      }
    });
  }

  const btn = 'min-h-12 flex-1 basis-[45%] rounded-lg border border-[#2f6b4f] px-3 font-medium text-[#2f6b4f]';
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {!enReparto && <button type="button" className={btn} onClick={() => abrir('en_reparto')}>En reparto</button>}
        <Button type="button" className="min-h-12 flex-1 basis-[45%]" onClick={() => abrir('entregado')}>Entregado</Button>
        <button type="button" className={btn} onClick={() => abrir('no_entregado')}>No entregado</button>
        <button type="button" className={btn} onClick={() => abrir('reprogramado')}>Reprogramar</button>
      </div>
      <dialog ref={ref} onClose={() => setAbierto(null)} className="m-auto w-[min(92vw,26rem)] rounded-xl p-4 backdrop:bg-black/40">
        {abierto && (
          <form key={abierto.eventoId} onSubmit={(e) => { e.preventDefault(); enviar(new FormData(e.currentTarget)); }} className="space-y-3">
            <h2 className="text-lg font-semibold">{TITULO[abierto.accion]}</h2>
            {abierto.accion === 'entregado' && (
              <div className="space-y-2">
                <p className="text-sm">Cantidad entregada por producto (deje lo pendiente para entregar todo).</p>
                {abiertas.map((l) => (
                  <Input key={l.linea_id} label={`${l.producto} (pendiente ${l.pendiente})`} name={`l${l.linea_id}`} type="number" inputMode="numeric" min={0} max={l.pendiente} defaultValue={l.pendiente} />
                ))}
              </div>
            )}
            {repartidores && (abierto.accion === 'entregado' || abierto.accion === 'no_entregado') && (
              <label className="block text-sm font-medium">{abierto.accion === 'entregado' ? 'Entregado por' : 'Repartidor'}
                <select name="repartidor_id" defaultValue={actual ?? ''} className={caja}>
                  <option value="">Sin indicar</option>
                  {repartidores.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                </select>
              </label>
            )}
            {abierto.accion === 'no_entregado' && <Input label="Motivo" name="motivo" required />}
            {abierto.accion === 'reprogramado' && <Input label="Nueva fecha" name="nueva_fecha" type="date" min={hoy} required />}
            {abierto.accion === 'en_reparto' && <p className="text-sm">Marcar el pedido como en reparto.</p>}
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            <div className="flex gap-2">
              <Button disabled={pendiente} className="flex-1">{pendiente ? 'Guardando…' : 'Confirmar'}</Button>
              <button type="button" className="min-h-11 flex-1 rounded-lg border border-[#2f6b4f]/40 px-4" onClick={() => ref.current?.close()}>Cancelar</button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}

/** Selector de repartidor (admin y vendedor). */
export function AsignarRepartidor({ pedidoId, actual, repartidores }: { pedidoId: number; actual: string | null; repartidores: { id: string; nombre: string }[] }) {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState('');
  function cambiar(valor: string) {
    setError('');
    empezar(async () => {
      try {
        const r = await asignarRepartidor(pedidoId, valor);
        if (!r.ok) setError(r.error);
        router.refresh();
      } catch {
        setError(FALLO);
      }
    });
  }
  return (
    <div>
      <label className="block text-sm font-medium">Repartidor
        <select value={actual ?? ''} disabled={pendiente} onChange={(e) => cambiar(e.target.value)} className={caja}>
          <option value="">Sin asignar</option>
          {repartidores.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
        </select>
      </label>
      {error && <p role="alert" className="mt-1 text-sm text-red-800">{error}</p>}
    </div>
  );
}
