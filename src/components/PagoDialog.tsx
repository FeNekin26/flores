'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { registrarPago } from '@/app/(app)/pedidos/actions';

/** Botón + diálogo para registrar un pago (monto prellenado) o una devolución. */
export function PagoDialog({ pedidoId, monto, metodos, devolucion = false }: { pedidoId: number; monto: number; metodos: string[]; devolucion?: boolean }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState('');
  const titulo = devolucion ? 'Registrar devolución' : 'Registrar pago';

  function enviar(f: FormData) {
    empezar(async () => {
      const r = await registrarPago(pedidoId, { monto: f.get('monto'), metodo: f.get('metodo'), tipo: devolucion ? 'devolucion' : f.get('tipo') });
      if (!r.ok) { setError(r.error); return; }
      ref.current?.close();
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" onClick={() => { setError(''); ref.current?.showModal(); }}>{titulo}</Button>
      <dialog ref={ref} className="m-auto w-[min(92vw,24rem)] rounded-xl p-4 backdrop:bg-black/40">
        <form onSubmit={(e) => { e.preventDefault(); enviar(new FormData(e.currentTarget)); }} key={monto} className="space-y-3">
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <Input label="Monto" name="monto" type="number" inputMode="numeric" min={1} defaultValue={monto} required />
          <label className="block text-sm font-medium">Método
            <select name="metodo" className="mt-1 block min-h-11 w-full rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base">
              {metodos.map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
          {!devolucion && (
            <label className="block text-sm font-medium">Tipo
              <select name="tipo" defaultValue="total" className="mt-1 block min-h-11 w-full rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base">
                <option value="anticipo">Anticipo</option><option value="parcial">Parcial</option><option value="total">Total</option>
              </select>
            </label>
          )}
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <div className="flex gap-2">
            <Button disabled={pendiente} className="flex-1">Guardar</Button>
            <button type="button" className="min-h-11 flex-1 rounded-lg border border-[#2f6b4f]/40 px-4" onClick={() => ref.current?.close()}>Cancelar</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
