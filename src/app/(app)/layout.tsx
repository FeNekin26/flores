import { redirect } from 'next/navigation';
import { getSesion } from '@/lib/supabase/server';
import { menuParaRol } from '@/lib/menu';
import { logout } from '../login/actions';
import { Nav } from './nav';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await getSesion();
  if (!s) redirect('/login');
  const items = menuParaRol(s.rol);
  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-60 shrink-0 border-r border-[#2f6b4f]/15 bg-[#e8f3ec] p-3 lg:block">
        <p className="mb-4 px-3 text-lg font-semibold text-[#2f6b4f]">Gestión de Flores</p>
        <Nav items={items} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-[#2f6b4f]/15 bg-white px-4 py-2">
          <details className="relative lg:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center px-2 text-2xl" aria-label="Menú">☰</summary>
            <div className="absolute left-0 top-full z-10 w-64 rounded-xl border bg-[#e8f3ec] p-3 shadow-lg">
              <Nav items={items} />
            </div>
          </details>
          <p className="ml-auto text-sm">
            <span className="font-medium">{s.nombre}</span> <span className="capitalize text-[#2f6b4f]">({s.rol})</span>
          </p>
          <form action={logout}>
            <button className="min-h-11 px-2 text-sm text-[#2f6b4f] underline">Cerrar sesión</button>
          </form>
        </header>
        <main className="flex-1 p-4">{children}</main>
      </div>
    </div>
  );
}
