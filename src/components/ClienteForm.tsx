'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { crearCliente, actualizarCliente, type ResultadoCliente } from '@/app/(app)/clientes/actions';

type Cliente = { id: number; nombre: string; telefono: string; ciudad_id: number; direccion: string | null; observaciones: string | null };

/** Crea (sin `cliente`) o edita un cliente. `onSaved(id)` reemplaza la redirección por defecto (p. ej. en Pedidos). */
export function ClienteForm({ ciudades, cliente, onSaved, telefonoInicial }: {
  ciudades: { id: number; nombre: string }[];
  cliente?: Cliente;
  onSaved?: (id: number) => void;
  telefonoInicial?: string;
}) {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  const [r, setR] = useState<ResultadoCliente | null>(null);
  const [ok, setOk] = useState(false);

  function enviar(f: FormData, forzar = false) {
    const datos = Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v)]));
    empezar(async () => {
      const res = cliente ? await actualizarCliente(cliente.id, datos) : await crearCliente(datos, forzar);
      setR(res);
      setOk(res.ok);
      if (res.ok && !cliente) (onSaved ?? ((id) => router.push(`/clientes/${id}`)))(res.id);
      else if (res.ok) onSaved?.(res.id);
    });
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); enviar(new FormData(e.currentTarget)); }} className="space-y-3">
      <Input label="Nombre" name="nombre" defaultValue={cliente?.nombre} required />
      <Input label="Teléfono" name="telefono" type="tel" inputMode="tel" placeholder="9 1234 5678" defaultValue={cliente?.telefono ?? telefonoInicial} required />
      <label className="block text-sm font-medium">
        Ciudad
        <select name="ciudad_id" defaultValue={cliente?.ciudad_id ?? ''} required
          className="mt-1 block min-h-11 w-full rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base">
          <option value="" disabled>Seleccione…</option>
          {ciudades.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </label>
      <Input label="Dirección" name="direccion" defaultValue={cliente?.direccion ?? ''} />
      <Input label="Observaciones" name="observaciones" defaultValue={cliente?.observaciones ?? ''} />

      {r && !r.ok && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
          {r.existente ? (
            <p>Ya existe: <Link className="font-medium underline" href={`/clientes/${r.existente.id}`}>{r.existente.nombre}</Link></p>
          ) : <p>{r.error}</p>}
          {r.similares && (
            <>
              <ul className="mt-2 list-disc pl-5">
                {r.similares.map((s) => (
                  <li key={s.id}><Link className="underline" href={`/clientes/${s.id}`}>{s.nombre}</Link> · {s.telefono}</li>
                ))}
              </ul>
              <button type="button" disabled={pendiente} className="mt-3 min-h-11 rounded-lg border border-red-800 px-3 font-medium"
                onClick={(e) => enviar(new FormData(e.currentTarget.form!), true)}>
                Crear de todas formas
              </button>
            </>
          )}
        </div>
      )}
      {ok && cliente && <p role="status" className="text-sm text-[#2f6b4f]">Cambios guardados</p>}
      <Button disabled={pendiente}>{cliente ? 'Guardar cambios' : 'Crear cliente'}</Button>
    </form>
  );
}
