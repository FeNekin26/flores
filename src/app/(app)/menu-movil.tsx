'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

export function MenuMovil({ children }: { children: React.ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const path = usePathname();
  useEffect(() => setAbierto(false), [path]);
  return (
    <details
      className="relative lg:hidden"
      open={abierto}
      onToggle={(e) => setAbierto(e.currentTarget.open)}
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center px-2 text-2xl" aria-label="Menú">☰</summary>
      <div className="absolute left-0 top-full z-10 w-64 rounded-xl border bg-[#e8f3ec] p-3 shadow-lg">{children}</div>
    </details>
  );
}
