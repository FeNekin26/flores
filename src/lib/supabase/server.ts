import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Rol } from '@/lib/menu';
import { mensajeError } from '@/lib/errores';

export async function createClient() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server Component: el proxy ya refresca la sesión.
        }
      },
    },
  });
}

export type Sesion = { userId: string; rol: Rol; nombre: string };

export async function getSesion(): Promise<Sesion | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: perfil } = await supabase.from('perfiles').select('nombre, rol, activo').eq('id', user.id).maybeSingle();
  if (!perfil || !perfil.activo) return null;
  return { userId: user.id, rol: perfil.rol as Rol, nombre: perfil.nombre };
}

export type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

export async function rpc<T>(nombre: string, args: Record<string, unknown>): Promise<Resultado<T>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(nombre, args);
    if (error) return { ok: false, error: mensajeError(error) };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: 'Ocurrió un error, intente nuevamente' };
  }
}
