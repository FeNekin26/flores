'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { cambiarEstado, cancelarPedido } from '../actions';
import { formatCLP } from '@/lib/format';
import { ESTADO_PEDIDO } from '@/lib/pedido';

const btn = 'min-h-11 rounded-lg border border-[#2f6b4f]/40 px-4 font-medium';

/** Cambio de estado y cancelación de un pedido abierto. */
export function Acciones({ id, estado }: { id: number; estado: string }) {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState('');

  const estados = ['pendiente', 'preparado', 'listo'].filter((e) => e !== estado);
  const correr = (f: () => Promise<{ ok: boolean; error?: string }>) =>
    empezar(async () => { setError(''); const r = await f(); if (!r.ok) setError(r.error ?? ''); else router.refresh(); });

  return (
    <div className="space-y-3">
      {['pendiente', 'preparado', 'listo'].includes(estado) && <div className="flex flex-wrap gap-2">
        {estados.map((e) => (
          <button key={e} type="button" disabled={pendiente} className={btn} onClick={() => correr(() => cambiarEstado(id, e))}>Marcar {ESTADO_PEDIDO[e].toLowerCase()}</button>
        ))}
        <button type="button" className={`${btn} border-red-700 text-red-700`} onClick={() => setCancelando(true)}>Cancelar pedido</button>
      </div>}
      {cancelando && ['pendiente', 'preparado', 'listo'].includes(estado) && (
        <form className="space-y-2 rounded-lg bg-red-50 p-3" onSubmit={(e) => {
          e.preventDefault();
          correr(async () => {
            const r = await cancelarPedido(id, motivo);
            if (r.ok) setAviso(r.saldoAFavor > 0 ? `Pedido cancelado. Saldo a favor del cliente: ${formatCLP(r.saldoAFavor)}` : 'Pedido cancelado');
            return r;
          });
        }}>
          <label className="block text-sm font-medium">Motivo de la cancelación
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} required className="mt-1 block min-h-11 w-full rounded-lg border border-red-300 bg-white px-3 text-base" />
          </label>
          <div className="flex gap-2">
            <button disabled={pendiente} className="min-h-11 rounded-lg bg-red-700 px-4 font-medium text-white disabled:opacity-50">Confirmar cancelación</button>
            <button type="button" className={btn} onClick={() => setCancelando(false)}>Volver</button>
          </div>
        </form>
      )}
      {aviso && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{aviso}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    </div>
  );
}
