'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getSesion, rpc } from '@/lib/supabase/server';
import { movimientoSchema } from '@/lib/schemas';

type Resultado = { ok: true } | { ok: false; error: string };
const NO_AUTORIZADO = { ok: false, error: 'No autorizado' } as const;

export async function registrarMovimiento(datos: unknown): Promise<Resultado> {
  const s = await getSesion();
  if (s?.rol !== 'admin' && s?.rol !== 'vendedor') return NO_AUTORIZADO;
  const p = movimientoSchema.safeParse(datos);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const d = p.data;
  if (s.rol === 'vendedor' && d.tipo !== 'reposicion' && d.tipo !== 'merma') return NO_AUTORIZADO;
  const r = await rpc('registrar_movimiento', {
    p_producto_id: d.producto_id,
    p_tipo: d.tipo,
    p_cantidad: d.cantidad,
    p_costo_unitario: d.costo ?? null,
    p_motivo: d.motivo || null,
    p_actualizar_costo: d.tipo === 'reposicion' && d.actualizar_costo,
  });
  if (!r.ok) return r;
  revalidatePath('/inventario', 'layout');
  return { ok: true };
}

const cierreSchema = z.object({
  conservar: z.array(z.coerce.number().int().positive('Producto no válido')),
  confirmacion: z.literal('CERRAR', { error: 'Escriba CERRAR para confirmar' }),
});

export async function cerrarSemana(datos: unknown): Promise<Resultado> {
  if ((await getSesion())?.rol !== 'admin') return NO_AUTORIZADO;
  const p = cierreSchema.safeParse(datos);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const r = await rpc('cerrar_semana', { p_conservar: p.data.conservar });
  if (!r.ok) return r;
  revalidatePath('/inventario', 'layout');
  revalidatePath('/ventas');
  return { ok: true };
}
