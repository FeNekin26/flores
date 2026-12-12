'use client';
import { usePathname } from 'next/navigation';

// key={path}: al navegar el <details> se remonta y queda cerrado.
export function MenuMovil({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <details key={path} className="relative lg:hidden">
      <summary className="flex min-h-11 cursor-pointer list-none items-center px-2 text-2xl" aria-label="Menú">☰</summary>
      <div className="absolute left-0 top-full z-10 w-64 rounded-xl border bg-[#e8f3ec] p-3 shadow-lg">{children}</div>
    </details>
  );
}
