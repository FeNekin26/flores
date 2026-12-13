import { createClient } from '@/lib/supabase/server';
import { Card } from '@/components/ui/Card';
import { Importador } from './importador';

export default async function Page() {
  const { data } = await (await createClient()).from('ciudades').select('id, nombre').eq('activo', true).order('nombre');
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">Importar contactos</h1>
      <Card>
        <p className="text-sm">Exporte sus contactos desde el teléfono y suba el archivo aquí:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li><b>Android:</b> Contactos → Exportar → archivo .vcf.</li>
          <li><b>iPhone:</b> icloud.com → Contactos → Exportar vCard.</li>
          <li><b>Google:</b> contacts.google.com → Exportar → CSV de Google.</li>
        </ul>
      </Card>
      <Card><Importador ciudades={data ?? []} /></Card>
    </div>
  );
}
