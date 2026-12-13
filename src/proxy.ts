import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { menuParaRol, rutaPermitida, type Rol } from '@/lib/menu';

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { pathname } = request.nextUrl;
  const ir = (ruta: string) => {
    const r = NextResponse.redirect(new URL(ruta, request.url));
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return pathname === '/login' ? response : ir('/login');

  const { data: perfil } = await supabase.from('perfiles').select('rol, activo').eq('id', user.id).maybeSingle();
  if (!perfil || !perfil.activo) {
    await supabase.auth.signOut();
    return ir('/login?error=desactivado');
  }
  const rol = perfil.rol as Rol;
  const inicio = menuParaRol(rol)[0].href;
  if (pathname === '/login' || pathname === '/') return ir(inicio);
  if (!rutaPermitida(rol, pathname)) return ir(inicio);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/respaldo-diario).*)'],
};
