import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { crearRespaldo } from '@/lib/respaldo';
import { BUCKET, guardarRespaldo } from '@/lib/respaldo-storage';
import { hoySantiago } from '@/lib/format';
import { aBorrar, autorizado } from './logica';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!autorizado(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  }
  try {
    const archivo = `diario-${hoySantiago()}.json`;
    const storage = await guardarRespaldo(archivo, await crearRespaldo(createAdminClient()));
    const { data } = await storage.from(BUCKET).list('', { limit: 1000 });
    const borrar = aBorrar((data ?? []).map((o) => o.name));
    if (borrar.length) await storage.from(BUCKET).remove(borrar);
    return NextResponse.json({ ok: true, archivo });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : 'Error' }, { status: 500 });
  }
}
