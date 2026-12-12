import { z } from 'zod';
import { normalizePhoneCL } from '@/lib/format';
import { fechaValida } from '@/lib/periodos';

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

const entero = (msg: string) => z.coerce.number({ error: msg }).int('Debe ser un número entero');

export const TIPOS_MOVIMIENTO = ['inicial', 'reposicion', 'merma', 'ajuste'] as const;

export const movimientoSchema = z
  .object({
    producto_id: z.coerce.number({ error: 'Producto no válido' }).int('Producto no válido').positive('Producto no válido'),
    tipo: z.enum(TIPOS_MOVIMIENTO, { error: 'Tipo de movimiento no válido' }),
    cantidad: entero('Ingrese la cantidad'),
    costo: z.preprocess(vacioAUndefined, monto.optional()),
    motivo: z.preprocess((v) => (typeof v === 'string' ? v.trim() : v), z.string().optional()),
    actualizar_costo: z.boolean().default(false),
  })
  .superRefine((d, ctx) => {
    if (d.tipo === 'ajuste' ? d.cantidad === 0 : d.cantidad <= 0)
      ctx.addIssue({ code: 'custom', path: ['cantidad'], message: d.tipo === 'ajuste' ? 'El ajuste no puede ser 0' : 'La cantidad debe ser mayor a cero' });
    if ((d.tipo === 'merma' || d.tipo === 'ajuste') && !d.motivo)
      ctx.addIssue({ code: 'custom', path: ['motivo'], message: 'Debe indicar un motivo' });
  });

export const CATEGORIAS_GASTO = ['Transporte', 'Combustible', 'Embalaje', 'Personal', 'Otros'] as const;

export const gastoSchema = (metodos: string[]) =>
  z.object({
    descripcion: z.string().trim().min(1, 'Ingrese una descripción'),
    categoria: z.enum(CATEGORIAS_GASTO, { error: 'Seleccione una categoría' }),
    monto: z.coerce.number({ error: 'Ingrese el monto' }).int('Debe ser un número entero').positive('El monto debe ser mayor a cero'),
    fecha: z.string().refine((s) => fechaValida(s), 'Ingrese una fecha válida'),
    metodo_pago: z.string().refine((m) => metodos.includes(m), 'Seleccione un método de pago'),
    observaciones: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().optional()),
  });
