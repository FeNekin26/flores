import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asUser, closePool, crearCliente, crearProductoConStock, crearUsuario, expectError, withTx, type Db,
} from './helpers';

afterAll(closePool);

const manana = () => new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

// Pedido de total 30000 (30 x 1000)
async function base(db: Db, extra: object = {}) {
  const rosa = await crearProductoConStock(db, 'Rosa', 'Grande', 100, 500, 1000);
  const { clienteId, ciudadId } = await crearCliente(db);
  const vendedor = await crearUsuario(db, 'vendedor');
  await asUser(db, vendedor);
  const p = JSON.stringify({
    solicitud_id: randomUUID(), cliente_id: clienteId, telefono: '+56912345678', ciudad_id: ciudadId,
    direccion_entrega: 'Calle 1', fecha_entrega_programada: manana(), metodo_pago: 'Efectivo',
    lineas: [{ producto_id: rosa, cantidad: 30 }], ...extra,
  });
  const id = (await db.query('select crear_pedido($1::jsonb) id', [p])).rows[0].id as number;
  return { id, vendedor };
}
const pagar = (db: Db, id: number, monto: number, tipo = 'parcial') =>
  db.query('select registrar_pago($1,$2,$3,$4) id', [id, monto, 'Efectivo', tipo]);
const vista = async (db: Db, id: number) =>
  (await db.query('select pagado, saldo, estado_pago, estado, estado_entrega from v_pedidos where id=$1', [id])).rows[0];

describe('pagos', () => {
  it('sin pagos → pendiente, saldo 30000', async () => {
    await withTx(async (db) => {
      const { id } = await base(db);
      expect(await vista(db, id)).toMatchObject({ pagado: 0, saldo: 30000, estado_pago: 'pendiente' });
    });
  });

  it('anticipo 10000 → parcial, saldo 20000', async () => {
    await withTx(async (db) => {
      const { id } = await base(db);
      await pagar(db, id, 10000, 'anticipo');
      expect(await vista(db, id)).toMatchObject({ pagado: 10000, saldo: 20000, estado_pago: 'parcial' });
    });
  });

  it('pago que completa → pagado, saldo 0', async () => {
    await withTx(async (db) => {
      const { id } = await base(db);
      await pagar(db, id, 10000, 'anticipo');
      await pagar(db, id, 20000, 'total');
      expect(await vista(db, id)).toMatchObject({ pagado: 30000, saldo: 0, estado_pago: 'pagado' });
    });
  });

  it('pago mayor al saldo rechazado', async () => {
    await withTx(async (db) => {
      const { id } = await base(db);
      await pagar(db, id, 10000, 'anticipo');
      const e = await expectError(db, 'select registrar_pago($1,25000,$2,$3)', [id, 'Efectivo', 'parcial']);
      expect(e.message).toContain('El pago supera el saldo pendiente ($20.000)');
      const e2 = await expectError(db, 'select registrar_pago($1,0,$2,$3)', [id, 'Efectivo', 'parcial']);
      expect(e2.message).toBeTruthy();
    });
  });

  it('pago no cambia estado ni estado_entrega', async () => {
    await withTx(async (db) => {
      const { id } = await base(db);
      await pagar(db, id, 30000, 'total');
      expect(await vista(db, id)).toMatchObject({ estado: 'pendiente', estado_entrega: 'pendiente' });
    });
  });

  it('crear_pedido con pago_inicial', async () => {
    await withTx(async (db) => {
      const { id } = await base(db, { pago_inicial: { monto: 10000, metodo: 'Transferencia' } });
      expect(await vista(db, id)).toMatchObject({ pagado: 10000, saldo: 20000, estado_pago: 'parcial' });
      const p = (await db.query('select metodo, tipo, fecha from pagos where pedido_id=$1', [id])).rows[0];
      expect(p).toMatchObject({ metodo: 'Transferencia', tipo: 'anticipo' });
    });
  });

  it('cancelar con pagos devuelve saldo a favor y permite devolución', async () => {
    await withTx(async (db) => {
      const { id } = await base(db);
      await pagar(db, id, 10000, 'anticipo');
      const r = await db.query('select cancelar_pedido($1,$2) s', [id, 'cliente desistió']);
      expect(r.rows[0].s).toBe(10000);
      expect(await vista(db, id)).toMatchObject({ pagado: 10000, saldo: -10000, estado_pago: 'a_favor' });
      const e = await expectError(db, 'select registrar_pago($1,1000,$2,$3)', [id, 'Efectivo', 'parcial']);
      expect(e.message).toContain('cancelado');
      await pagar(db, id, 10000, 'devolucion');
      expect(await vista(db, id)).toMatchObject({ pagado: 0, saldo: 0, estado_pago: 'anulado' });
      expect((await db.query('select monto from pagos where pedido_id=$1 order by id desc', [id])).rows[0].monto).toBe(-10000);
    });
  });

  it('devolución mayor a lo pagado rechazada', async () => {
    await withTx(async (db) => {
      const { id } = await base(db);
      await pagar(db, id, 10000, 'anticipo');
      const e = await expectError(db, 'select registrar_pago($1,15000,$2,$3)', [id, 'Efectivo', 'devolucion']);
      expect(e.message).toContain('devolución');
    });
  });

  it('solo admin/vendedor; repartidor no puede ni leer pagos', async () => {
    await withTx(async (db) => {
      const { id } = await base(db);
      await db.query('reset role');
      const rep = await crearUsuario(db, 'repartidor');
      await asUser(db, rep);
      const e = await expectError(db, 'select registrar_pago($1,1000,$2,$3)', [id, 'Efectivo', 'parcial']);
      expect(e.message).toBe('No tiene permiso para esta operación');
      expect((await db.query('select * from pagos')).rows).toHaveLength(0);
    });
  });

  it('formato_clp', async () => {
    await withTx(async (db) => {
      const r = await db.query("select formato_clp(20000) a, formato_clp(-3000) b, formato_clp(0) c, formato_clp(1234567) d");
      expect(r.rows[0]).toEqual({ a: '$20.000', b: '-$3.000', c: '$0', d: '$1.234.567' });
    });
  });
});
