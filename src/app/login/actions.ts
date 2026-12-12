'use server';
import { redirect } from 'next/navigation';
import { createClient, getSesion } from '@/lib/supabase/server';
import { menuParaRol } from '@/lib/menu';

export async function login(_: string | null, formData: FormData): Promise<string | null> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get('email') ?? '').trim(),
    password: String(formData.get('password') ?? ''),
  });
  if (error) return 'Correo o contraseña incorrectos';
  const sesion = await getSesion();
  redirect(sesion ? menuParaRol(sesion.rol)[0].href : '/login?error=desactivado');
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
