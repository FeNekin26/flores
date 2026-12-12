import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asUser, closePool, crearCliente, crearProductoConStock, crearUsuario, expectError, withTx, type Db,
} from './helpers';

afterAll(closePool);

const manana = () => {
  const d = new Date(Date.now() + 2 * 86400000);
  return d.toISOString().slice(0, 10);
};

async function base(db: Db) {
  const rosa = await crearProductoConStock(db, 'Rosa', 'Grande', 100, 500, 1000);
  const { clienteId, ciudadId } = await crearCliente(db);
  const vendedor = await crearUsuario(db, 'vendedor');
  await asUser(db, vendedor);
  return { rosa, clienteId, ciudadId, vendedor };
}
const payload = (b: { clienteId: number; ciudadId: number }, lineas: unknown[], extra: object = {}) =>
  JSON.stringify({
    solicitud_id: randomUUID(), cliente_id: b.clienteId, telefono: '+56912345678', ciudad_id: b.ciudadId,
    direccion_entrega: 'Calle 1', fecha_entrega_programada: manana(), metodo_pago: 'Efectivo', lineas, ...extra,
  });
const crear = async (db: Db, p: string) => (await db.query('select crear_pedido($1::jsonb) id', [p])).rows[0].id as number;
const stock = async (db: Db, id: number) =>
  (await db.query('select fisico, reservado, disponible from v_stock where producto_id=$1', [id])).rows[0];

describe('pedidos', () => {
  it('crear pedido reserva sin tocar físico', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const id = await crear(db, payload(b, [{ producto_id: b.rosa, cantidad: 30 }]));
      expect(await stock(db, b.rosa)).toEqual({ fisico: 100, reservado: 30, disponible: 70 });
      const p = (await db.query('select total, estado, estado_entrega from pedidos where id=$1', [id])).rows[0];
      expect(p).toEqual({ total: 30000, estado: 'pendiente', estado_entrega: 'pendiente' });
    });
  });

  it('varias líneas, precio personalizado', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const gir = await crearProductoConStock(db, 'Girasol', 'Mediana', 50, 300, 800);
      await asUser(db, b.vendedor);
      const id = await crear(db, payload(b, [
        { producto_id: b.rosa, cantidad: 10, precio_unitario: 1200 },
        { producto_id: gir, cantidad: 5 },
      ]));
      const t = (await db.query('select total from pedidos where id=$1', [id])).rows[0].total;
      expect(t).toBe(12000 + 4000);
      const l = (await db.query('select producto_id, costo_unitario, precio_unitario from lineas_pedido where pedido_id=$1 order by id', [id])).rows;
      expect(l).toEqual([
        { producto_id: b.rosa, costo_unitario: 500, precio_unitario: 1200 },
        { producto_id: gir, costo_unitario: 300, precio_unitario: 800 },
      ]);
    });
  });

  it('mismo solicitud_id devuelve el mismo pedido', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const p = payload(b, [{ producto_id: b.rosa, cantidad: 30 }]);
      const a = await crear(db, p);
      const c = await crear(db, p);
      expect(c).toBe(a);
      expect((await db.query('select count(*)::int n from pedidos')).rows[0].n).toBe(1);
      expect((await stock(db, b.rosa)).reservado).toBe(30);
    });
  });

  it('stock insuficiente se permite y marca falta_stock', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const id = await crear(db, payload(b, [{ producto_id: b.rosa, cantidad: 150 }]));
      expect((await stock(db, b.rosa)).disponible).toBe(-50);
      const v = (await db.query('select falta_stock from v_pedidos where id=$1', [id])).rows[0];
      expect(v.falta_stock).toBe(true);
    });
  });

  it('falta_stock solo en pedidos activos y con disponible negativo', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const f = async (id: number) => (await db.query('select falta_stock from v_pedidos where id=$1', [id])).rows[0].falta_stock;
      const a = await crear(db, payload(b, [{ producto_id: b.rosa, cantidad: 150 }]));
      await db.query('select cancelar_pedido($1, $2)', [a, 'x']);
      const c = await crear(db, payload(b, [{ producto_id: b.rosa, cantidad: 150 }]));
      expect((await stock(db, b.rosa)).disponible).toBe(-50);
      expect(await f(a)).toBe(false);
      expect(await f(c)).toBe(true);
      const lid = (await db.query('select id from lineas_pedido where pedido_id=$1', [c])).rows[0].id;
      await db.query('select actualizar_pedido($1, $2::jsonb)', [c, JSON.stringify({ lineas: [{ id: lid, cantidad: 99 }] })]);
      expect((await stock(db, b.rosa)).disponible).toBe(1);
      expect(await f(c)).toBe(false);
    });
  });

  it('editar cantidad ajusta la reserva', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const id = await crear(db, payload(b, [{ producto_id: b.rosa, cantidad: 30 }]));
      const lid = (await db.query('select id from lineas_pedido where pedido_id=$1', [id])).rows[0].id;
      await db.query('select actualizar_pedido($1, $2::jsonb)', [id, JSON.stringify({ lineas: [{ id: lid, producto_id: b.rosa, cantidad: 10 }] })]);
      expect((await stock(db, b.rosa)).reservado).toBe(10);
      expect((await db.query('select total from pedidos where id=$1', [id])).rows[0].total).toBe(10000);
    });
  });

  it('cancelar libera la reserva', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const id = await crear(db, payload(b, [{ producto_id: b.rosa, cantidad: 30 }]));
      const r = await db.query('select cancelar_pedido($1, $2) saldo', [id, 'Cliente desistió']);
      expect(r.rows[0].saldo).toBe(0);
      expect(await stock(db, b.rosa)).toEqual({ fisico: 100, reservado: 0, disponible: 100 });
    });
  });

  it('no se edita ni cancela un pedido cancelado', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const id = await crear(db, payload(b, [{ producto_id: b.rosa, cantidad: 30 }]));
      await db.query('select cancelar_pedido($1, $2)', [id, 'x']);
      const e1 = await expectError(db, 'select actualizar_pedido($1, $2::jsonb)', [id, JSON.stringify({ observaciones: 'hola' })]);
      expect(e1.message).toBe('No se puede modificar un pedido entregado o cancelado');
      const e2 = await expectError(db, 'select cancelar_pedido($1, $2)', [id, 'otra vez']);
      expect(e2.message).toBe('No se puede cancelar un pedido entregado o cancelado');
    });
  });

  it('cambiar estado solo acepta pendiente, preparado y listo', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const id = await crear(db, payload(b, [{ producto_id: b.rosa, cantidad: 3 }]));
      await db.query(`select cambiar_estado_pedido($1, 'listo')`, [id]);
      expect((await db.query('select estado from pedidos where id=$1', [id])).rows[0].estado).toBe('listo');
      const e = await expectError(db, `select cambiar_estado_pedido($1, 'entregado')`, [id]);
      expect(e.message).toBe('Estado no válido');
    });
  });

  it('pedido sin líneas rechazado', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const e = await expectError(db, 'select crear_pedido($1::jsonb)', [payload(b, [])]);
      expect(e.message).toBe('El pedido debe tener al menos un producto');
    });
  });

  it('fecha de entrega anterior al pedido rechazada', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const e = await expectError(db, 'select crear_pedido($1::jsonb)', [
        payload(b, [{ producto_id: b.rosa, cantidad: 1 }], { fecha_entrega_programada: '2020-01-01' }),
      ]);
      expect(e.message).toBe('La fecha de entrega no puede ser anterior a la fecha del pedido');
    });
  });

  it('repartidor no puede crear pedidos', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      await db.query('reset role');
      const rep = await crearUsuario(db, 'repartidor');
      await asUser(db, rep);
      const e = await expectError(db, 'select crear_pedido($1::jsonb)', [payload(b, [{ producto_id: b.rosa, cantidad: 1 }])]);
      expect(e.message).toBe('No tiene permiso para esta operación');
    });
  });

  it('producto inactivo rechazado', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      await db.query('reset role');
      await db.query('update productos set activo=false where id=$1', [b.rosa]);
      await asUser(db, b.vendedor);
      const e = await expectError(db, 'select crear_pedido($1::jsonb)', [payload(b, [{ producto_id: b.rosa, cantidad: 1 }])]);
      expect(e.message).toBe('El producto no está disponible');
    });
  });

  it('no se quita ni baja por debajo de lo entregado', async () => {
    await withTx(async (db) => {
      const b = await base(db);
      const id = await crear(db, payload(b, [{ producto_id: b.rosa, cantidad: 30 }]));
      const lid = (await db.query('select id from lineas_pedido where pedido_id=$1', [id])).rows[0].id;
      await db.query('reset role');
      await db.query('update lineas_pedido set cantidad_entregada=10 where id=$1', [lid]);
      await asUser(db, b.vendedor);
      const e1 = await expectError(db, 'select actualizar_pedido($1,$2::jsonb)', [id, JSON.stringify({ lineas: [{ id: lid, producto_id: b.rosa, cantidad: 5 }] })]);
      expect(e1.message).toBe('La cantidad no puede ser menor a lo ya entregado (10)');
      const e2 = await expectError(db, 'select actualizar_pedido($1,$2::jsonb)', [id, JSON.stringify({ lineas: [] })]);
      expect(e2.message).toBe('No se puede quitar un producto ya entregado');
    });
  });
});
