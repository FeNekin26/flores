import { createClient } from '@/lib/supabase/server';
import { Card } from '@/components/ui/Card';
import { ClienteForm } from '@/components/ClienteForm';

export default async function Page() {
  const { data } = await (await createClient()).from('ciudades').select('id, nombre').eq('activo', true).order('nombre');
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">Nuevo cliente</h1>
      <Card><ClienteForm ciudades={data ?? []} /></Card>
    </div>
  );
}
