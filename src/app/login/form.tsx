'use client';
import { useActionState } from 'react';
import { login } from './actions';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Marca } from '@/components/Marca';

export function LoginForm({ desactivado }: { desactivado: boolean }) {
  const [error, accion, pendiente] = useActionState(login, null);
  return (
    <main className="flex min-h-screen items-center justify-center bg-fucsia p-4">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_-20px_rgba(59,36,22,0.6)]">
        <div className="franja" />
        <div className="p-6">
          <div className="mb-5 flex flex-col items-center gap-2 text-center">
            <Marca size={72} />
            <h1 className="text-2xl font-semibold text-fucsia">Gestión de Flores</h1>
          </div>
          <form action={accion} className="space-y-3">
            <Input label="Correo" name="email" type="email" autoComplete="email" required />
            <Input label="Contraseña" name="password" type="password" autoComplete="current-password" required />
            {(error || desactivado) && (
              <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{error ?? 'Usuario desactivado'}</p>
            )}
            <Button type="submit" disabled={pendiente} className="w-full">{pendiente ? 'Ingresando…' : 'Ingresar'}</Button>
          </form>
        </div>
      </div>
    </main>
  );
}
