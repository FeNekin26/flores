import { describe, expect, it } from 'vitest';
import { calcularTotal, pedidoEdicionSchema, pedidoSchema } from '@/lib/pedido';

const base = {
  cliente_id: 1, direccion_entrega: 'Calle 1', fecha_entrega_programada: '2999-01-01',
  lineas: [{ producto_id: 1, cantidad: 2, precio_unitario: 1000 }],
};

describe('calcularTotal', () => {
  it('suma cantidad por precio', () => {
    expect(calcularTotal([{ cantidad: 10, precio_unitario: 1000 }, { cantidad: 3, precio_unitario: 2500 }])).toBe(17500);
  });
});

describe('pedidoSchema', () => {
  it('acepta un pedido válido', () => expect(pedidoSchema.safeParse(base).success).toBe(true));
  it('rechaza un pedido sin líneas', () => expect(pedidoSchema.safeParse({ ...base, lineas: [] }).success).toBe(false));
  it('rechaza cantidad 0', () => {
    expect(pedidoSchema.safeParse({ ...base, lineas: [{ producto_id: 1, cantidad: 0, precio_unitario: 1000 }] }).success).toBe(false);
  });
  it('rechaza fecha de entrega pasada', () => {
    expect(pedidoSchema.safeParse({ ...base, fecha_entrega_programada: '2000-01-01' }).success).toBe(false);
  });
  it('pago inicial: mayor que 0 y no mayor que el total', () => {
    expect(pedidoSchema.safeParse({ ...base, pago_inicial: { monto: 2000 } }).success).toBe(true);
    expect(pedidoSchema.safeParse({ ...base, pago_inicial: { monto: 2001 } }).success).toBe(false);
    expect(pedidoSchema.safeParse({ ...base, pago_inicial: { monto: -5 } }).success).toBe(false);
  });
  it('pago inicial vacío o 0 se ignora', () => {
    for (const monto of ['', 0, undefined]) {
      const r = pedidoSchema.safeParse({ ...base, pago_inicial: { monto } });
      expect(r.success && r.data.pago_inicial).toBeFalsy();
    }
  });
});

describe('pedidoEdicionSchema', () => {
  it('siempre incluye observaciones para poder borrarlas', () => {
    for (const o of ['', undefined, null]) {
      const r = pedidoEdicionSchema.parse({ ...base, observaciones: o });
      expect(r.observaciones).toBe('');
    }
  });
  it('acepta conservar una fecha pasada', () => {
    expect(pedidoEdicionSchema.safeParse({ ...base, fecha_entrega_programada: '2000-01-01' }).success).toBe(true);
  });
});
