'use client';
import { useActionState } from 'react';
import { login } from './actions';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';

export function LoginForm({ desactivado }: { desactivado: boolean }) {
  const [error, accion, pendiente] = useActionState(login, null);
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <h1 className="mb-4 text-xl font-semibold text-[#2f6b4f]">Gestión de Flores</h1>
        <form action={accion} className="space-y-3">
          <Input label="Correo" name="email" type="email" autoComplete="email" required />
          <Input label="Contraseña" name="password" type="password" autoComplete="current-password" required />
          {(error || desactivado) && (
            <p role="alert" className="text-sm text-red-700">{error ?? 'Usuario desactivado'}</p>
          )}
          <Button type="submit" disabled={pendiente} className="w-full">Ingresar</Button>
        </form>
      </Card>
    </main>
  );
}
