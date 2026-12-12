import { afterAll, describe, expect, it } from 'vitest';
import { asUser, closePool, crearCliente, crearUsuario, withTx } from './helpers';

afterAll(closePool);

describe('historial', () => {
  it('crear y editar un cliente deja 2 filas con antes/despues y usuario', async () => {
    await withTx(async (db) => {
      const admin = await crearUsuario(db, 'admin');
      const vendedor = await crearUsuario(db, 'vendedor');
      const { clienteId } = await crearCliente(db);
      await asUser(db, vendedor);
      await db.query(`update clientes set nombre = 'Nuevo Nombre' where id = $1`, [clienteId]);
      await db.query('reset role');
      const r = await db.query(
        `select accion, antes, despues, usuario_id from historial
         where tabla = 'clientes' and registro_id = $1 order by id`,
        [String(clienteId)],
      );
      expect(r.rows.map((x) => x.accion)).toEqual(['insert', 'update']);
      expect(r.rows[0].antes).toBeNull();
      expect(r.rows[0].despues.nombre).toBe('Cliente Test');
      expect(r.rows[1].antes.nombre).toBe('Cliente Test');
      expect(r.rows[1].despues.nombre).toBe('Nuevo Nombre');
      expect(r.rows[1].usuario_id).toBe(vendedor);
      // el admin sí puede leerlo
      await asUser(db, admin);
      const a = await db.query(`select count(*)::int n from historial where tabla = 'clientes' and registro_id = $1`, [String(clienteId)]);
      expect(a.rows[0].n).toBe(2);
    });
  });

  it('un vendedor no puede leer el historial', async () => {
    await withTx(async (db) => {
      const vendedor = await crearUsuario(db, 'vendedor');
      await crearCliente(db);
      await asUser(db, vendedor);
      const r = await db.query('select * from historial');
      expect(r.rows).toHaveLength(0);
    });
  });
});
