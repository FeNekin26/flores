import { afterAll, describe, expect, it } from 'vitest';
import { asUser, closePool, crearUsuario, expectError, withTx, type Db } from './helpers';

afterAll(closePool);

async function crearProducto(db: Db, tipo = 'Rosa', tamano = 'Grande') {
  const r = await db.query(
    `insert into productos (tipo_id, tamano_id, costo_adquisicion, precio_venta)
     select t.id, z.id, 500, 1000 from tipos_flor t, tamanos_flor z
     where t.nombre = $1 and z.nombre = $2 returning id`,
    [tipo, tamano],
  );
  return r.rows[0].id as number;
}

describe('catálogos', () => {
  it('ciudad duplicada ignorando mayúsculas, espacios y tildes', async () => {
    await withTx(async (db) => {
      await db.query(`insert into ciudades (nombre) values ('Santiago')`);
      for (const n of [' santiago', 'Santiágo', 'SANTIAGO ']) {
        const e = await expectError(db, 'insert into ciudades (nombre) values ($1)', [n]);
        expect(e.code).toBe('23505');
      }
    });
  });

  it('producto tipo+tamaño único', async () => {
    await withTx(async (db) => {
      await crearProducto(db);
      const e = await expectError(
        db,
        `insert into productos (tipo_id, tamano_id, costo_adquisicion, precio_venta)
         select t.id, z.id, 1, 2 from tipos_flor t, tamanos_flor z where t.nombre='Rosa' and z.nombre='Grande'`,
      );
      expect(e.code).toBe('23505');
    });
  });

  it('precarga de catálogos', async () => {
    await withTx(async (db) => {
      const t = await db.query('select nombre from tipos_flor order by orden');
      expect(t.rows.map((r) => r.nombre)).toEqual(['Rosa', 'Astromelia', 'Girasol']);
      const z = await db.query('select nombre from tamanos_flor order by orden');
      expect(z.rows.map((r) => r.nombre)).toEqual(['Pequeña', 'Mediana', 'Grande', 'Extra grande']);
      const c = await db.query('select metodos_pago, dias_alerta_entrega from configuracion where id = 1');
      expect(c.rows[0].metodos_pago).toEqual(['Efectivo', 'Transferencia', 'Tarjeta', 'Otro']);
      expect(c.rows[0].dias_alerta_entrega).toBe(1);
    });
  });

  it('vendedor no puede crear tipos ni editar productos', async () => {
    await withTx(async (db) => {
      const pid = await crearProducto(db);
      const v = await crearUsuario(db, 'vendedor');
      await asUser(db, v);
      const e = await expectError(db, `insert into tipos_flor (nombre, orden) values ('Lirio', 9)`);
      expect(e.code).toBe('42501');
      const u = await db.query('update productos set precio_venta = 5 where id = $1', [pid]);
      expect(u.rowCount).toBe(0);
    });
  });

  it('vendedor puede crear ciudad', async () => {
    await withTx(async (db) => {
      const v = await crearUsuario(db, 'vendedor');
      await asUser(db, v);
      const r = await db.query(`insert into ciudades (nombre) values ('Valdivia') returning id`);
      expect(r.rowCount).toBe(1);
    });
  });

  it('admin puede crear tipos y editar productos', async () => {
    await withTx(async (db) => {
      const pid = await crearProducto(db);
      const a = await crearUsuario(db, 'admin');
      await asUser(db, a);
      await db.query(`insert into tipos_flor (nombre, orden) values ('Lirio', 9)`);
      const u = await db.query('update productos set precio_venta = 5 where id = $1', [pid]);
      expect(u.rowCount).toBe(1);
    });
  });

  it('repartidor puede leer productos', async () => {
    await withTx(async (db) => {
      await crearProducto(db);
      const r = await crearUsuario(db, 'repartidor');
      await asUser(db, r);
      const p = await db.query('select * from productos');
      expect(p.rowCount).toBe(1);
      const v = await db.query('select nombre from v_productos');
      expect(v.rows[0].nombre).toBe('Rosa Grande');
    });
  });

  it('usuario desactivado no lee nada', async () => {
    await withTx(async (db) => {
      await crearProducto(db);
      const u = await crearUsuario(db, 'vendedor');
      await db.query('update perfiles set activo = false where id = $1', [u]);
      await asUser(db, u);
      expect((await db.query('select * from productos')).rowCount).toBe(0);
      expect((await db.query('select * from tipos_flor')).rowCount).toBe(0);
      expect((await db.query('select public.rol_actual() as r')).rows[0].r).toBeNull();
    });
  });

  it('perfiles: cada usuario ve el suyo; admin ve todos', async () => {
    await withTx(async (db) => {
      const a = await crearUsuario(db, 'admin');
      const v = await crearUsuario(db, 'vendedor');
      await asUser(db, v);
      expect((await db.query('select id from perfiles')).rows.map((r) => r.id)).toEqual([v]);
      await db.query('reset role');
      await asUser(db, a);
      expect((await db.query('select id from perfiles')).rowCount).toBe(2);
    });
  });

  it('stock_fisico no se puede editar directamente', async () => {
    await withTx(async (db) => {
      const pid = await crearProducto(db);
      const a = await crearUsuario(db, 'admin');
      await asUser(db, a);
      const e = await expectError(db, 'update productos set stock_fisico = 99 where id = $1', [pid]);
      expect(e.message).toContain('El stock solo cambia mediante movimientos');
      // otros campos sí se pueden editar
      expect((await db.query('update productos set precio_venta = 7 where id = $1', [pid])).rowCount).toBe(1);
    });
  });

  it('insertar producto con stock inicial distinto de 0 se rechaza; con 0 funciona', async () => {
    await withTx(async (db) => {
      const a = await crearUsuario(db, 'admin');
      await asUser(db, a);
      const e = await expectError(
        db,
        `insert into productos (tipo_id, tamano_id, costo_adquisicion, precio_venta, stock_fisico)
         select t.id, z.id, 1, 2, 500 from tipos_flor t, tamanos_flor z where t.nombre='Rosa' and z.nombre='Grande'`,
      );
      expect(e.message).toContain('El stock solo cambia mediante movimientos');
      await crearProducto(db);
    });
  });

  it('stock_fisico cambia si flores.mov_stock = on', async () => {
    await withTx(async (db) => {
      const pid = await crearProducto(db);
      await db.query(`select set_config('flores.mov_stock','on',true)`);
      await db.query('update productos set stock_fisico = 5 where id = $1', [pid]);
      const r = await db.query('select stock_fisico from productos where id = $1', [pid]);
      expect(r.rows[0].stock_fisico).toBe(5);
    });
  });

  it('tipo en uso no se puede borrar', async () => {
    await withTx(async (db) => {
      await crearProducto(db);
      const e = await expectError(db, `delete from tipos_flor where nombre = 'Rosa'`);
      expect(e.code).toBe('23503');
    });
  });
});
