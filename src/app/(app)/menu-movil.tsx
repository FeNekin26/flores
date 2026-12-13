'use client';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';

// key={path}: al navegar el <details> se remonta y queda cerrado.
export function MenuMovil({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <details key={path} className="relative lg:hidden">
      <summary className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-lg text-white hover:bg-white/15" aria-label="Menú">
        <Menu aria-hidden size={24} />
      </summary>
      <div className="absolute left-0 top-full z-10 mt-2 w-64 rounded-xl bg-fucsia p-3 shadow-[0_12px_32px_-8px_rgba(59,36,22,0.45)]">{children}</div>
    </details>
  );
}
