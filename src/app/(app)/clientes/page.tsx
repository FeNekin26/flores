import Link from 'next/link';
import { Upload } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { formatCLP, limpiarBusqueda } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { Filtros } from './filtros';

type Fila = { id: number; nombre: string; telefono: string; ciudad: string; deuda: number; total_comprado: number };

function Item({ c }: { c: Fila }) {
  return (
    <li>
      <Link href={`/clientes/${c.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 rounded-lg px-2 py-2 hover:bg-rosa">
        <span><span className="font-medium">{c.nombre}</span> <span className="text-sm text-tinta/70">{c.telefono} · {c.ciudad}</span></span>
        <span className="text-sm">{c.deuda > 0 ? <span className="font-medium text-red-700">Debe {formatCLP(c.deuda)}</span> : <span className="text-fucsia">Al día</span>}</span>
      </Link>
    </li>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; ciudad?: string; agrupar?: string; importados?: string }> }) {
  const { q = '', ciudad = '', agrupar, importados } = await searchParams;
  const supabase = await createClient();
  let query = supabase.from('v_clientes').select('id, nombre, telefono, ciudad, deuda, total_comprado').order('nombre');
  const limpio = limpiarBusqueda(q);
  if (limpio) {
    const digitos = limpio.replace(/\D/g, '');
    query = query.or(`nombre.ilike.%${limpio}%${digitos ? `,telefono.ilike.%${digitos}%` : ''}`);
  }
  if (/^\d+$/.test(ciudad)) query = query.eq('ciudad_id', Number(ciudad));
  const [{ data }, { data: ciudades }] = await Promise.all([query, supabase.from('ciudades').select('id, nombre').order('nombre')]);
  const filas = (data ?? []) as Fila[];

  const grupos = new Map<string, Fila[]>();
  if (agrupar) for (const f of filas) grupos.set(f.ciudad, [...(grupos.get(f.ciudad) ?? []), f]);

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Clientes</h1>
        <div className="flex gap-2">
          <Link href="/clientes/importar" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-fucsia px-4 font-medium text-fucsia">
            <Upload size={18} aria-hidden /> Importar contactos
          </Link>
          <Link href="/clientes/nuevo" className="inline-flex min-h-11 items-center rounded-lg bg-fucsia px-4 font-medium text-white">Nuevo cliente</Link>
        </div>
      </div>
      {/^\d+$/.test(importados ?? '') && <p role="status" className="rounded-lg bg-rosa p-3 text-sm">{importados === '1' ? 'Se importó 1 cliente' : `Se importaron ${importados} clientes`}</p>}
      <Filtros q={q} ciudad={ciudad} agrupar={!!agrupar} ciudades={ciudades ?? []} />
      <Card>
        {filas.length === 0 ? <p className="text-sm">No hay clientes que coincidan.</p> : agrupar ? (
          [...grupos].map(([nombre, items]) => (
            <section key={nombre} className="mb-3 last:mb-0">
              <h2 className="px-2 font-semibold text-fucsia">{nombre} ({items.length})</h2>
              <ul>{items.map((c) => <Item key={c.id} c={c} />)}</ul>
            </section>
          ))
        ) : <ul>{filas.map((c) => <Item key={c.id} c={c} />)}</ul>}
      </Card>
    </div>
  );
}
