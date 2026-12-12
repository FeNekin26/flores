'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/Button';
import { formatCLP } from '@/lib/format';
import { cerrarSemana } from '@/app/(app)/inventario/actions';

export type Sobrante = { id: number; nombre: string; fisico: number; costo: number };

/** Botón + diálogo de cierre semanal: lo que sobra, qué conservar y confirmación escrita. */
export function CierreSemanaDialog({ sobrantes }: { sobrantes: Sobrante[] }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState('');
  const [conservar, setConservar] = useState<number[]>([]);
  const [texto, setTexto] = useState('');
  const descartar = sobrantes.filter((s) => !conservar.includes(s.id)).reduce((a, s) => a + s.fisico * s.costo, 0);

  function enviar() {
    empezar(async () => {
      try {
        const r = await cerrarSemana({ conservar, confirmacion: texto });
        if (!r.ok) { setError(r.error); return; }
      } catch {
        setError('No se pudo cerrar la semana; revise el historial antes de reintentar');
        return;
      }
      ref.current?.close();
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" onClick={() => { setError(''); setConservar([]); setTexto(''); ref.current?.showModal(); }}>Cerrar semana</Button>
      <dialog ref={ref} className="m-auto max-h-[90vh] w-[min(92vw,28rem)] rounded-xl p-4 backdrop:bg-black/40">
        <form onSubmit={(e) => { e.preventDefault(); enviar(); }} className="space-y-3">
          <h2 className="text-lg font-semibold">Cerrar semana</h2>
          {sobrantes.length === 0 ? <p className="text-sm">No hay stock físico que descartar.</p> : (
            <ul className="divide-y divide-[#2f6b4f]/10">
              {sobrantes.map((s) => (
                <li key={s.id}>
                  <label className="flex min-h-11 items-center gap-3 py-1 text-sm">
                    <input type="checkbox" className="size-5" checked={conservar.includes(s.id)}
                      onChange={(e) => setConservar((c) => (e.target.checked ? [...c, s.id] : c.filter((x) => x !== s.id)))} />
                    <span className="flex-1">{s.nombre}<br /><span className="text-[#1f2a24]/70">{s.fisico} u. · {formatCLP(s.fisico * s.costo)}</span></span>
                    <span className="text-[#2f6b4f]">Conservar</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <p className="font-medium">Total a descartar: {formatCLP(descartar)}</p>
          <label className="block text-sm font-medium">Escriba CERRAR para confirmar
            <input value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off"
              className="mt-1 block min-h-11 w-full rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base" />
          </label>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <div className="flex gap-2">
            <Button disabled={pendiente || texto !== 'CERRAR'} className="flex-1">Cerrar semana</Button>
            <button type="button" className="min-h-11 flex-1 rounded-lg border border-[#2f6b4f]/40 px-4" onClick={() => ref.current?.close()}>Cancelar</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
