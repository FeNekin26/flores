'use server';
import { revalidatePath } from 'next/cache';
import { createClient, getSesion } from '@/lib/supabase/server';
import { mensajeError } from '@/lib/errores';
import { gastoSchema } from '@/lib/schemas';

type Resultado = { ok: true } | { ok: false; error: string };

async function preparar(datos: unknown): Promise<{ ok: false; error: string } | { ok: true; fila: ReturnType<ReturnType<typeof gastoSchema>['parse']> }> {
  if ((await getSesion())?.rol !== 'admin') return { ok: false, error: 'No autorizado' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('configuracion').select('metodos_pago').eq('id', 1).single();
  if (error) return { ok: false, error: mensajeError(error) };
  const p = gastoSchema(data.metodos_pago as string[]).safeParse(datos);
  return p.success ? { ok: true, fila: p.data } : { ok: false, error: p.error.issues[0].message };
}

const listo = (): Resultado => { revalidatePath('/gastos'); revalidatePath('/ventas'); revalidatePath('/panel'); return { ok: true }; };

export async function crearGasto(datos: unknown): Promise<Resultado> {
  const p = await preparar(datos);
  if (!p.ok) return p;
  const { error } = await (await createClient()).from('gastos').insert({ ...p.fila, observaciones: p.fila.observaciones ?? null });
  return error ? { ok: false, error: mensajeError(error) } : listo();
}

export async function editarGasto(id: number, datos: unknown): Promise<Resultado> {
  const p = await preparar(datos);
  if (!p.ok) return p;
  const { data, error } = await (await createClient()).from('gastos').update({ ...p.fila, observaciones: p.fila.observaciones ?? null }).eq('id', id).select('id');
  if (error) return { ok: false, error: mensajeError(error) };
  return data.length ? listo() : { ok: false, error: 'El gasto ya no existe' };
}

export async function eliminarGasto(id: number): Promise<Resultado> {
  if ((await getSesion())?.rol !== 'admin') return { ok: false, error: 'No autorizado' };
  const { data, error } = await (await createClient()).from('gastos').delete().eq('id', id).select('id');
  if (error) return { ok: false, error: mensajeError(error) };
  return data.length ? listo() : { ok: false, error: 'El gasto ya no existe' };
}
