'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { CATEGORIAS_GASTO } from '@/lib/schemas';
import { crearGasto, editarGasto, eliminarGasto } from '@/app/(app)/gastos/actions';

export type GastoDatos = { id: number; descripcion: string; categoria: string; monto: number; fecha: string; metodo_pago: string | null; observaciones: string | null };
const sel = 'mt-1 block min-h-11 w-full rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base';

/** Botón + diálogo para crear (sin `gasto`) o editar/eliminar un gasto. */
export function GastoDialog({ gasto, metodos, hoy }: { gasto?: GastoDatos; metodos: string[]; hoy: string }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState('');

  function correr(accion: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    empezar(async () => {
      try {
        const r = await accion();
        if (!r.ok) { setError(r.error); return; }
      } catch {
        setError('No se pudo guardar; revise la lista antes de reintentar');
        return;
      }
      formRef.current?.reset();
      ref.current?.close();
      router.refresh();
    });
  }

  function enviar(f: FormData) {
    const datos = Object.fromEntries(f.entries());
    correr(() => (gasto ? editarGasto(gasto.id, datos) : crearGasto(datos)));
  }

  return (
    <>
      <button type="button" onClick={() => { setError(''); formRef.current?.reset(); ref.current?.showModal(); }}
        className={gasto ? 'min-h-11 rounded-lg border border-[#2f6b4f]/40 px-3 text-sm font-medium text-[#2f6b4f]' : 'min-h-11 rounded-lg bg-[#2f6b4f] px-4 font-medium text-white'}>
        {gasto ? 'Editar' : 'Nuevo gasto'}
      </button>
      <dialog ref={ref} className="m-auto w-[min(92vw,26rem)] rounded-xl p-4 backdrop:bg-black/40">
        <form ref={formRef} onSubmit={(e) => { e.preventDefault(); enviar(new FormData(e.currentTarget)); }} className="space-y-3">
          <h2 className="text-lg font-semibold">{gasto ? 'Editar gasto' : 'Nuevo gasto'}</h2>
          <Input label="Descripción" name="descripcion" defaultValue={gasto?.descripcion} required />
          <label className="block text-sm font-medium">Categoría
            <select name="categoria" defaultValue={gasto?.categoria ?? CATEGORIAS_GASTO[0]} className={sel}>{CATEGORIAS_GASTO.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
          <Input label="Monto" name="monto" type="number" inputMode="numeric" min={1} step={1} defaultValue={gasto?.monto} required />
          <Input label="Fecha" name="fecha" type="date" defaultValue={gasto?.fecha ?? hoy} required />
          <label className="block text-sm font-medium">Método de pago
            <select name="metodo_pago" defaultValue={gasto?.metodo_pago ?? metodos[0]} className={sel}>{metodos.map((m) => <option key={m}>{m}</option>)}</select>
          </label>
          <Input label="Observaciones (opcional)" name="observaciones" defaultValue={gasto?.observaciones ?? ''} />
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <div className="flex gap-2">
            <Button disabled={pendiente} className="flex-1">Guardar</Button>
            <button type="button" className="min-h-11 flex-1 rounded-lg border border-[#2f6b4f]/40 px-4" onClick={() => ref.current?.close()}>Cancelar</button>
          </div>
          {gasto && (
            <button type="button" disabled={pendiente} className="min-h-11 w-full text-sm text-red-700 underline disabled:opacity-50"
              onClick={() => { if (confirm('¿Eliminar este gasto?')) correr(() => eliminarGasto(gasto.id)); }}>Eliminar gasto</button>
          )}
        </form>
      </dialog>
    </>
  );
}
