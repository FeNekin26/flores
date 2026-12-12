'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { registrarMovimiento } from '@/app/(app)/inventario/actions';

const TITULO = { inicial: 'Stock inicial', reposicion: 'Reposición', merma: 'Merma', ajuste: 'Ajuste' } as const;
export type TipoMov = keyof typeof TITULO;

/** Botón + diálogo para registrar un movimiento de stock de un producto. */
export function MovimientoDialog({ tipo, productoId, nombre, costo }: { tipo: TipoMov; productoId: number; nombre: string; costo: number }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState('');
  const conCosto = tipo !== 'merma';
  const conMotivo = tipo === 'merma' || tipo === 'ajuste';

  function enviar(f: FormData) {
    empezar(async () => {
      try {
        const r = await registrarMovimiento({
          producto_id: productoId, tipo, cantidad: f.get('cantidad'), costo: conCosto ? f.get('costo') : '',
          motivo: f.get('motivo') ?? '', actualizar_costo: f.get('actualizar_costo') === 'on',
        });
        if (!r.ok) { setError(r.error); return; }
      } catch {
        setError('No se pudo guardar; revise el historial antes de reintentar');
        return;
      }
      formRef.current?.reset();
      ref.current?.close();
      router.refresh();
    });
  }

  return (
    <>
      <button type="button" onClick={() => { setError(''); formRef.current?.reset(); ref.current?.showModal(); }}
        className="min-h-11 rounded-lg border border-[#2f6b4f]/40 px-3 text-sm font-medium text-[#2f6b4f]">{TITULO[tipo]}</button>
      <dialog ref={ref} className="m-auto w-[min(92vw,24rem)] rounded-xl p-4 backdrop:bg-black/40">
        <form ref={formRef} onSubmit={(e) => { e.preventDefault(); enviar(new FormData(e.currentTarget)); }} className="space-y-3">
          <h2 className="text-lg font-semibold">{TITULO[tipo]}: {nombre}</h2>
          <Input label={tipo === 'ajuste' ? 'Cantidad (negativa para restar)' : 'Cantidad'} name="cantidad" type="number" inputMode="numeric" step={1} required />
          {conCosto && <Input label="Costo unitario" name="costo" type="number" inputMode="numeric" min={0} defaultValue={costo} required />}
          {tipo === 'reposicion' && (
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="actualizar_costo" className="size-5" />Actualizar el costo del producto</label>
          )}
          {conMotivo && <Input label="Motivo" name="motivo" required />}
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
