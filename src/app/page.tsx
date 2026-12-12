import { redirect } from 'next/navigation';
import { getSesion } from '@/lib/supabase/server';
import { menuParaRol } from '@/lib/menu';

export default async function Home() {
  const s = await getSesion();
  redirect(s ? menuParaRol(s.rol)[0].href : '/login');
}
