import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asUser, closePool, crearCliente, crearProductoConStock, crearUsuario, expectError, withTx, type Db,
} from './helpers';

afterAll(closePool);

const hoy = '2026-12-13';
const g = async (db: Db) => (await db.query('select graficos_panel($1) r', [hoy])).rows[0].r;

async function escenario(db: Db) {
  const rosa = await crearProductoConStock(db, 'Rosa', 'Grande', 100, 500, 1000);
  const { clienteId, ciudadId } = await crearCliente(db);
  const admin = await crearUsuario(db, 'admin');
  const vendedor = await crearUsuario(db, 'vendedor');
  const repartidor = await crearUsuario(db, 'repartidor');
  await asUser(db, admin);
  const crear = async (cant: number) => {
    const p = {
      solicitud_id: randomUUID(), cliente_id: clienteId, telefono: '+56912345678', ciudad_id: ciudadId,
      direccion_entrega: 'Calle 1', fecha_entrega_programada: hoy, metodo_pago: 'Efectivo',
      lineas: [{ producto_id: rosa, cantidad: cant }],
    };
    return (await db.query('select crear_pedido($1::jsonb) id', [JSON.stringify(p)])).rows[0].id as number;
  };
  const a = await crear(10);
  const b = await crear(5);
  await db.query(`select cancelar_pedido($1,'Prueba')`, [b]);
  await db.query('reset role');
  await db.query(`update pedidos set fecha_pedido = '2026-12-01'`);
  return { admin, vendedor, repartidor, a };
}

describe('graficos_panel', () => {
  it('ventas_meses: 6 meses, ceros y sin cancelados', async () => {
    await withTx(async (db) => {
      const { admin } = await escenario(db);
      await asUser(db, admin);
      const r = await g(db);
      expect(r.ventas_meses).toHaveLength(6);
      expect(r.ventas_meses.map((x: { clave: string }) => x.clave))
        .toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
      expect(r.ventas_meses.slice(0, 5).every((x: { valor: number }) => x.valor === 0)).toBe(true);
      expect(r.ventas_meses[5].valor).toBe(10000);
      expect(r.top_productos).toEqual([{ clave: 'Rosa Grande', valor: 10 }]);
      expect(r.ventas_ciudad).toHaveLength(1);
      expect(r.ventas_ciudad[0].valor).toBe(10000);
      expect(r.pedidos_estado).toContainEqual({ clave: 'cancelado', valor: 1 });
    });
  });

  it('ganancia_meses: null para vendedor, 6 para admin', async () => {
    await withTx(async (db) => {
      const { admin, vendedor } = await escenario(db);
      await asUser(db, vendedor);
      expect((await g(db)).ganancia_meses).toBeNull();
      await asUser(db, admin);
      expect((await g(db)).ganancia_meses).toHaveLength(6);
    });
  });

  it('repartidor sin permiso', async () => {
    await withTx(async (db) => {
      const { repartidor } = await escenario(db);
      await asUser(db, repartidor);
      expect((await expectError(db, 'select graficos_panel($1)', [hoy])).message).toContain('No tiene permiso');
    });
  });
});
