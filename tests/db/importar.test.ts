import { afterAll, describe, expect, it } from 'vitest';
import { asUser, closePool, crearUsuario, withTx, type Db } from './helpers';

afterAll(closePool);

const contactos = JSON.stringify([
  { nombre: 'Ana', telefono: '+56912345678' },
  { nombre: 'Beto', telefono: '+56987654321' },
  { nombre: 'Beto de nuevo', telefono: '+56987654321' },
  { nombre: 'Carla', telefono: '+56922223333' },
]);

async function ciudad(db: Db, activo = true) {
  const r = await db.query(`insert into ciudades (nombre, activo) values ('Ciudad X', $1) returning id`, [activo]);
  return r.rows[0].id as number;
}

describe('importar_clientes', () => {
  it('simula, confirma y repite sin duplicar', async () => {
    await withTx(async (db) => {
      const v = await crearUsuario(db, 'vendedor', 'Vende');
      const cid = await ciudad(db);
      await db.query(`insert into clientes (nombre, telefono, ciudad_id) values ('Ana', '+56912345678', $1)`, [cid]);
      await asUser(db, v);
      const sim = await db.query('select importar_clientes($1, $2::jsonb, true) as r', [cid, contactos]);
      expect(sim.rows[0].r).toEqual({ nuevos: 2, existentes: 1 });
      expect((await db.query('select count(*)::int n from clientes')).rows[0].n).toBe(1);
      const ok = await db.query('select importar_clientes($1, $2::jsonb, false) as r', [cid, contactos]);
      expect(ok.rows[0].r).toEqual({ nuevos: 2, existentes: 1 });
      const filas = (await db.query('select nombre, ciudad_id from clientes order by telefono')).rows;
      expect(filas).toHaveLength(3);
      expect(filas.every((f) => f.ciudad_id === cid)).toBe(true);
      expect((await db.query('select importar_clientes($1, $2::jsonb, false) as r', [cid, contactos])).rows[0].r)
        .toEqual({ nuevos: 0, existentes: 3 });
    });
  });
  it('repartidor sin permiso', async () => {
    await withTx(async (db) => {
      const rep = await crearUsuario(db, 'repartidor', 'Rep');
      const cid = await ciudad(db);
      await asUser(db, rep);
      await expect(db.query('select importar_clientes($1, $2::jsonb, true)', [cid, contactos])).rejects.toThrow(/No tiene permiso/);
    });
  });
  it('usuario desactivado sin permiso', async () => {
    await withTx(async (db) => {
      const v = await crearUsuario(db, 'vendedor', 'Baja');
      const cid = await ciudad(db);
      await db.query('update perfiles set activo = false where id = $1', [v]);
      await asUser(db, v);
      await expect(db.query('select importar_clientes($1, $2::jsonb, false)', [cid, contactos])).rejects.toThrow(/No tiene permiso para esta operación/);
    });
  });
  it('usuario sin perfil sin permiso', async () => {
    await withTx(async (db) => {
      const cid = await ciudad(db);
      await asUser(db, '00000000-0000-0000-0000-000000000001');
      await expect(db.query('select importar_clientes($1, $2::jsonb, false)', [cid, contactos])).rejects.toThrow(/No tiene permiso para esta operación/);
    });
  });
  it('ciudad inactiva o inexistente', async () => {
    await withTx(async (db) => {
      const adm = await crearUsuario(db, 'admin', 'Adm');
      const cid = await ciudad(db, false);
      await asUser(db, adm);
      await expect(db.query('select importar_clientes($1, $2::jsonb, true)', [cid, contactos])).rejects.toThrow(/Ciudad no válida/);
    });
  });
  it('más de 5000 contactos', async () => {
    await withTx(async (db) => {
      const adm = await crearUsuario(db, 'admin', 'Adm');
      const cid = await ciudad(db);
      await asUser(db, adm);
      const muchos = JSON.stringify(Array.from({ length: 5001 }, (_, i) => ({ nombre: 'Xx', telefono: `+56${900000000 + i}` })));
      await expect(db.query('select importar_clientes($1, $2::jsonb, true)', [cid, muchos])).rejects.toThrow(/Máximo 5000/);
    });
  });
});
