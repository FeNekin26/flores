import { Pool, type PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';

export const DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:54329/flores_test';

export const pool = new Pool({ connectionString: DATABASE_URL });

export type Db = PoolClient;

/** Ejecuta fn dentro de BEGIN ... ROLLBACK. */
export async function withTx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('begin');
    return await fn(db);
  } finally {
    await db.query('rollback').catch(() => {});
    db.release();
  }
}

/** Actúa como un usuario autenticado de Supabase durante la transacción. */
export async function asUser(db: Db, userId: string): Promise<void> {
  await db.query('set local role authenticated');
  await db.query(`select set_config('request.jwt.claims', $1, true)`, [
    JSON.stringify({ sub: userId, role: 'authenticated' }),
  ]);
}

/** Inserta en auth.users y perfiles (como superusuario) y devuelve el uuid. */
export async function crearUsuario(
  db: Db,
  rol: 'admin' | 'vendedor' | 'repartidor',
  nombre = `Usuario ${rol}`,
): Promise<string> {
  const id = randomUUID();
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${id}@test.local`]);
  await db.query('insert into perfiles (id, nombre, rol) values ($1, $2, $3)', [id, nombre, rol]);
  return id;
}

export async function closePool() {
  await pool.end();
}
