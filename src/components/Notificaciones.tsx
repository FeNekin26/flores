import Link from 'next/link';
import { rpc } from '@/lib/supabase/server';
import { textoNotificacion, type Notificacion } from '@/lib/notificaciones';
import { hoySantiago } from '@/lib/format';
import { NotificacionesMenu } from './NotificacionesMenu';

export async function Notificaciones() {
  const r = await rpc<Notificacion[]>('notificaciones', { p_hoy: hoySantiago() });
  const lista = r.ok ? r.data : [];
  const total = lista.reduce((s, n) => s + n.cantidad, 0);
  return (
    <NotificacionesMenu total={total}>
      {lista.length === 0 ? (
        <p className="px-3 py-2 text-sm">Sin avisos</p>
      ) : (
        <ul>
          {lista.map((n) => {
            const { texto, href } = textoNotificacion(n);
            return (
              <li key={n.tipo}>
                <Link href={href} className="block rounded-lg px-3 py-2.5 text-sm hover:bg-rosa">{texto}</Link>
              </li>
            );
          })}
        </ul>
      )}
    </NotificacionesMenu>
  );
}
