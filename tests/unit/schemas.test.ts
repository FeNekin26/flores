import { describe, expect, it } from 'vitest';
import { catalogoSchema, clienteSchema, productoSchema, usuarioSchema } from '@/lib/schemas';

describe('productoSchema', () => {
  it('rechaza precio y costo negativos', () => {
    expect(productoSchema.safeParse({ costo_adquisicion: -1, precio_venta: 100, umbral_stock_bajo: 5 }).success).toBe(false);
    expect(productoSchema.safeParse({ costo_adquisicion: 100, precio_venta: -1, umbral_stock_bajo: 5 }).success).toBe(false);
  });
  it('umbral vacío toma 10', () => {
    for (const u of [undefined, '']) {
      const r = productoSchema.parse({ costo_adquisicion: '100', precio_venta: '200', umbral_stock_bajo: u });
      expect(r.umbral_stock_bajo).toBe(10);
      expect(r.precio_venta).toBe(200);
    }
  });
});

describe('usuarioSchema', () => {
  const base = { email: 'a@b.cl', password: 'clave1234', nombre: 'Ana', rol: 'vendedor' };
  it('rechaza contraseña de menos de 8 caracteres', () => {
    expect(usuarioSchema.safeParse({ ...base, password: '1234567' }).success).toBe(false);
  });
  it('normaliza el teléfono y rechaza uno inválido', () => {
    expect(usuarioSchema.parse({ ...base, telefono: '9 1234-5678' }).telefono).toBe('+56912345678');
    expect(usuarioSchema.parse({ ...base, telefono: '' }).telefono).toBeUndefined();
    expect(usuarioSchema.safeParse({ ...base, telefono: '123' }).success).toBe(false);
  });
});

describe('catalogoSchema', () => {
  it('exige nombre', () => {
    expect(catalogoSchema.safeParse({ nombre: '  ' }).success).toBe(false);
    expect(catalogoSchema.parse({ nombre: ' Rosa ' }).nombre).toBe('Rosa');
  });
});

describe('clienteSchema', () => {
  const base = { nombre: ' Ana Soto ', telefono: '9 1234-5678', ciudad_id: '3', direccion: '', observaciones: '' };
  it('normaliza teléfono, recorta nombre y vacíos quedan sin valor', () => {
    const r = clienteSchema.parse(base);
    expect(r.telefono).toBe('+56912345678');
    expect(r.nombre).toBe('Ana Soto');
    expect(r.ciudad_id).toBe(3);
    expect(r.direccion).toBeUndefined();
  });
  it('exige ciudad, teléfono válido y nombre de 2+ letras', () => {
    expect(clienteSchema.safeParse({ ...base, ciudad_id: '' }).success).toBe(false);
    expect(clienteSchema.safeParse({ ...base, telefono: '123' }).success).toBe(false);
    expect(clienteSchema.safeParse({ ...base, nombre: 'A' }).success).toBe(false);
  });
});
