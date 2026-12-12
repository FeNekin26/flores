'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ItemMenu } from '@/lib/menu';

export function Nav({ items }: { items: ItemMenu[] }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {items.map((m) => {
        const activo = path === m.href || path.startsWith(m.href + '/');
        return (
          <Link
            key={m.href}
            href={m.href}
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 ${activo ? 'bg-[#2f6b4f] text-white' : 'hover:bg-white'}`}
          >
            <span aria-hidden className="w-5 text-center">{m.icono}</span>
            {m.label}
          </Link>
        );
      })}
    </nav>
  );
}
