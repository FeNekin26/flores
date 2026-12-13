import { LogOut } from 'lucide-react';
import { redirect } from 'next/navigation';
import { getSesion } from '@/lib/supabase/server';
import { menuParaRol } from '@/lib/menu';
import { logout } from '../login/actions';
import { Nav } from './nav';
import { MenuMovil } from './menu-movil';
import { Notificaciones } from '@/components/Notificaciones';
import { Marca } from '@/components/Marca';

function Logo() {
  return (
    <div className="flex items-center gap-2">
      <span className="grid size-10 place-items-center rounded-full bg-white"><Marca size={34} /></span>
      <span className="hidden whitespace-nowrap text-base sm:inline font-semibold text-white lg:text-lg">Gestión de Flores</span>
    </div>
  );
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await getSesion();
  if (!s) redirect('/login');
  const items = menuParaRol(s.rol);
  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-64 shrink-0 bg-fucsia p-3 lg:block">
        <div className="mb-6 px-2 pt-2"><Logo /></div>
        <Nav items={items} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-fucsia text-white lg:bg-white lg:text-tinta">
          <div className="flex items-center justify-between gap-2 px-4 py-2">
            <MenuMovil>
              <Nav items={items} />
            </MenuMovil>
            <div className="lg:hidden"><Logo /></div>
            <p className="ml-auto hidden text-sm sm:block">
              <span className="font-medium">{s.nombre}</span>{' '}
              <span className="rounded-full bg-sol px-2 py-0.5 text-xs font-medium capitalize text-tinta">{s.rol}</span>
            </p>
            <Notificaciones />
            <form action={logout}>
              <button aria-label="Cerrar sesión" className="grid min-h-11 min-w-11 place-items-center whitespace-nowrap rounded-lg px-2 text-sm font-medium hover:bg-white/15 sm:underline sm:underline-offset-4 lg:text-fucsia lg:hover:bg-rosa">
                <LogOut aria-hidden className="size-5 sm:hidden" />
                <span className="hidden sm:inline">Cerrar sesión</span>
              </button>
            </form>
          </div>
          <div className="franja border-t-2 border-white lg:border-t-0" />
        </header>
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
