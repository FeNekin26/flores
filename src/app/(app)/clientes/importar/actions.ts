'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { rpc, type Resultado } from '@/lib/supabase/server';
import type { Contacto } from '@/lib/importar';

const esquema = z.object({
  ciudadId: z.number().int().positive('Ciudad no válida'),
  contactos: z.array(z.object({
    nombre: z.string().trim().min(2, 'Nombre inválido').max(80, 'Nombre inválido'),
    telefono: z.string().regex(/^\+56[2-9]\d{8}$/, 'Teléfono inválido'),
  })).max(5000, 'Máximo 5000 contactos por importación'),
});

type Conteo = { nuevos: number; existentes: number };

async function ejecutar(ciudadId: number, contactos: Contacto[], simular: boolean): Promise<Resultado<Conteo>> {
  const p = esquema.safeParse({ ciudadId, contactos });
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  return rpc<Conteo>('importar_clientes', { p_ciudad_id: p.data.ciudadId, p_contactos: p.data.contactos, p_simular: simular });
}

export async function simularImportacion(ciudadId: number, contactos: Contacto[]) {
  return ejecutar(ciudadId, contactos, true);
}

export async function confirmarImportacion(ciudadId: number, contactos: Contacto[]) {
  const r = await ejecutar(ciudadId, contactos, false);
  if (r.ok) revalidatePath('/clientes');
  return r;
}
