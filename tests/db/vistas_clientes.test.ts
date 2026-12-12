import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asUser, closePool, crearCliente, crearProductoConStock, crearUsuario, withTx, type Db,
} from './helpers';

afterAll(closePool);

const manana = () => new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

async function pedido(db: Db, clienteId: number, ciudadId: number, lineas: object[]) {
  const p = JSON.stringify({
    solicitud_id: randomUUID(), cliente_id: clienteId, telefono: '+56912345678', ciudad_id: ciudadId,
    direccion_entrega: 'Calle 1', fecha_entrega_programada: manana(), metodo_pago: 'Efectivo', lineas,
  });
  return (await db.query('select crear_pedido($1::jsonb) id', [p])).rows[0].id as number;
}

async function escenario(db: Db) {
  const rosa = await crearProductoConStock(db, 'Rosa', 'Grande', 100, 500, 1000);
  const giraso = await crearProductoConStock(db, 'Girasol', 'Grande', 100, 500, 2000);
  const { clienteId, ciudadId } = await crearCliente(db);
  const vendedor = await crearUsuario(db, 'vendedor');
  await asUser(db, vendedor);
  const a = await pedido(db, clienteId, ciudadId, [{ producto_id: rosa, cantidad: 30 }]); // 30000
  await db.query(`select registrar_pago($1, 10000, 'Efectivo', 'parcial')`, [a]);
  const b = await pedido(db, clienteId, ciudadId, [
    { producto_id: rosa, cantidad: 5 }, { producto_id: giraso, cantidad: 10 },
  ]); // 25000
  const c = await pedido(db, clienteId, ciudadId, [{ producto_id: rosa, cantidad: 50 }]); // cancelado
  await db.query(`select cancelar_pedido($1, 'no')`, [c]);
  return { clienteId, ciudadId, a, b, c, vendedor };
}

describe('v_clientes', () => {
  it('calcula total, deuda y cuenta, ignorando cancelados', async () => {
    await withTx(async (db) => {
      const { clienteId } = await escenario(db);
      const r = (await db.query('select * from v_clientes where id=$1', [clienteId])).rows[0];
      expect(Number(r.total_comprado)).toBe(55000);
      expect(Number(r.deuda)).toBe(45000); // 20000 + 25000
      expect(Number(r.pedidos_count)).toBe(2);
      expect(r.ultimo_pedido).not.toBeNull();
      expect(r.ciudad).toMatch(/^Ciudad /);
    });
  });

  it('cliente sin pedidos: ceros', async () => {
    await withTx(async (db) => {
      const { clienteId } = await crearCliente(db);
      const v = await crearUsuario(db, 'vendedor');
      await asUser(db, v);
      const r = (await db.query('select * from v_clientes where id=$1', [clienteId])).rows[0];
      expect(Number(r.total_comprado)).toBe(0);
      expect(Number(r.deuda)).toBe(0);
      expect(Number(r.pedidos_count)).toBe(0);
      expect(r.ultimo_pedido).toBeNull();
    });
  });

  it('el repartidor no ve clientes', async () => {
    await withTx(async (db) => {
      await crearCliente(db);
      const rep = await crearUsuario(db, 'repartidor');
      await asUser(db, rep);
      expect((await db.query('select * from v_clientes')).rowCount).toBe(0);
    });
  });
});

describe('productos_habituales', () => {
  it('ordena por cantidad y cuenta veces, sin cancelados', async () => {
    await withTx(async (db) => {
      const { clienteId } = await escenario(db);
      const r = (await db.query('select * from productos_habituales($1)', [clienteId])).rows;
      expect(r.map((x) => [x.producto, Number(x.cantidad), Number(x.veces)])).toEqual([
        ['Rosa Grande', 35, 2],
        ['Girasol Grande', 10, 1],
      ]);
    });
  });
});

describe('compras_cliente', () => {
  it('suma el total del período, sin cancelados', async () => {
    await withTx(async (db) => {
      const { clienteId } = await escenario(db);
      const r = (await db.query(`select * from compras_cliente($1, '2000-01-01', '2100-01-01')`, [clienteId])).rows[0];
      expect(Number(r.total)).toBe(55000);
      expect(Number(r.pedidos)).toBe(2);
      const v = (await db.query(`select * from compras_cliente($1, '2000-01-01', '2000-12-31')`, [clienteId])).rows[0];
      expect(Number(v.total)).toBe(0);
      expect(Number(v.pedidos)).toBe(0);
    });
  });
});
