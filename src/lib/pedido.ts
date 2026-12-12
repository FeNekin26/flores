import { z } from 'zod';
import { hoySantiago } from '@/lib/format';

export function calcularTotal(lineas: { cantidad: number; precio_unitario: number }[]): number {
  return lineas.reduce((t, l) => t + l.cantidad * l.precio_unitario, 0);
}

const vacio = (v: unknown) => (v === '' || v === null ? undefined : v);
const entero = (msg: string) => z.coerce.number({ error: msg }).int(msg);

const linea = z.object({
  id: z.preprocess(vacio, z.coerce.number().int().positive().optional()),
  producto_id: entero('Seleccione un producto').positive('Seleccione un producto'),
  cantidad: entero('La cantidad debe ser mayor a cero').min(1, 'La cantidad debe ser mayor a cero'),
  precio_unitario: entero('Ingrese un precio').min(0, 'El precio no puede ser negativo'),
});

const base = z.object({
  cliente_id: entero('Seleccione un cliente').positive('Seleccione un cliente'),
  telefono: z.preprocess(vacio, z.string().optional()),
  ciudad_id: z.preprocess(vacio, z.coerce.number().int().positive().optional()),
  direccion_entrega: z.string().trim().min(1, 'Ingrese la dirección de entrega'),
  fecha_entrega_programada: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ingrese la fecha de entrega'),
  metodo_pago: z.preprocess(vacio, z.string().optional()),
  observaciones: z.preprocess(vacio, z.string().trim().optional()),
  lineas: z.array(linea).min(1, 'Agregue al menos un producto'),
  pago_inicial: z.object({
    monto: z.preprocess(vacio, entero('El pago debe ser un número entero').min(0, 'El pago no puede ser negativo').default(0)),
    metodo: z.preprocess(vacio, z.string().optional()),
    tipo: z.preprocess(vacio, z.enum(['anticipo', 'parcial', 'total']).optional()),
  }).optional(),
});

/** Creación: la fecha de entrega no puede ser pasada y el pago inicial no puede superar el total. */
export const pedidoSchema = base
  .superRefine((p, ctx) => {
    if (p.fecha_entrega_programada < hoySantiago()) {
      ctx.addIssue({ code: 'custom', path: ['fecha_entrega_programada'], message: 'La fecha de entrega no puede ser pasada' });
    }
    if (p.pago_inicial && p.pago_inicial.monto > calcularTotal(p.lineas)) {
      ctx.addIssue({ code: 'custom', path: ['pago_inicial', 'monto'], message: 'El pago inicial no puede superar el total' });
    }
  })
  .transform((p) => ({ ...p, pago_inicial: p.pago_inicial && p.pago_inicial.monto > 0 ? p.pago_inicial : undefined }));

/** Edición: puede conservar su fecha original; los pagos se registran aparte. */
export const pedidoEdicionSchema = base.omit({ pago_inicial: true })
  .extend({ observaciones: z.preprocess((v) => v ?? '', z.string().trim()) }); // siempre se envía, para poder borrarlas

export const ESTADO_PAGO: Record<string, string> = {
  pendiente: 'Pendiente', parcial: 'Parcial', pagado: 'Pagado', a_favor: 'Saldo a favor', anulado: '—',
};

export const ESTADO_PEDIDO: Record<string, string> = {
  pendiente: 'Pendiente', preparado: 'Preparado', listo: 'Listo', entregado: 'Entregado', cancelado: 'Cancelado',
};
