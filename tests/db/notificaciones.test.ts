import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asUser, closePool, crearCliente, crearProductoConStock, crearUsuario, withTx, type Db,
} from './helpers';

afterAll(closePool);

const hoy = '2026-12-13';
const n = async (db: Db) => (await db.query('select notificaciones($1) r', [hoy])).rows[0].r as { tipo: string; cantidad: number }[];
const cant = (r: { tipo: string; cantidad: number }[], t: string) => r.find((x) => x.tipo === t)?.cantidad ?? 0;

async function pedido(db: Db, rosa: number, clienteId: number, ciudadId: number, extra: object = {}) {
  const p = {
    solicitud_id: randomUUID(), cliente_id: clienteId, telefono: '+56912345678', ciudad_id: ciudadId,
    direccion_entrega: 'Calle 1', fecha_entrega_programada: '2099-01-01', metodo_pago: 'Efectivo',
    lineas: [{ producto_id: rosa, cantidad: 2 }], ...extra,
  };
  return (await db.query('select crear_pedido($1::jsonb) id', [JSON.stringify(p)])).rows[0].id as number;
}

describe('notificaciones', () => {
  it('sin nada: arreglo vacío', async () => {
    await withTx(async (db) => {
      const admin = await crearUsuario(db, 'admin');
      await asUser(db, admin);
      expect(await n(db)).toEqual([]);
    });
  });

  it('atrasadas, próximas y saldo pendiente, en orden', async () => {
    await withTx(async (db) => {
      const rosa = await crearProductoConStock(db, 'Rosa', 'Grande', 100, 500, 1000);
      const { clienteId, ciudadId } = await crearCliente(db);
      const admin = await crearUsuario(db, 'admin');
      await asUser(db, admin);
      const a = await pedido(db, rosa, clienteId, ciudadId);
      const b = await pedido(db, rosa, clienteId, ciudadId);
      const c = await pedido(db, rosa, clienteId, ciudadId);
      await db.query('reset role');
      await db.query(`update pedidos set fecha_pedido = '2026-12-01', fecha_entrega_programada = '2026-12-12' where id = $1`, [a]);
      await db.query(`update pedidos set fecha_pedido = '2026-12-01', fecha_entrega_programada = $2 where id = $1`, [b, hoy]);
      await db.query(`insert into pagos (pedido_id, monto, metodo, tipo) values ($1, 500, 'Efectivo', 'parcial')`, [c]);
      await db.query(`update pedidos set estado = 'entregado', fecha_entrega_efectiva = $2 where id = $1`, [c, hoy]);
      await asUser(db, admin);
      const r = await n(db);
      expect(r.map((x) => x.tipo)).toEqual(['entregas_proximas', 'entregas_atrasadas', 'saldo_pendiente']);
      expect(r.map((x) => x.cantidad)).toEqual([1, 1, 1]);
    });
  });

  it('stock bajo y falta de stock', async () => {
    await withTx(async (db) => {
      const rosa = await crearProductoConStock(db, 'Rosa', 'Grande', 5, 500, 1000);
      const { clienteId, ciudadId } = await crearCliente(db);
      const admin = await crearUsuario(db, 'admin');
      await asUser(db, admin);
      await pedido(db, rosa, clienteId, ciudadId, { lineas: [{ producto_id: rosa, cantidad: 8 }] });
      const r = await n(db);
      expect(cant(r, 'stock_bajo')).toBeGreaterThanOrEqual(1);
      expect(cant(r, 'falta_stock')).toBe(1);
    });
  });

  it('repartidor: solo entregas propias o sin asignar, sin stock ni saldo', async () => {
    await withTx(async (db) => {
      const rosa = await crearProductoConStock(db, 'Rosa', 'Grande', 5, 500, 1000);
      const { clienteId, ciudadId } = await crearCliente(db);
      const admin = await crearUsuario(db, 'admin');
      const rep1 = await crearUsuario(db, 'repartidor');
      const rep2 = await crearUsuario(db, 'repartidor');
      await asUser(db, admin);
      const sin = await pedido(db, rosa, clienteId, ciudadId);
      const mio = await pedido(db, rosa, clienteId, ciudadId, { repartidor_id: rep1 });
      const otro = await pedido(db, rosa, clienteId, ciudadId, { repartidor_id: rep2 });
      await db.query('reset role');
      await db.query(`update pedidos set fecha_pedido = '2026-12-01', fecha_entrega_programada = '2026-12-12' where id = any($1)`, [[sin, mio, otro]]);
      await asUser(db, rep1);
      const r = await n(db);
      expect(r).toEqual([{ tipo: 'entregas_atrasadas', cantidad: 2 }]);
    });
  });
});
