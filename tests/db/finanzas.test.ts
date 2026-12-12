import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asUser, closePool, crearCliente, crearProductoConStock, crearUsuario, expectError, withTx, type Db,
} from './helpers';

afterAll(closePool);

const hoy = () => new Date().toISOString().slice(0, 10);

// Escenario: Rosa G costo 500 / precio 1000, más Girasol Mediano.
// inicial 100 (01-12), reposición 20 a 500 (01-12), pedido A 10×1000 (01-12) con pago 4000 (02-12),
// pedido B 5×1200 (01-12) cancelado, gasto Transporte 1500 (03-12), merma 2 (03-12).
async function escenario(db: Db) {
  const rosa = await crearProductoConStock(db, 'Rosa', 'Grande', 100, 500, 1000);
  const girasol = await crearProductoConStock(db, 'Girasol', 'Mediana', 50, 300, 800);
  const { clienteId, ciudadId } = await crearCliente(db);
  const admin = await crearUsuario(db, 'admin');
  const vendedor = await crearUsuario(db, 'vendedor');
  await asUser(db, admin);
  await db.query(`select registrar_movimiento($1,'reposicion',20,500)`, [rosa]);
  const crear = async (precio: number | null, cant: number) => {
    const p = {
      solicitud_id: randomUUID(), cliente_id: clienteId, telefono: '+56912345678', ciudad_id: ciudadId,
      direccion_entrega: 'Calle 1', fecha_entrega_programada: hoy(), metodo_pago: 'Efectivo',
      lineas: [{ producto_id: rosa, cantidad: cant, ...(precio ? { precio_unitario: precio } : {}) }],
    };
    return (await db.query('select crear_pedido($1::jsonb) id', [JSON.stringify(p)])).rows[0].id as number;
  };
  const a = await crear(null, 10);
  const b = await crear(1200, 5);
  await db.query(`select registrar_pago($1,4000,'Efectivo','parcial','2026-12-02')`, [a]);
  await db.query(`select cancelar_pedido($1,'Prueba')`, [b]);
  await db.query(`insert into gastos (descripcion, categoria, monto, fecha) values ('Flete','Transporte',1500,'2026-12-03')`);
  await db.query(`select registrar_movimiento($1,'merma',2,null,'Marchita')`, [rosa]);
  await db.query('reset role');
  await db.query(`update pedidos set fecha_pedido = '2026-12-01'`);
  await db.query(`update movimientos_stock set fecha = '2026-12-01 12:00-03' where tipo in ('inicial','reposicion')`);
  await db.query(`update movimientos_stock set fecha = '2026-12-03 12:00-03' where tipo = 'merma'`);
  await asUser(db, admin);
  return { rosa, girasol, admin, vendedor, a, b, ciudadId };
}

const resumen = async (db: Db, d: string, h: string) =>
  (await db.query('select * from resumen_financiero($1,$2)', [d, h])).rows[0];

describe('finanzas', () => {
  it('resumen financiero diciembre', async () => {
    await withTx(async (db) => {
      await escenario(db);
      expect(await resumen(db, '2026-12-01', '2026-12-31')).toEqual({
        ventas: '10000', cobrado: '4000', pendiente: '6000', costo_vendido: '5000', ganancia_bruta: '5000',
        gastos: '1500', mermas: '1000', ganancia_neta: '2500', compras_flores: '10000',
      });
    });
  });

  it('rango que excluye el pedido', async () => {
    await withTx(async (db) => {
      await escenario(db);
      expect(await resumen(db, '2026-12-02', '2026-12-31')).toMatchObject({ ventas: '0', cobrado: '4000' });
    });
  });

  it('v_gastos incluye la reposición como Compra de flores solo lectura', async () => {
    await withTx(async (db) => {
      await escenario(db);
      const r = (await db.query('select * from v_gastos order by origen')).rows;
      expect(r).toHaveLength(2);
      expect(r[0]).toMatchObject({
        origen: 'gasto', categoria: 'Transporte', monto: 1500, solo_lectura: false,
      });
      expect(r[1]).toMatchObject({
        origen: 'reposicion', categoria: 'Compra de flores', monto: 10000, solo_lectura: true,
      });
      expect(new Date(r[1].fecha).getDate()).toBe(1);
    });
  });

  it('ventas_por tipo y ciudad', async () => {
    await withTx(async (db) => {
      await escenario(db);
      const t = (await db.query(`select * from ventas_por('tipo','2026-12-01','2026-12-31')`)).rows;
      expect(t).toEqual([{ clave: 'Rosa', orden: 'Rosa', cantidad: '10', ventas: '10000', ganancia_bruta: '5000' }]);
      const c = (await db.query(`select * from ventas_por('ciudad','2026-12-01','2026-12-31')`)).rows;
      expect(c).toHaveLength(1);
      expect(c[0]).toMatchObject({ cantidad: '10', ventas: '10000' });
      const d = (await db.query(`select * from ventas_por('dia','2026-12-01','2026-12-31')`)).rows;
      expect(d[0]).toMatchObject({ clave: '2026-12-01', ventas: '10000' });
      expect((await expectError(db, `select * from ventas_por('x','2026-12-01','2026-12-31')`)).message)
        .toContain('Dimensión no válida');
    });
  });

  it('cerrar semana descarta todo salvo lo conservado', async () => {
    await withTx(async (db) => {
      const e = await escenario(db);
      const antes = (await db.query('select semana_actual() s')).rows[0].s;
      const nueva = (await db.query('select cerrar_semana($1::bigint[]) id', [[e.girasol]])).rows[0].id;
      expect(nueva).not.toBe(antes);
      expect((await db.query('select semana_actual() s')).rows[0].s).toBe(nueva);
      const rosa = (await db.query('select fisico, reservado from v_stock where producto_id=$1', [e.rosa])).rows[0];
      expect(rosa).toMatchObject({ fisico: 0, reservado: 10 });
      expect((await db.query('select fisico from v_stock where producto_id=$1', [e.girasol])).rows[0].fisico).toBe(50);
      const m = (await db.query(
        `select cantidad, costo_unitario, semana_id from movimientos_stock where tipo='cierre_semanal'`)).rows;
      expect(m).toEqual([{ cantidad: -118, costo_unitario: 500, semana_id: antes }]);
      expect((await db.query('select falta_stock, estado from v_pedidos where id=$1', [e.a])).rows[0])
        .toMatchObject({ falta_stock: true, estado: 'pendiente' });
      await db.query('reset role');
      await db.query(`update movimientos_stock set fecha = '2026-12-03 12:00-03' where tipo = 'cierre_semanal'`);
      await asUser(db, e.admin);
      expect((await db.query(`select mermas from resumen_financiero('2026-12-01','2026-12-31')`)).rows[0].mermas)
        .toBe('60000'); // merma 2×500 + cierre 118×500
    });
  });

  it('vendedor no puede cerrar semana ni ver resumen financiero', async () => {
    await withTx(async (db) => {
      const e = await escenario(db);
      await asUser(db, e.vendedor);
      const msg = 'No tiene permiso para esta operación';
      expect((await expectError(db, 'select cerrar_semana()')).message).toBe(msg);
      expect((await expectError(db, `select * from resumen_financiero('2026-12-01','2026-12-31')`)).message).toBe(msg);
      expect((await expectError(db, `select * from ventas_por('tipo','2026-12-01','2026-12-31')`)).message).toBe(msg);
      expect((await db.query('select * from v_gastos')).rows).toHaveLength(0);
      await expectError(db, `insert into gastos (descripcion, categoria, monto) values ('x','Otros',10)`);
    });
  });

  it('indicadores_panel', async () => {
    await withTx(async (db) => {
      const e = await escenario(db);
      const k = async () => (await db.query(`select indicadores_panel('2026-12-01') k`)).rows[0].k;
      const bajo = (await db.query('select count(*)::int n from v_stock where stock_bajo')).rows[0].n;
      expect(await k()).toEqual({
        pedidos_hoy: 1, pedidos_pendientes: 1, entregas_hoy_realizadas: 0, entregas_pendientes: 0,
        ventas_hoy: 10000, cobrado_hoy: 0, pagos_pendientes: 6000, ganancia_neta_mes: 2500,
        productos_stock_bajo: bajo, pedidos_falta_stock: 0,
      });
      await asUser(db, e.vendedor);
      expect((await k()).ganancia_neta_mes).toBeNull();
    });
  });
});
