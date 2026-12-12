import { describe, expect, it } from 'vitest';
import { agruparPorCiudad, entregaSchema, calcularTotal, pedidoEdicionSchema, pedidoSchema } from '@/lib/pedido';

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

describe('agruparPorCiudad', () => {
  it('ordena las ciudades con orden español y conserva el orden interno', () => {
    const r = agruparPorCiudad([
      { ciudad: 'Valdivia', n: 1 }, { ciudad: 'Ñuñoa', n: 2 }, { ciudad: 'Arica', n: 3 }, { ciudad: 'Valdivia', n: 4 }, { ciudad: 'Osorno', n: 5 },
    ]);
    expect(r.map((g) => g.ciudad)).toEqual(['Arica', 'Ñuñoa', 'Osorno', 'Valdivia']);
    expect(r[3].items.map((i) => i.n)).toEqual([1, 4]);
  });
  it('devuelve vacío sin entregas', () => expect(agruparPorCiudad([])).toEqual([]));
});

describe('entregaSchema', () => {
  const e = { evento_id: '3f0c1a52-6a9e-4c6c-9d55-0a6e3f4f9b11', pedido_id: 5, estado: 'entregado', lineas: [{ linea_id: 1, cantidad: 2 }] };
  it('acepta una entrega parcial', () => expect(entregaSchema.safeParse(e).success).toBe(true));
  it('rechaza evento no uuid, cantidad 0 y estado desconocido', () => {
    expect(entregaSchema.safeParse({ ...e, evento_id: 'x' }).success).toBe(false);
    expect(entregaSchema.safeParse({ ...e, lineas: [{ linea_id: 1, cantidad: 0 }] }).success).toBe(false);
    expect(entregaSchema.safeParse({ ...e, estado: 'otro' }).success).toBe(false);
  });
  it('exige motivo y fecha futura', () => {
    expect(entregaSchema.safeParse({ ...e, estado: 'no_entregado', motivo: ' ' }).success).toBe(false);
    expect(entregaSchema.safeParse({ ...e, estado: 'no_entregado', motivo: 'No estaba' }).success).toBe(true);
    expect(entregaSchema.safeParse({ ...e, estado: 'reprogramado', nueva_fecha: '2020-01-01' }).success).toBe(false);
    expect(entregaSchema.safeParse({ ...e, estado: 'reprogramado', nueva_fecha: '2999-01-01' }).success).toBe(true);
  });
});
