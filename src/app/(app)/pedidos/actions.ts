'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient, getSesion, rpc } from '@/lib/supabase/server';
import { normalizePhoneCL } from '@/lib/format';
import { pedidoEdicionSchema, pedidoSchema } from '@/lib/pedido';

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type ClienteEncontrado = { id: number; nombre: string; telefono: string; ciudad_id: number | null; direccion: string | null };

async function autorizado() {
  const s = await getSesion();
  return s?.rol === 'admin' || s?.rol === 'vendedor';
}
const idSchema = z.coerce.number({ error: 'Pedido no válido' }).int('Pedido no válido').positive('Pedido no válido');
const estadoSchema = z.enum(['pendiente', 'preparado', 'listo'], { error: 'Estado no válido' });
const motivoSchema = z.string({ error: 'Ingrese el motivo' }).trim().min(1, 'Ingrese el motivo de la cancelación');
const NO_AUTORIZADO = { ok: false, error: 'No autorizado' } as const;

export async function buscarClientePorTelefono(telefono: string): Promise<Resultado<{ cliente: ClienteEncontrado | null }>> {
  if (!(await autorizado())) return NO_AUTORIZADO;
  const t = normalizePhoneCL(telefono);
  if (!t) return { ok: false, error: 'Teléfono inválido' };
  const supabase = await createClient();
  const { data } = await supabase.from('clientes').select('id, nombre, telefono, ciudad_id, direccion').eq('telefono', t).maybeSingle();
  return { ok: true, cliente: data };
}

export async function crearPedido(datos: unknown, solicitudId: string): Promise<Resultado<{ id: number }>> {
  if (!(await autorizado())) return NO_AUTORIZADO;
  if (!z.uuid().safeParse(solicitudId).success) return { ok: false, error: 'Falta el identificador de la solicitud' };
  const p = pedidoSchema.safeParse(datos);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const { pago_inicial, ...resto } = p.data;
  const r = await rpc<number>('crear_pedido', {
    p: { ...resto, solicitud_id: solicitudId, lineas: resto.lineas.map((l) => ({ producto_id: l.producto_id, cantidad: l.cantidad, precio_unitario: l.precio_unitario })), pago_inicial, metodo_pago: pago_inicial?.metodo ?? resto.metodo_pago },
  });
  if (!r.ok) return r;
  revalidatePath('/pedidos');
  return { ok: true, id: r.data };
}

export async function editarPedido(idIn: number, datos: unknown): Promise<Resultado> {
  if (!(await autorizado())) return NO_AUTORIZADO;
  const pid = idSchema.safeParse(idIn);
  if (!pid.success) return { ok: false, error: pid.error.issues[0].message };
  const id = pid.data;
  const p = pedidoEdicionSchema.safeParse(datos);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const r = await rpc('actualizar_pedido', { p_pedido_id: id, p: p.data });
  if (!r.ok) return r;
  revalidatePath('/pedidos');
  revalidatePath(`/pedidos/${id}`);
  return { ok: true };
}

export async function cambiarEstado(idIn: number, estadoIn: string): Promise<Resultado> {
  if (!(await autorizado())) return NO_AUTORIZADO;
  const pid = idSchema.safeParse(idIn);
  if (!pid.success) return { ok: false, error: pid.error.issues[0].message };
  const estado = estadoSchema.safeParse(estadoIn);
  if (!estado.success) return { ok: false, error: estado.error.issues[0].message };
  const id = pid.data;
  const r = await rpc('cambiar_estado_pedido', { p_pedido_id: id, p_estado: estado.data });
  if (!r.ok) return r;
  revalidatePath('/pedidos');
  revalidatePath(`/pedidos/${id}`);
  return { ok: true };
}

/** Devuelve el saldo a favor del cliente (lo pagado que corresponde devolver). */
export async function cancelarPedido(idIn: number, motivoIn: string): Promise<Resultado<{ saldoAFavor: number }>> {
  if (!(await autorizado())) return NO_AUTORIZADO;
  const pid = idSchema.safeParse(idIn);
  if (!pid.success) return { ok: false, error: pid.error.issues[0].message };
  const motivo = motivoSchema.safeParse(motivoIn);
  if (!motivo.success) return { ok: false, error: motivo.error.issues[0].message };
  const id = pid.data;
  const r = await rpc<number>('cancelar_pedido', { p_pedido_id: id, p_motivo: motivo.data });
  if (!r.ok) return r;
  revalidatePath('/pedidos');
  revalidatePath(`/pedidos/${id}`);
  return { ok: true, saldoAFavor: r.data };
}

const pagoSchema = z.object({
  monto: z.coerce.number({ error: 'Ingrese el monto' }).int('El monto debe ser un número entero').positive('El monto debe ser mayor a cero'),
  metodo: z.string().trim().min(1, 'Indique el método de pago'),
  tipo: z.enum(['anticipo', 'parcial', 'total', 'devolucion']),
});

export async function registrarPago(idIn: number, datos: unknown): Promise<Resultado> {
  if (!(await autorizado())) return NO_AUTORIZADO;
  const pid = idSchema.safeParse(idIn);
  if (!pid.success) return { ok: false, error: pid.error.issues[0].message };
  const id = pid.data;
  const p = pagoSchema.safeParse(datos);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const r = await rpc('registrar_pago', { p_pedido_id: id, p_monto: p.data.monto, p_metodo: p.data.metodo, p_tipo: p.data.tipo });
  if (!r.ok) return r;
  revalidatePath('/pedidos');
  revalidatePath(`/pedidos/${id}`);
  return { ok: true };
}
