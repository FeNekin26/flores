import { describe, expect, it } from 'vitest';
import { crearRespaldo, esRespaldo, TABLAS_RESPALDO } from '@/lib/respaldo';

const tablas = Object.fromEntries(TABLAS_RESPALDO.map((t) => [t, [] as Record<string, unknown>[]]));
const valido = { formato: 'flores-respaldo', version: 1, creado_en: '2026-12-13T12:00:00.000Z', tablas: { ...tablas, ciudades: [{ id: 1 }] } };

describe('esRespaldo', () => {
  it('acepta un respaldo válido', () => {
    expect(esRespaldo(valido)).toBe(true);
  });
  it('rechaza versión 2, sin tablas, null y otro formato', () => {
    expect(esRespaldo({ ...valido, version: 2 })).toBe(false);
    expect(esRespaldo({ formato: valido.formato, version: 1, creado_en: valido.creado_en })).toBe(false);
    expect(esRespaldo(null)).toBe(false);
    expect(esRespaldo({ ...valido, formato: 'otro' })).toBe(false);
    expect(esRespaldo({ ...valido, tablas: { ...tablas, ciudades: 'x' } })).toBe(false);
  });
  it('rechaza tablas vacías o a las que les falta una tabla', () => {
    expect(esRespaldo({ ...valido, tablas: {} })).toBe(false);
    const sinGastos = Object.fromEntries(Object.entries(valido.tablas).filter(([t]) => t !== 'gastos'));
    expect(esRespaldo({ ...valido, tablas: sinGastos })).toBe(false);
  });
});

describe('crearRespaldo', () => {
  it('lee todas las tablas ordenadas, paginando de a 1000', async () => {
    const llamadas: { tabla: string; orden: string[]; desde: number; hasta: number }[] = [];
    const filas = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
    const supabase = {
      from(tabla: string) {
        const orden: string[] = [];
        const q = {
          select: () => q,
          order: (c: string) => (orden.push(c), q),
          range: async (desde: number, hasta: number) => {
            llamadas.push({ tabla, orden, desde, hasta });
            return { data: tabla === 'pedidos' && desde === 0 ? filas(1000) : tabla === 'pedidos' ? filas(5) : filas(1), error: null };
          },
        };
        return q;
      },
    };
    const r = await crearRespaldo(supabase as never);
    expect(esRespaldo(r)).toBe(true);
    expect(Object.keys(r.tablas)).toEqual([...TABLAS_RESPALDO, 'perfiles', 'historial']);
    expect(r.tablas.pedidos).toHaveLength(1005);
    expect(llamadas.filter((l) => l.tabla === 'pedidos').map((l) => [l.desde, l.hasta])).toEqual([[0, 999], [1000, 1999]]);
    expect(llamadas.find((l) => l.tabla === 'lineas_evento_entrega')?.orden).toEqual(['evento_id', 'linea_pedido_id']);
    expect(llamadas.find((l) => l.tabla === 'gastos')?.orden).toEqual(['id']);
  });
  it('lanza si una tabla falla', async () => {
    const q = { select: () => q, order: () => q, range: async () => ({ data: null, error: { message: 'boom' } }) };
    await expect(crearRespaldo({ from: () => q } as never)).rejects.toThrow(/boom/);
  });
});
