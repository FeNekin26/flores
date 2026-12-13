import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asUser, closePool, crearCliente, crearProductoConStock, crearUsuario, expectError, withTx, type Db,
} from './helpers';

afterAll(closePool);

const TABLAS = [
  'ciudades', 'tipos_flor', 'tamanos_flor', 'productos', 'configuracion', 'clientes', 'semanas_stock', 'pedidos',
  'lineas_pedido', 'movimientos_stock', 'pagos', 'eventos_entrega', 'lineas_evento_entrega', 'gastos',
];
const manana = () => new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

type Respaldo = { formato: string; version: number; creado_en: string; tablas: Record<string, Record<string, unknown>[]> };

async function armarRespaldo(db: Db): Promise<Respaldo> {
  await db.query('reset role');
  const tablas: Respaldo['tablas'] = {};
  for (const t of TABLAS) {
    tablas[t] = (await db.query(`select coalesce(json_agg(t), '[]') j from public.${t} t`)).rows[0].j;
  }
  return { formato: 'flores-respaldo', version: 1, creado_en: '2026-12-13T12:00:00.000Z', tablas };
}

async function conteos(db: Db) {
  await db.query('reset role');
  const r: Record<string, number> = {};
  for (const t of TABLAS) r[t] = Number((await db.query(`select count(*) n from public.${t}`)).rows[0].n);
  return r;
}
const stock = async (db: Db) =>
  (await db.query('select producto_id, fisico, reservado, disponible from v_stock order by producto_id')).rows;

async function nuevoPedido(db: Db, clienteId: number, ciudadId: number, productoId: number, extra: object = {}) {
  const p = JSON.stringify({
    solicitud_id: randomUUID(), cliente_id: clienteId, telefono: '+56912345678', ciudad_id: ciudadId,
    direccion_entrega: 'Calle 1', fecha_entrega_programada: manana(), metodo_pago: 'Efectivo',
    lineas: [{ producto_id: productoId, cantidad: 10 }], ...extra,
  });
  const id = (await db.query('select crear_pedido($1::jsonb) id', [p])).rows[0].id;
  return (await db.query('select id, numero from pedidos where id = $1', [id])).rows[0] as { id: number; numero: number };
}

// Productos, cliente, pedido con repartidor, pago y entrega parcial. Termina como superusuario.
async function escenario(db: Db) {
  const rosa = await crearProductoConStock(db, 'Rosa', 'Grande', 100, 500, 1000);
  await crearProductoConStock(db, 'Girasol', 'Mediana', 50, 300, 800);
  const { clienteId, ciudadId } = await crearCliente(db);
  const admin = await crearUsuario(db, 'admin');
  const rep = await crearUsuario(db, 'repartidor');
  await asUser(db, admin);
  const ped = await nuevoPedido(db, clienteId, ciudadId, rosa, { repartidor_id: rep });
  const linea = (await db.query('select id from lineas_pedido where pedido_id=$1', [ped.id])).rows[0].id;
  await db.query('select registrar_pago($1,$2,$3,$4)', [ped.id, 4000, 'Efectivo', 'anticipo']);
  await db.query('select registrar_entrega($1,$2,$3,$4::jsonb)', [
    randomUUID(), ped.id, 'entregado', JSON.stringify([{ linea_id: linea, cantidad: 6 }]),
  ]);
  await db.query('reset role');
  return { admin, rep, rosa, clienteId, ciudadId, ped };
}

const restaurar = (db: Db, r: unknown) => db.query('select restaurar_respaldo($1::jsonb)', [JSON.stringify(r)]);

describe('restaurar_respaldo', () => {
  it('deja conteos y stock como en el respaldo, y numera después del máximo', async () => {
    await withTx(async (db) => {
      const s = await escenario(db);
      const antes = await conteos(db);
      const stockAntes = await stock(db);
      const respaldo = await armarRespaldo(db);
      const maxNumero = Math.max(...respaldo.tablas.pedidos.map((p) => Number(p.numero)));

      await asUser(db, s.admin);
      await nuevoPedido(db, s.clienteId, s.ciudadId, s.rosa);
      await db.query(`select registrar_movimiento($1, 'reposicion', 5)`, [s.rosa]);
      await db.query('reset role');
      expect(await conteos(db)).not.toEqual(antes);
      const historialAntes = Number((await db.query('select count(*) n from historial')).rows[0].n);

      await asUser(db, s.admin);
      await restaurar(db, respaldo);
      await db.query('reset role');

      expect(await conteos(db)).toEqual(antes);
      expect(await stock(db)).toEqual(stockAntes);
      const ped = (await db.query('select total, repartidor_id from pedidos where id=$1', [s.ped.id])).rows[0];
      expect(ped).toEqual({ total: 10000, repartidor_id: s.rep });
      // Solo la fila del respaldo en historial; los triggers quedaron desactivados durante la carga.
      const h = (await db.query('select tabla, accion, despues, usuario_id from historial where id > (select max(id) - $1 from historial) order by id',
        [Number((await db.query('select count(*) n from historial')).rows[0].n) - historialAntes])).rows;
      expect(h).toEqual([{ tabla: 'respaldo', accion: 'insert', despues: { restaurado: respaldo.creado_en }, usuario_id: s.admin }]);
      // Triggers y guarda vuelven a funcionar
      expect(await expectError(db, 'update productos set stock_fisico = 1 where id=$1', [s.rosa])).toMatchObject({
        message: 'El stock solo cambia mediante movimientos',
      });

      await asUser(db, s.admin);
      const nuevo = await nuevoPedido(db, s.clienteId, s.ciudadId, s.rosa);
      expect(Number(nuevo.numero)).toBeGreaterThan(maxNumero);
      await db.query(`select registrar_movimiento($1, 'reposicion', 5)`, [s.rosa]);
      await db.query('reset role');
      expect((await stock(db)).find((x) => x.producto_id === s.rosa).fisico).toBe(
        stockAntes.find((x) => x.producto_id === s.rosa).fisico + 5,
      );
      expect(Number((await db.query(`select count(*) n from historial where tabla = 'pedidos' and registro_id = $1`, [String(nuevo.id)])).rows[0].n)).toBeGreaterThan(0);
    });
  });

  it('repartidor o usuario inexistente queda en null; sin semana abierta crea una', async () => {
    await withTx(async (db) => {
      const s = await escenario(db);
      const respaldo = await armarRespaldo(db);
      const fantasma = randomUUID();
      for (const p of respaldo.tablas.pedidos) p.repartidor_id = fantasma;
      for (const e of respaldo.tablas.eventos_entrega) e.repartidor_id = fantasma;
      for (const w of respaldo.tablas.semanas_stock) {
        w.cerrada_en = '2026-12-01T00:00:00Z';
        w.cerrada_por = fantasma;
      }
      await asUser(db, s.admin);
      await restaurar(db, respaldo);
      await db.query('reset role');
      expect((await db.query('select repartidor_id from pedidos where id=$1', [s.ped.id])).rows[0].repartidor_id).toBeNull();
      expect((await db.query('select count(*) n from eventos_entrega where repartidor_id is not null')).rows[0].n).toBe('0');
      expect((await db.query('select count(*) n from semanas_stock where cerrada_por is not null')).rows[0].n).toBe('0');
      expect((await db.query('select count(*) n from semanas_stock where cerrada_en is null')).rows[0].n).toBe('1');
      expect(Number((await db.query('select semana_actual() id')).rows[0].id)).toBeGreaterThan(
        Math.max(...respaldo.tablas.semanas_stock.map((w) => Number(w.id))),
      );
    });
  });

  it('archivo que no es un respaldo falla y no toca los datos', async () => {
    await withTx(async (db) => {
      const s = await escenario(db);
      const antes = await conteos(db);
      await asUser(db, s.admin);
      for (const malo of [{ formato: 'otro' }, { formato: 'flores-respaldo', version: 2, tablas: {} }]) {
        const e = await expectError(db, 'select restaurar_respaldo($1::jsonb)', [JSON.stringify(malo)]);
        expect(e.message).toBe('El archivo no es un respaldo válido');
      }
      expect(await conteos(db)).toEqual(antes);
    });
  });

  it('tablas vacías o incompletas no borran nada', async () => {
    await withTx(async (db) => {
      const s = await escenario(db);
      const respaldo = await armarRespaldo(db);
      const antes = await conteos(db);
      const sinGastos = { ...respaldo, tablas: { ...respaldo.tablas } };
      delete sinGastos.tablas.gastos;
      await asUser(db, s.admin);
      for (const malo of [{ ...respaldo, tablas: {} }, sinGastos]) {
        const e = await expectError(db, 'select restaurar_respaldo($1::jsonb)', [JSON.stringify(malo)]);
        expect(e.message).toBe('El archivo no es un respaldo válido');
      }
      expect(await conteos(db)).toEqual(antes);
    });
  });

  it('filas dañadas: error en español y datos intactos', async () => {
    await withTx(async (db) => {
      const s = await escenario(db);
      const respaldo = await armarRespaldo(db);
      const antes = await conteos(db);
      const stockAntes = await stock(db);
      for (const l of respaldo.tablas.lineas_pedido) l.pedido_id = 999999;
      await asUser(db, s.admin);
      const e = await expectError(db, 'select restaurar_respaldo($1::jsonb)', [JSON.stringify(respaldo)]);
      expect(e).toMatchObject({ code: 'P0001', message: 'El archivo de respaldo está dañado o incompleto' });
      expect(await conteos(db)).toEqual(antes);
      expect(await stock(db)).toEqual(stockAntes);
    });
  });

  it('vendedor no tiene permiso', async () => {
    await withTx(async (db) => {
      await escenario(db);
      const respaldo = await armarRespaldo(db);
      const vendedor = await crearUsuario(db, 'vendedor');
      await asUser(db, vendedor);
      const e = await expectError(db, 'select restaurar_respaldo($1::jsonb)', [JSON.stringify(respaldo)]);
      expect(e.message).toContain('No tiene permiso');
    });
  });
});
