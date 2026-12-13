'use client';
import { usePathname } from 'next/navigation';
import { Bell } from 'lucide-react';

// key={path}: al navegar el <details> se remonta y queda cerrado.
export function NotificacionesMenu({ total, children }: { total: number; children: React.ReactNode }) {
  const path = usePathname();
  return (
    <details key={path} className="relative">
      <summary
        className="relative flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-lg hover:bg-white/15 lg:hover:bg-rosa"
        aria-label={total > 0 ? `Avisos (${total})` : 'Avisos'}
      >
        <Bell aria-hidden size={24} />
        {total > 0 && (
          <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-sol text-xs font-semibold text-tinta">
            {total > 99 ? '99+' : total}
          </span>
        )}
      </summary>
      <div className="absolute right-0 top-full z-10 mt-2 w-72 rounded-xl bg-white p-2 text-tinta shadow-[0_12px_32px_-8px_rgba(59,36,22,0.45)]">
        {children}
      </div>
    </details>
  );
}
