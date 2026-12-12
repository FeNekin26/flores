'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getSesion, rpc } from '@/lib/supabase/server';
import { entregaSchema } from '@/lib/pedido';

type Resultado = { ok: true } | { ok: false; error: string };

export async function registrarEntrega(datos: unknown): Promise<Resultado> {
  if (!(await getSesion())) return { ok: false, error: 'No autorizado' }; // admin, vendedor o repartidor; la BD acota al repartidor
  const p = entregaSchema.safeParse(datos);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const e = p.data;
  const r = await rpc('registrar_entrega', {
    p_evento_id: e.evento_id, p_pedido_id: e.pedido_id, p_estado: e.estado, p_lineas: e.estado === 'entregado' ? e.lineas : [],
    p_motivo: e.motivo ?? null, p_nueva_fecha: e.nueva_fecha ?? null, p_repartidor_id: e.repartidor_id ?? null,
  });
  if (!r.ok) return r;
  revalidatePath('/entregas');
  return { ok: true };
}

export async function asignarRepartidor(pedidoIn: unknown, repartidorIn: unknown): Promise<Resultado> {
  const s = await getSesion();
  if (s?.rol !== 'admin' && s?.rol !== 'vendedor') return { ok: false, error: 'No autorizado' };
  const id = z.coerce.number().int().positive().safeParse(pedidoIn);
  const rep = z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable()).safeParse(repartidorIn);
  if (!id.success || !rep.success) return { ok: false, error: 'Datos no válidos' };
  const r = await rpc('actualizar_pedido', { p_pedido_id: id.data, p: { repartidor_id: rep.data } });
  if (!r.ok) return r;
  revalidatePath('/entregas');
  return { ok: true };
}
