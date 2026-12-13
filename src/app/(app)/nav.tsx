'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutGrid, ClipboardList, Users, Truck, Flower2, TrendingUp, Receipt, FileText, Settings } from 'lucide-react';
import type { ItemMenu } from '@/lib/menu';

const ICONOS = {
  panel: LayoutGrid, pedidos: ClipboardList, clientes: Users, entregas: Truck, inventario: Flower2,
  ventas: TrendingUp, gastos: Receipt, reportes: FileText, configuracion: Settings,
} as Record<string, typeof LayoutGrid>;

export function Nav({ items }: { items: ItemMenu[] }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {items.map((m) => {
        const activo = path === m.href || path.startsWith(m.href + '/');
        const Icono = ICONOS[m.icono] ?? LayoutGrid;
        return (
          <Link
            key={m.href}
            href={m.href}
            aria-current={activo ? 'page' : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium ${activo ? 'bg-sol text-tinta' : 'text-white hover:bg-white/15'}`}
          >
            <Icono aria-hidden size={18} strokeWidth={2} />
            {m.label}
          </Link>
        );
      })}
    </nav>
  );
}
