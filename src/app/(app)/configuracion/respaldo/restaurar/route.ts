import { NextResponse, type NextRequest } from 'next/server';
import { createClient, getSesion, rpc } from '@/lib/supabase/server';
import { crearRespaldo, esRespaldo } from '@/lib/respaldo';
import { guardarRespaldo } from '@/lib/respaldo-storage';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const volver = (q: string) => NextResponse.redirect(new URL(`/configuracion?tab=respaldos&${q}`, request.url), 303);
  const fallo = (m: string) => volver(`error=${encodeURIComponent(m)}`);

  const s = await getSesion();
  if (s?.rol !== 'admin') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) return fallo('El archivo es demasiado grande (máximo 4 MB)');

  let form: FormData;
  try { form = await request.formData(); } catch { return fallo('No se pudo leer el formulario'); }
  if (form.get('confirmacion') !== 'RESTAURAR') return fallo('Escriba RESTAURAR para confirmar');
  const archivo = form.get('archivo');
  if (!(archivo instanceof File) || archivo.size === 0) return fallo('Seleccione el archivo de respaldo');
  if (archivo.size > MAX_BYTES) return fallo('El archivo es demasiado grande (máximo 4 MB)');

  let datos: unknown;
  try { datos = JSON.parse(await archivo.text()); } catch { return fallo('El archivo no es un respaldo válido'); }
  if (!esRespaldo(datos)) return fallo('El archivo no es un respaldo válido');

  try {
    const actual = await crearRespaldo(await createClient());
    await guardarRespaldo(`antes-de-restaurar-${new Date().toISOString().replace(/[:.]/g, '-')}.json`, actual);
  } catch {
    return fallo('No se pudo guardar la copia de los datos actuales; no se restauró nada');
  }

  const r = await rpc('restaurar_respaldo', { p: datos });
  return r.ok ? volver('ok=1') : fallo(r.error);
}
