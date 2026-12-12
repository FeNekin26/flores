'use server';
import { revalidatePath } from 'next/cache';
import { createClient, getSesion } from '@/lib/supabase/server';
import { mensajeError } from '@/lib/errores';
import { clienteSchema } from '@/lib/schemas';

type Dato = { id: number; nombre: string; telefono?: string };
export type ResultadoCliente =
  | { ok: true; id: number }
  | { ok: false; error: string; existente?: Dato; similares?: Dato[] };

async function autorizado() {
  const s = await getSesion();
  return s?.rol === 'admin' || s?.rol === 'vendedor';
}

/** Crea un cliente. Si `forzar` es falso y hay nombres parecidos en la ciudad, devuelve la lista sin crear. */
export async function crearCliente(datos: Record<string, string>, forzar = false): Promise<ResultadoCliente> {
  if (!(await autorizado())) return { ok: false, error: 'No autorizado' };
  const p = clienteSchema.safeParse(datos);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const supabase = await createClient();

  const { data: existente } = await supabase.from('clientes').select('id, nombre').eq('telefono', p.data.telefono).maybeSingle();
  if (existente) return { ok: false, error: `Ya existe: ${existente.nombre}`, existente };

  if (!forzar) {
    const { data: similares } = await supabase.rpc('clientes_similares', { p_nombre: p.data.nombre, p_ciudad_id: p.data.ciudad_id });
    if (similares?.length) return { ok: false, error: 'Hay clientes con nombre parecido en esta ciudad', similares };
  }

  const { data, error } = await supabase.from('clientes').insert(p.data).select('id').single();
  if (error) return { ok: false, error: mensajeError(error) };
  revalidatePath('/clientes');
  return { ok: true, id: data.id };
}

export async function actualizarCliente(id: number, datos: Record<string, string>): Promise<ResultadoCliente> {
  if (!(await autorizado())) return { ok: false, error: 'No autorizado' };
  const p = clienteSchema.safeParse(datos);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const supabase = await createClient();
  const { data: otro } = await supabase.from('clientes').select('id, nombre').eq('telefono', p.data.telefono).neq('id', id).maybeSingle();
  if (otro) return { ok: false, error: `Ya existe: ${otro.nombre}`, existente: otro };
  const { error } = await supabase.from('clientes')
    .update({ ...p.data, direccion: p.data.direccion ?? null, observaciones: p.data.observaciones ?? null }).eq('id', id);
  if (error) return { ok: false, error: mensajeError(error) };
  revalidatePath('/clientes');
  revalidatePath(`/clientes/${id}`);
  return { ok: true, id };
}
