import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Respaldo } from '@/lib/respaldo';

export const BUCKET = 'respaldos';

/** Sube un respaldo al bucket privado, creándolo si falta. */
export async function guardarRespaldo(nombre: string, respaldo: Respaldo) {
  const storage = createAdminClient().storage;
  const { data: buckets } = await storage.listBuckets();
  if (!buckets?.some((b) => b.name === BUCKET)) {
    const { error } = await storage.createBucket(BUCKET, { public: false });
    if (error) throw new Error(`No se pudo crear el bucket: ${error.message}`);
  }
  const { error } = await storage.from(BUCKET).upload(nombre, JSON.stringify(respaldo), {
    contentType: 'application/json', upsert: true,
  });
  if (error) throw new Error(`No se pudo guardar el respaldo: ${error.message}`);
  return storage;
}
