'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const caja = 'min-h-11 rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base';

export function Filtros({ q, ciudad, agrupar, ciudades }: { q: string; ciudad: string; agrupar: boolean; ciudades: { id: number; nombre: string }[] }) {
  const router = useRouter();
  const [texto, setTexto] = useState(q);
  const [c, setC] = useState(ciudad);
  const [g, setG] = useState(agrupar);

  // Espera 300 ms sin teclear antes de buscar.
  useEffect(() => {
    const t = setTimeout(() => {
      const sp = new URLSearchParams();
      if (texto.trim()) sp.set('q', texto.trim());
      if (c) sp.set('ciudad', c);
      if (g) sp.set('agrupar', '1');
      router.replace(`/clientes${sp.size ? `?${sp}` : ''}`);
    }, 300);
    return () => clearTimeout(t);
  }, [texto, c, g, router]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <input aria-label="Buscar" placeholder="Buscar por nombre o teléfono" value={texto} onChange={(e) => setTexto(e.target.value)} className={`${caja} min-w-0 flex-1`} />
      <select aria-label="Ciudad" value={c} onChange={(e) => setC(e.target.value)} className={caja}>
        <option value="">Todas las ciudades</option>
        {ciudades.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
      </select>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={g} onChange={(e) => setG(e.target.checked)} className="size-5" />Agrupar por ciudad
      </label>
    </div>
  );
}
