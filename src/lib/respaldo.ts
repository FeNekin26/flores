import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

/** Tablas que se restauran, en orden de inserción (respeta las claves foráneas). */
export const TABLAS_RESPALDO = [
  'ciudades', 'tipos_flor', 'tamanos_flor', 'productos', 'configuracion', 'clientes', 'semanas_stock', 'pedidos',
  'lineas_pedido', 'movimientos_stock', 'pagos', 'eventos_entrega', 'lineas_evento_entrega', 'gastos',
] as const;

/** Se exportan pero no se restauran: los usuarios viven en Auth y el historial no se reescribe. */
const SOLO_EXPORTAR = ['perfiles', 'historial'] as const;

export type Respaldo = {
  formato: 'flores-respaldo';
  version: 1;
  creado_en: string;
  tablas: Record<string, Record<string, unknown>[]>;
};

const esquema = z.object({
  formato: z.literal('flores-respaldo'),
  version: z.literal(1),
  tablas: z.looseObject(
    Object.fromEntries(TABLAS_RESPALDO.map((t) => [t, z.array(z.record(z.string(), z.unknown()))])),
  ),
});

export function esRespaldo(x: unknown): x is Respaldo {
  return esquema.safeParse(x).success;
}

const PAGINA = 1000;

async function leerTabla(supabase: SupabaseClient, tabla: string): Promise<Record<string, unknown>[]> {
  const orden = tabla === 'lineas_evento_entrega' ? ['evento_id', 'linea_pedido_id'] : ['id'];
  const filas: Record<string, unknown>[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    let q = supabase.from(tabla).select('*');
    for (const c of orden) q = q.order(c);
    const { data, error } = await q.range(desde, desde + PAGINA - 1);
    if (error) throw new Error(`No se pudo leer ${tabla}: ${error.message}`);
    filas.push(...data);
    if (data.length < PAGINA) return filas;
  }
}

export async function crearRespaldo(supabase: SupabaseClient): Promise<Respaldo> {
  const tablas: Respaldo['tablas'] = {};
  for (const t of [...TABLAS_RESPALDO, ...SOLO_EXPORTAR]) tablas[t] = await leerTabla(supabase, t);
  return { formato: 'flores-respaldo', version: 1, creado_en: new Date().toISOString(), tablas };
}
