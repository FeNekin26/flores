'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/Button';
import { leerContactos, type Invalido, type Contacto } from '@/lib/importar';
import { simularImportacion, confirmarImportacion } from './actions';

type Vista = { contactos: Contacto[]; invalidos: Invalido[]; nuevos: number; existentes: number };

export function Importador({ ciudades }: { ciudades: { id: number; nombre: string }[] }) {
  const router = useRouter();
  const [ciudadId, setCiudadId] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vista, setVista] = useState<Vista | null>(null);
  const [error, setError] = useState('');
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, guardar] = useTransition();

  async function simular(file: File | null, ciudad: string) {
    setVista(null);
    setError('');
    if (!file || !ciudad) return;
    setLeyendo(true);
    try {
      const { validos, invalidos } = leerContactos(await file.text(), file.name);
      const r = await simularImportacion(Number(ciudad), validos);
      if (!r.ok) setError(r.error);
      else setVista({ contactos: validos, invalidos, ...r.data });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo');
    } finally {
      setLeyendo(false);
    }
  }

  function importar() {
    if (!vista) return;
    guardar(async () => {
      const r = await confirmarImportacion(Number(ciudadId), vista.contactos);
      if (!r.ok) setError(r.error);
      else router.push(`/clientes?importados=${r.data.nuevos}`);
    });
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium">
        Ciudad de los clientes
        <select value={ciudadId} required
          onChange={(e) => { setCiudadId(e.target.value); simular(archivo, e.target.value); }}
          className="mt-1 block min-h-11 w-full rounded-lg border border-tierra/30 bg-white px-3 py-2 text-base">
          <option value="" disabled>Seleccione…</option>
          {ciudades.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium">
        Archivo de contactos (.vcf o .csv)
        <input type="file" accept=".vcf,.csv"
          onChange={(e) => { const f = e.target.files?.[0] ?? null; setArchivo(f); simular(f, ciudadId); }}
          className="mt-1 block min-h-11 w-full text-base" />
      </label>
      {archivo && !ciudadId && <p className="text-sm text-tinta/70">Elija la ciudad para ver el resumen.</p>}
      {leyendo && <p role="status" className="text-sm">Leyendo contactos…</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {vista && (
        <div className="space-y-1 text-sm">
          <p><b>{vista.nuevos}</b> clientes nuevos</p>
          <p><b>{vista.existentes}</b> ya existían (no se tocan)</p>
          <p><b>{vista.invalidos.length}</b> no se pueden importar</p>
          {vista.invalidos.length > 0 && (
            <details className="rounded-lg bg-rosa p-2">
              <summary className="min-h-8 cursor-pointer">Ver cuáles</summary>
              <ul className="mt-1 list-disc pl-5">
                {vista.invalidos.map((i, k) => <li key={k}>{i.nombre || '(sin nombre)'}: {i.motivo}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}
      <Button type="button" onClick={importar} disabled={!vista || vista.nuevos === 0 || guardando} className="w-full">
        {guardando ? 'Importando…' : `Importar ${vista?.nuevos ?? 0} ${vista?.nuevos === 1 ? 'cliente' : 'clientes'}`}
      </Button>
    </div>
  );
}
