import { z } from 'zod';
import { normalizePhoneCL } from '@/lib/format';

const vacioAUndefined = (v: unknown) => (v === '' || v === null ? undefined : v);
const monto = z.coerce.number({ error: 'Ingrese un número' }).int('Debe ser un número entero').min(0, 'No puede ser negativo');

export const catalogoSchema = z.object({ nombre: z.string().trim().min(1, 'Ingrese un nombre') });

export const productoSchema = z.object({
  costo_adquisicion: monto,
  precio_venta: monto,
  umbral_stock_bajo: z.preprocess(vacioAUndefined, monto.default(10)),
});

export const usuarioSchema = z.object({
  email: z.string().trim().email('Correo inválido'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
  nombre: z.string().trim().min(1, 'Ingrese un nombre'),
  rol: z.enum(['admin', 'vendedor', 'repartidor']),
  telefono: z.preprocess(vacioAUndefined, z.string().optional()).transform((v, ctx) => {
    if (v === undefined) return undefined;
    const t = normalizePhoneCL(v);
    if (!t) ctx.addIssue({ code: 'custom', message: 'Teléfono inválido' });
    return t ?? undefined;
  }),
});

export const clienteSchema = z.object({
  nombre: z.string().trim().min(2, 'Ingrese el nombre del cliente'),
  telefono: z.string().transform((v, ctx) => {
    const t = normalizePhoneCL(v);
    if (!t) ctx.addIssue({ code: 'custom', message: 'Teléfono inválido' });
    return t ?? '';
  }),
  ciudad_id: z.coerce.number({ error: 'Seleccione una ciudad' }).int().positive('Seleccione una ciudad'),
  direccion: z.preprocess(vacioAUndefined, z.string().trim().optional()),
  observaciones: z.preprocess(vacioAUndefined, z.string().trim().optional()),
});
