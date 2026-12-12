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

/** Ejecuta sql esperando un error (dentro de un SAVEPOINT para no abortar la tx). Devuelve el error de pg. */
export async function expectError(
  db: Db,
  sql: string,
  params: unknown[] = [],
): Promise<{ code?: string; message: string }> {
  await db.query('savepoint exp_err');
  try {
    await db.query(sql, params);
  } catch (e) {
    await db.query('rollback to savepoint exp_err');
    return e as { code?: string; message: string };
  }
  await db.query('rollback to savepoint exp_err');
  throw new Error(`Se esperaba un error pero la sentencia tuvo éxito: ${sql}`);
}

let _tel = 0;
/** Crea una ciudad y un cliente (como superusuario) y devuelve ids. */
export async function crearCliente(db: Db): Promise<{ clienteId: number; ciudadId: number }> {
  await db.query('reset role');
  const c = await db.query(`insert into ciudades (nombre) values ('Ciudad ' || gen_random_uuid()) returning id`);
  const ciudadId = c.rows[0].id as number;
  const tel = `+569${String(10000000 + (_tel++ % 89999999) + Math.floor(Math.random() * 1000)).slice(-8)}`;
  const r = await db.query(
    `insert into clientes (nombre, telefono, ciudad_id) values ('Cliente Test', $1, $2) returning id`,
    [tel, ciudadId],
  );
  return { clienteId: r.rows[0].id as number, ciudadId };
}

/** Crea (o reutiliza) el producto tipo+tamaño con stock inicial vía registrar_movimiento como admin. Devuelve su id. */
export async function crearProductoConStock(
  db: Db,
  tipo = 'Rosa',
  tamano = 'Grande',
  stock = 100,
  costo = 500,
  precio = 1000,
): Promise<number> {
  await db.query('reset role');
  const r = await db.query(
    `insert into productos (tipo_id, tamano_id, costo_adquisicion, precio_venta)
     select t.id, z.id, $3, $4 from tipos_flor t, tamanos_flor z where t.nombre = $1 and z.nombre = $2
     on conflict (tipo_id, tamano_id) do update set costo_adquisicion = $3, precio_venta = $4
     returning id`,
    [tipo, tamano, costo, precio],
  );
  const id = r.rows[0].id as number;
  if (stock > 0) {
    const admin = await crearUsuario(db, 'admin', 'Admin fixture');
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: admin, role: 'authenticated' })]);
    await db.query(`select registrar_movimiento($1, 'inicial', $2)`, [id, stock]);
  }
  return id;
}
