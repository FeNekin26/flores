import { afterAll, describe, expect, it } from 'vitest';
import { asUser, closePool, crearUsuario, expectError, withTx } from './helpers';

afterAll(closePool);

describe('permisos', () => {
  it('anon no puede ejecutar funciones de public', async () => {
    await withTx(async (db) => {
      await db.query('set local role anon');
      for (const f of [
        '_registrar_pago(1, 1, $$Efectivo$$, $$parcial$$, null, null)',
        'crear_pedido($${}$$::jsonb)',
        'clientes_similares($$a$$, 1)',
      ]) {
        expect((await expectError(db, `select ${f}`)).code).toBe('42501');
      }
    });
  });

  it('authenticated no puede ejecutar funciones internas', async () => {
    await withTx(async (db) => {
      await asUser(db, await crearUsuario(db, 'admin'));
      const e = await expectError(db, `select _registrar_pago(1, 1, 'Efectivo', 'parcial', null, null)`);
      expect(e.code).toBe('42501');
      expect((await expectError(db, `select _validar_repartidor(null)`)).code).toBe('42501');
    });
  });

  it('authenticated no tiene TRUNCATE sobre pagos', async () => {
    await withTx(async (db) => {
      await asUser(db, await crearUsuario(db, 'admin'));
      expect((await expectError(db, 'truncate pagos')).code).toBe('42501');
    });
  });
});
