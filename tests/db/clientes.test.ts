import { afterAll, describe, expect, it } from 'vitest';
import { asUser, closePool, crearUsuario, expectError, withTx, type Db } from './helpers';

afterAll(closePool);

async function crearCiudad(db: Db, nombre: string) {
  const r = await db.query('insert into ciudades (nombre) values ($1) returning id', [nombre]);
  return r.rows[0].id as number;
}

describe('clientes', () => {
  it('teléfono duplicado rechazado', async () => {
    await withTx(async (db) => {
      const c = await crearCiudad(db, 'Santiago');
      await db.query(`insert into clientes (nombre, telefono, ciudad_id) values ('Ana Soto', '+56912345678', $1)`, [c]);
      const e = await expectError(
        db,
        `insert into clientes (nombre, telefono, ciudad_id) values ('Otra Ana', '+56912345678', $1)`,
        [c],
      );
      expect(e.code).toBe('23505');
    });
  });

  it('teléfono con formato inválido rechazado', async () => {
    await withTx(async (db) => {
      const c = await crearCiudad(db, 'Santiago');
      const e = await expectError(
        db,
        `insert into clientes (nombre, telefono, ciudad_id) values ('Ana Soto', '+5691234', $1)`,
        [c],
      );
      expect(e.code).toBe('23514');
    });
  });

  it('similares encuentra "Maria Perez" para "María Pérez" en la misma ciudad y no en otra', async () => {
    await withTx(async (db) => {
      const c1 = await crearCiudad(db, 'Santiago');
      const c2 = await crearCiudad(db, 'Valparaíso');
      await db.query(`insert into clientes (nombre, telefono, ciudad_id) values ('Maria Perez', '+56911111111', $1)`, [c1]);
      await db.query(`insert into clientes (nombre, telefono, ciudad_id) values ('Maria Perez', '+56922222222', $1)`, [c2]);
      const u = await crearUsuario(db, 'vendedor');
      await asUser(db, u);
      const r = await db.query('select * from clientes_similares($1, $2)', ['María Pérez', c1]);
      expect(r.rows.map((x) => x.telefono)).toEqual(['+56911111111']);
    });
  });

  it('repartidor no ve clientes', async () => {
    await withTx(async (db) => {
      const c = await crearCiudad(db, 'Santiago');
      await db.query(`insert into clientes (nombre, telefono, ciudad_id) values ('Ana Soto', '+56912345678', $1)`, [c]);
      const r = await crearUsuario(db, 'repartidor');
      await asUser(db, r);
      const q = await db.query('select * from clientes');
      expect(q.rows).toHaveLength(0);
    });
  });

  it('vendedor tiene CRUD', async () => {
    await withTx(async (db) => {
      const c = await crearCiudad(db, 'Santiago');
      const v = await crearUsuario(db, 'vendedor');
      await asUser(db, v);
      const i = await db.query(
        `insert into clientes (nombre, telefono, ciudad_id) values ('Ana Soto', '+56912345678', $1) returning id`,
        [c],
      );
      const u = await db.query(`update clientes set direccion = 'Calle 1' where id = $1`, [i.rows[0].id]);
      expect(u.rowCount).toBe(1);
      const d = await db.query('delete from clientes where id = $1', [i.rows[0].id]);
      expect(d.rowCount).toBe(1);
    });
  });

  it('anon no puede leer clientes', async () => {
    await withTx(async (db) => {
      await db.query('set local role anon');
      const e = await expectError(db, 'select * from clientes');
      expect(e.code).toBe('42501');
    });
  });

  it('clientes_similares no es ejecutable por anon pero sí por authenticated', async () => {
    await withTx(async (db) => {
      const r = await db.query(
        `select has_function_privilege('anon', 'public.clientes_similares(text,bigint)', 'execute') as anon,
                has_function_privilege('authenticated', 'public.clientes_similares(text,bigint)', 'execute') as auth`,
      );
      expect(r.rows[0]).toEqual({ anon: false, auth: true });
    });
  });
});
