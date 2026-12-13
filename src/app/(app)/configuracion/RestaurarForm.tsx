'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export function RestaurarForm() {
  const [texto, setTexto] = useState('');
  return (
    <form action="/configuracion/respaldo/restaurar" method="post" encType="multipart/form-data" className="space-y-3">
      <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-800">
        Esto reemplaza TODOS los datos actuales por los del respaldo. Antes se guarda una copia de los datos actuales.
      </p>
      <label className="block text-sm font-medium">Archivo de respaldo (.json)
        <input type="file" name="archivo" accept=".json,application/json" required className="mt-1 block min-h-11 w-full text-base" />
      </label>
      <Input label="Escriba RESTAURAR para confirmar" name="confirmacion" value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" />
      <Button disabled={texto !== 'RESTAURAR'}>Restaurar respaldo</Button>
    </form>
  );
}
