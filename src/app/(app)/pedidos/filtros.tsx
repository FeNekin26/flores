'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ESTADO_PAGO, ESTADO_PEDIDO } from '@/lib/pedido';

const caja = 'min-h-11 rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base';
export type FiltrosPedido = { q: string; ciudad: string; estado: string; pago: string; por: string; desde: string; hasta: string; falta: string };

export function Filtros({ inicial, ciudades }: { inicial: FiltrosPedido; ciudades: { id: number; nombre: string }[] }) {
  const router = useRouter();
  const [f, setF] = useState(inicial);
  const set = (k: keyof FiltrosPedido, v: string) => setF((x) => ({ ...x, [k]: v }));

  // Espera 300 ms sin cambios antes de actualizar la URL.
  useEffect(() => {
    const t = setTimeout(() => {
      const sp = new URLSearchParams();
      for (const [k, v] of Object.entries(f)) if (v.trim() && !(k === 'por' && !f.desde && !f.hasta)) sp.set(k, v.trim());
      router.replace(`/pedidos${sp.size ? `?${sp}` : ''}`);
    }, 300);
    return () => clearTimeout(t);
  }, [f, router]);

  return (
    <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-end">
      <input aria-label="Buscar" placeholder="Buscar por cliente, teléfono, ciudad o N°" value={f.q} onChange={(e) => set('q', e.target.value)} className={`${caja} col-span-2 min-w-0 md:flex-1`} />
      <select aria-label="Ciudad" value={f.ciudad} onChange={(e) => set('ciudad', e.target.value)} className={caja}>
        <option value="">Todas las ciudades</option>
        {ciudades.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select>
      <select aria-label="Estado" value={f.estado} onChange={(e) => set('estado', e.target.value)} className={caja}>
        <option value="">Todos los estados</option>
        {Object.entries(ESTADO_PEDIDO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <select aria-label="Estado de pago" value={f.pago} onChange={(e) => set('pago', e.target.value)} className={caja}>
        <option value="">Todos los pagos</option>
        {Object.entries(ESTADO_PAGO).filter(([k]) => k !== 'anulado').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <select aria-label="Tipo de fecha" value={f.por} onChange={(e) => set('por', e.target.value)} className={caja}>
        <option value="">Fecha de entrega</option>
        <option value="pedido">Fecha de pedido</option>
      </select>
      <input aria-label="Desde" type="date" value={f.desde} onChange={(e) => set('desde', e.target.value)} className={caja} />
      <input aria-label="Hasta" type="date" value={f.hasta} onChange={(e) => set('hasta', e.target.value)} className={caja} />
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={f.falta === '1'} onChange={(e) => set('falta', e.target.checked ? '1' : '')} className="size-5" />Falta stock
      </label>
    </div>
  );
}
