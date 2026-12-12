import { afterAll, describe, expect, it } from 'vitest';
import { asUser, closePool, crearUsuario, expectError, withTx, type Db } from './helpers';

afterAll(closePool);

async function crearProducto(db: Db) {
  const r = await db.query(
    `insert into productos (tipo_id, tamano_id, costo_adquisicion, precio_venta)
     select t.id, z.id, 500, 1000 from tipos_flor t, tamanos_flor z
     where t.nombre = 'Rosa' and z.nombre = 'Grande' returning id`,
  );
  return r.rows[0].id as number;
}
const stock = async (db: Db, id: number) =>
  (await db.query('select stock_fisico from productos where id=$1', [id])).rows[0].stock_fisico;
const mov = (db: Db, ...a: unknown[]) =>
  db.query('select registrar_movimiento($1,$2,$3,$4,$5,$6)', [a[0], a[1], a[2], a[3] ?? null, a[4] ?? null, a[5] ?? false]);

describe('inventario', () => {
  it('inicial 100 + reposición 50 → stock_fisico 150', async () => {
    await withTx(async (db) => {
      const p = await crearProducto(db);
      await asUser(db, await crearUsuario(db, 'admin'));
      await mov(db, p, 'inicial', 100);
      await mov(db, p, 'reposicion', 50);
      expect(await stock(db, p)).toBe(150);
    });
  });

  it('merma 10 resta y queda con costo = costo_adquisicion', async () => {
    await withTx(async (db) => {
      const p = await crearProducto(db);
      await asUser(db, await crearUsuario(db, 'admin'));
      await mov(db, p, 'inicial', 100);
      await mov(db, p, 'merma', 10, null, 'marchita');
      expect(await stock(db, p)).toBe(90);
      const m = (await db.query(`select cantidad, costo_unitario from movimientos_stock where tipo='merma'`)).rows[0];
      expect(m).toEqual({ cantidad: -10, costo_unitario: 500 });
    });
  });

  it('merma sin motivo rechazada', async () => {
    await withTx(async (db) => {
      const p = await crearProducto(db);
      await asUser(db, await crearUsuario(db, 'admin'));
      await mov(db, p, 'inicial', 100);
      const e = await expectError(db, `select registrar_movimiento($1,'merma',5)`, [p]);
      expect(e.message).toBe('Debe indicar un motivo');
    });
  });

  it('merma mayor al físico rechazada con mensaje Stock insuficiente', async () => {
    await withTx(async (db) => {
      const p = await crearProducto(db);
      await asUser(db, await crearUsuario(db, 'admin'));
      await mov(db, p, 'inicial', 5);
      const e = await expectError(db, `select registrar_movimiento($1,'merma',8,null,'x')`, [p]);
      expect(e.message).toBe('Stock insuficiente de Rosa Grande: hay 5, se intenta sacar 8');
      expect(await stock(db, p)).toBe(5);
    });
  });

  it('reposición con actualizar costo cambia costo_adquisicion', async () => {
    await withTx(async (db) => {
      const p = await crearProducto(db);
      await asUser(db, await crearUsuario(db, 'vendedor'));
      await mov(db, p, 'reposicion', 10, 700, null, true);
      const r = await db.query('select costo_adquisicion from productos where id=$1', [p]);
      expect(r.rows[0].costo_adquisicion).toBe(700);
    });
  });

  it('vendedor no puede hacer ajuste', async () => {
    await withTx(async (db) => {
      const p = await crearProducto(db);
      await asUser(db, await crearUsuario(db, 'vendedor'));
      const e = await expectError(db, `select registrar_movimiento($1,'ajuste',3,null,'x')`, [p]);
      expect(e.message).toBe('No tiene permiso para esta operación');
    });
  });

  it('insert directo en movimientos_stock rechazado para authenticated', async () => {
    await withTx(async (db) => {
      const p = await crearProducto(db);
      await asUser(db, await crearUsuario(db, 'admin'));
      const e = await expectError(
        db,
        `insert into movimientos_stock (producto_id, tipo, cantidad) values ($1,'inicial',5)`,
        [p],
      );
      expect(e.code).toBe('42501');
    });
  });

  it('el guard de stock sigue activo tras un movimiento', async () => {
    await withTx(async (db) => {
      const p = await crearProducto(db);
      await asUser(db, await crearUsuario(db, 'admin'));
      await mov(db, p, 'inicial', 5);
      const e = await expectError(db, 'update productos set stock_fisico = 99 where id=$1', [p]);
      expect(e.message).toBe('El stock solo cambia mediante movimientos');
    });
  });
});
