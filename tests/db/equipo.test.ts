import { afterAll, describe, expect, it } from 'vitest';
import { asUser, closePool, crearUsuario, withTx } from './helpers';

afterAll(closePool);

describe('equipo_whatsapp', () => {
  it('repartidor ve activos con teléfono, no inactivos ni sin teléfono', async () => {
    await withTx(async (db) => {
      const admin = await crearUsuario(db, 'admin', 'Ada');
      const sinTel = await crearUsuario(db, 'vendedor', 'SinTel');
      const inactivo = await crearUsuario(db, 'vendedor', 'Inactivo');
      const vacio = await crearUsuario(db, 'vendedor', 'Vacio');
      const rep = await crearUsuario(db, 'repartidor', 'Rep');
      await db.query(`update perfiles set telefono = '+56911111111' where id = $1`, [admin]);
      await db.query(`update perfiles set telefono = '+56922222222', activo = false where id = $1`, [inactivo]);
      await db.query(`update perfiles set telefono = '  ' where id = $1`, [vacio]);
      await asUser(db, rep);
      const r = (await db.query('select * from equipo_whatsapp()')).rows;
      expect(r.map((x) => x.nombre)).toEqual(['Ada']);
      expect(r[0]).toMatchObject({ id: admin, rol: 'admin', telefono: '+56911111111' });
      expect(r.find((x) => x.id === sinTel)).toBeUndefined();
    });
  });
  it('sin sesión activa falla', async () => {
    await withTx(async (db) => {
      await asUser(db, '00000000-0000-0000-0000-000000000001');
      await expect(db.query('select * from equipo_whatsapp()')).rejects.toThrow(/permiso/);
    });
  });
});
