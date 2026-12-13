import { NextResponse } from 'next/server';
import { createClient, getSesion } from '@/lib/supabase/server';
import { crearRespaldo } from '@/lib/respaldo';
import { hoySantiago } from '@/lib/format';

export const dynamic = 'force-dynamic';

export async function GET() {
  const s = await getSesion();
  if (s?.rol !== 'admin') return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  const respaldo = await crearRespaldo(await createClient());
  return new NextResponse(JSON.stringify(respaldo), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="flores-respaldo-${hoySantiago()}.json"`,
    },
  });
}
