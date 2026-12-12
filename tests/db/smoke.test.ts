import { afterAll, describe, expect, it } from 'vitest';
import { asUser, closePool, withTx } from './helpers';
import { randomUUID } from 'node:crypto';

afterAll(closePool);

describe('entorno de BD', () => {
  it('auth.uid() es null sin claims', async () => {
    await withTx(async (db) => {
      const r = await db.query('select auth.uid() as uid');
      expect(r.rows[0].uid).toBeNull();
    });
  });

  it('auth.uid() devuelve el usuario con asUser', async () => {
    await withTx(async (db) => {
      const id = randomUUID();
      await asUser(db, id);
      const r = await db.query('select auth.uid() as uid, auth.role() as role');
      expect(r.rows[0].uid).toBe(id);
      expect(r.rows[0].role).toBe('authenticated');
    });
  });
});
