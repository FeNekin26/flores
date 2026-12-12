import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asUser, closePool, crearCliente, crearProductoConStock, crearUsuario, expectError, pool, withTx, type Db,
} from './helpers';

afterAll(closePool);

const manana = () => new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

// Pedido: Rosa Grande 10 (físico 100) + Girasol Mediana 4 (físico 50). Termina actuando como vendedor.
async function base(db: Db, extra: object = {}) {
  const rosa = await crearProductoConStock(db, 'Rosa', 'Grande', 100, 500, 1000);
  const giraso = await crearProductoConStock(db, 'Girasol', 'Mediana', 50, 300, 800);
  const { clienteId, ciudadId } = await crearCliente(db);
  const vendedor = await crearUsuario(db, 'vendedor');
  await asUser(db, vendedor);
  const p = JSON.stringify({
    solicitud_id: randomUUID(), cliente_id: clienteId, telefono: '+56912345678', ciudad_id: ciudadId,
    direccion_entrega: 'Calle 1', fecha_entrega_programada: manana(), metodo_pago: 'Efectivo',
    lineas: [{ producto_id: rosa, cantidad: 10 }, { producto_id: giraso, cantidad: 4 }], ...extra,
  });
  const id = (await db.query('select crear_pedido($1::jsonb) id', [p])).rows[0].id as number;
  const l = (await db.query('select id, producto_id from lineas_pedido where pedido_id=$1 order by id', [id])).rows;
  return { id, vendedor, rosa, giraso, lRosa: l[0].id as number, lGira: l[1].id as number };
}
const entregar = (db: Db, ev: string, id: number, estado: string, lineas: unknown[] = [], extra: unknown[] = []) =>
  db.query('select registrar_entrega($1,$2,$3,$4::jsonb,$5,$6,$7)', [
    ev, id, estado, JSON.stringify(lineas), extra[0] ?? null, extra[1] ?? null, extra[2] ?? null,
  ]);
const stock = async (db: Db, prod: number) =>
  (await db.query('select fisico, reservado from v_stock where producto_id=$1', [prod])).rows[0];
const ped = async (db: Db, id: number) =>
  (await db.query('select estado, estado_entrega, fecha_entrega_efectiva::text f, fecha_entrega_programada::text prog, repartidor_id, total from pedidos where id=$1', [id])).rows[0];

describe('entregas', () => {
  it('entrega parcial descuenta solo lo entregado', async () => {
    await withTx(async (db) => {
      const { id, rosa, lRosa } = await base(db);
      await entregar(db, randomUUID(), id, 'entregado', [{ linea_id: lRosa, cantidad: 6 }]);
      expect(await stock(db, rosa)).toMatchObject({ fisico: 94, reservado: 4 });
      expect(await ped(db, id)).toMatchObject({ estado: 'pendiente', estado_entrega: 'en_reparto', f: null });
    });
  });

  it('completar entrega marca entregado y fecha efectiva', async () => {
    await withTx(async (db) => {
      const { id, rosa, giraso, lRosa } = await base(db);
      await entregar(db, randomUUID(), id, 'entregado', [{ linea_id: lRosa, cantidad: 6 }]);
      await entregar(db, randomUUID(), id, 'entregado'); // todo lo pendiente
      expect(await stock(db, rosa)).toMatchObject({ fisico: 90, reservado: 0 });
      expect(await stock(db, giraso)).toMatchObject({ fisico: 46, reservado: 0 });
      const p = await ped(db, id);
      expect(p).toMatchObject({ estado: 'entregado', estado_entrega: 'entregado' });
      expect(p.f).toBeTruthy();
      const m = (await db.query(`select cantidad, costo_unitario from movimientos_stock where pedido_id=$1 and tipo='salida_entrega' order by id`, [id])).rows;
      expect(m).toEqual([{ cantidad: -6, costo_unitario: 500 }, { cantidad: -4, costo_unitario: 500 }, { cantidad: -4, costo_unitario: 300 }]);
    });
  });

  it('mismo evento_id dos veces no descuenta dos veces', async () => {
    await withTx(async (db) => {
      const { id, rosa, lRosa } = await base(db);
      const ev = randomUUID();
      await entregar(db, ev, id, 'entregado', [{ linea_id: lRosa, cantidad: 6 }]);
      await entregar(db, ev, id, 'entregado', [{ linea_id: lRosa, cantidad: 6 }]);
      expect(await stock(db, rosa)).toMatchObject({ fisico: 94, reservado: 4 });
      expect((await db.query('select 1 from eventos_entrega where pedido_id=$1', [id])).rowCount).toBe(1);
    });
  });

  it('mismo evento_id desde dos conexiones simultáneas', async () => {
    const sfx = randomUUID().slice(0, 8);
    const setup = await pool.connect();
    const ids: Record<string, string | number> = {};
    // los triggers escriben historial al confirmar; se limpia lo posterior a este id (depende de que los tests DB corran en serie)
    const historialDesde = (await setup.query('select coalesce(max(id), 0) m from historial')).rows[0].m;
    try {
      // datos confirmados (fuera de transacción)
      ids.tipo = (await setup.query(`insert into tipos_flor (nombre) values ($1) returning id`, [`TConc ${sfx}`])).rows[0].id;
      ids.tam = (await setup.query(`insert into tamanos_flor (nombre) values ($1) returning id`, [`ZConc ${sfx}`])).rows[0].id;
      ids.prod = (await setup.query(
        `insert into productos (tipo_id, tamano_id, costo_adquisicion, precio_venta) values ($1,$2,100,500) returning id`,
        [ids.tipo, ids.tam])).rows[0].id;
      ids.admin = await crearUsuario(setup, 'admin', 'Admin conc');
      ids.vend = await crearUsuario(setup, 'vendedor', 'Vend conc');
      await setup.query(`insert into movimientos_stock (producto_id, tipo, cantidad, usuario_id) values ($1,'inicial',100,$2)`, [ids.prod, ids.admin]);
      const { clienteId, ciudadId } = await crearCliente(setup);
      ids.cli = clienteId; ids.ciu = ciudadId;
      // pedido como vendedor
      await setup.query('begin');
      await asUser(setup, String(ids.vend));
      ids.ped = (await setup.query('select crear_pedido($1::jsonb) id', [JSON.stringify({
        solicitud_id: randomUUID(), cliente_id: clienteId, ciudad_id: ciudadId, direccion_entrega: 'X',
        fecha_entrega_programada: manana(), lineas: [{ producto_id: ids.prod, cantidad: 10 }],
      })])).rows[0].id;
      await setup.query('commit');
      ids.linea = (await setup.query('select id from lineas_pedido where pedido_id=$1', [ids.ped])).rows[0].id;

      const ev = randomUUID();
      const run = async () => {
        const c = await pool.connect();
        try {
          await c.query('begin');
          await asUser(c, String(ids.vend));
          await c.query('select registrar_entrega($1,$2,$3,$4::jsonb)', [
            ev, ids.ped, 'entregado', JSON.stringify([{ linea_id: ids.linea, cantidad: 6 }])]);
          await c.query('commit');
        } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
      };
      await Promise.all([run(), run()]);
      const r = await setup.query('select stock_fisico from productos where id=$1', [ids.prod]);
      expect(r.rows[0].stock_fisico).toBe(94);
      expect((await setup.query('select 1 from eventos_entrega where pedido_id=$1', [ids.ped])).rowCount).toBe(1);
    } finally {
      await setup.query('rollback').catch(() => {});
      await setup.query('reset role');
      const q = (s: string, p: unknown[]) => setup.query(s, p).catch(() => {});
      if (ids.ped) {
        await q('delete from movimientos_stock where pedido_id=$1', [ids.ped]);
        await q('delete from eventos_entrega where pedido_id=$1', [ids.ped]);
        await q('delete from pedidos where id=$1', [ids.ped]);
      }
      if (ids.prod) {
        await q('delete from movimientos_stock where producto_id=$1', [ids.prod]);
        await q('delete from productos where id=$1', [ids.prod]);
      }
      await q('delete from tipos_flor where id=$1', [ids.tipo]);
      await q('delete from tamanos_flor where id=$1', [ids.tam]);
      if (ids.cli) await q('delete from clientes where id=$1', [ids.cli]);
      if (ids.ciu) await q('delete from ciudades where id=$1', [ids.ciu]);
      for (const u of [ids.admin, ids.vend]) if (u) await q('delete from auth.users where id=$1', [u]);
      await q('delete from historial where id > $1', [historialDesde]);
      setup.release();
    }
  });

  it('entregar más de lo pendiente rechazado', async () => {
    await withTx(async (db) => {
      const { id, lRosa } = await base(db);
      await entregar(db, randomUUID(), id, 'entregado', [{ linea_id: lRosa, cantidad: 6 }]);
      const e = await expectError(db, 'select registrar_entrega($1,$2,$3,$4::jsonb)', [
        randomUUID(), id, 'entregado', JSON.stringify([{ linea_id: lRosa, cantidad: 5 }])]);
      expect(e.message).toBe('Se intenta entregar más de lo pendiente');
    });
  });

  it('pedido entregado o cancelado rechaza nuevos eventos', async () => {
    await withTx(async (db) => {
      const { id } = await base(db);
      await entregar(db, randomUUID(), id, 'entregado');
      const e = await expectError(db, 'select registrar_entrega($1,$2,$3)', [randomUUID(), id, 'en_reparto']);
      expect(e.message).toBe('El pedido ya está entregado o cancelado');
    });
  });

  it('estado de pago no cambia al entregar', async () => {
    await withTx(async (db) => {
      const { id, lRosa } = await base(db);
      await db.query(`select registrar_pago($1,5000,'Efectivo','anticipo')`, [id]);
      const antes = (await db.query('select pagado, saldo, estado_pago from v_pedidos where id=$1', [id])).rows[0];
      await entregar(db, randomUUID(), id, 'entregado', [{ linea_id: lRosa, cantidad: 6 }]);
      await entregar(db, randomUUID(), id, 'entregado');
      const despues = (await db.query('select pagado, saldo, estado_pago from v_pedidos where id=$1', [id])).rows[0];
      expect(despues).toEqual(antes);
      expect(despues.estado_pago).toBe('parcial');
      expect((await db.query('select count(*)::int n from pagos where pedido_id=$1', [id])).rows[0].n).toBe(1);
    });
  });

  it('no_entregado sin motivo rechazado; con motivo queda ultimo_motivo', async () => {
    await withTx(async (db) => {
      const { id } = await base(db);
      const e = await expectError(db, 'select registrar_entrega($1,$2,$3)', [randomUUID(), id, 'no_entregado']);
      expect(e.message).toBe('Indique el motivo de la no entrega');
      await entregar(db, randomUUID(), id, 'no_entregado', [], ['Cliente ausente']);
      expect((await db.query('select ultimo_motivo, estado_entrega from v_entregas where pedido_id=$1', [id])).rows[0])
        .toEqual({ ultimo_motivo: 'Cliente ausente', estado_entrega: 'no_entregado' });
    });
  });

  it('reprogramado cambia la fecha programada', async () => {
    await withTx(async (db) => {
      const { id } = await base(db);
      const e = await expectError(db, 'select registrar_entrega($1,$2,$3)', [randomUUID(), id, 'reprogramado']);
      expect(e.message).toBe('Indique la nueva fecha de entrega');
      const nueva = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
      await entregar(db, randomUUID(), id, 'reprogramado', [], [null, nueva]);
      expect(await ped(db, id)).toMatchObject({ prog: nueva, estado_entrega: 'reprogramado' });
    });
  });

  it('cancelar tras entrega parcial libera solo lo pendiente', async () => {
    await withTx(async (db) => {
      const { id, rosa, lRosa } = await base(db);
      await db.query(`select registrar_pago($1,10000,'Efectivo','anticipo')`, [id]);
      await entregar(db, randomUUID(), id, 'entregado', [{ linea_id: lRosa, cantidad: 6 }]);
      const r = await db.query('select cancelar_pedido($1,$2) s', [id, 'cliente desistió']);
      expect(await stock(db, rosa)).toMatchObject({ fisico: 94, reservado: 0 });
      expect(await ped(db, id)).toMatchObject({ estado: 'entregado', estado_entrega: 'entregado', total: 6000 });
      expect((await ped(db, id)).f).toBeTruthy();
      expect(r.rows[0].s).toBe(4000); // pagó 10000, total ahora 6000
      expect((await db.query('select count(*)::int n from lineas_pedido where pedido_id=$1', [id])).rows[0].n).toBe(1);
    });
  });

  it('cancelar tras entrega parcial con pago mayor al entregado muestra a_favor', async () => {
    await withTx(async (db) => {
      const { id, lRosa } = await base(db);
      await db.query(`select registrar_pago($1,10000,'Efectivo','anticipo')`, [id]);
      await entregar(db, randomUUID(), id, 'entregado', [{ linea_id: lRosa, cantidad: 6 }]);
      await db.query('select cancelar_pedido($1,$2)', [id, 'desistió']);
      const vp = (await db.query('select estado_pago, saldo from v_pedidos where id=$1', [id])).rows[0];
      const ve = (await db.query('select estado_pago, saldo from v_entregas where pedido_id=$1', [id])).rows[0];
      expect(vp).toEqual({ estado_pago: 'a_favor', saldo: -4000 });
      expect(ve).toEqual(vp);
    });
  });

  it('editar por debajo de lo entregado rechazado', async () => {
    await withTx(async (db) => {
      const { id, lRosa } = await base(db);
      await entregar(db, randomUUID(), id, 'entregado', [{ linea_id: lRosa, cantidad: 6 }]);
      const e = await expectError(db, 'select actualizar_pedido($1,$2::jsonb)', [
        id, JSON.stringify({ lineas: [{ id: lRosa, cantidad: 5 }] })]);
      expect(e.message).toContain('(6)');
    });
  });

  it('repartidor inválido rechazado', async () => {
    await withTx(async (db) => {
      const { id, vendedor } = await base(db);
      const e = await expectError(db, 'select registrar_entrega($1,$2,$3,$4::jsonb,null,null,$5)', [
        randomUUID(), id, 'en_reparto', '[]', vendedor]);
      expect(e.message).toBe('El repartidor no es válido');
      const e2 = await expectError(db, 'select actualizar_pedido($1,$2::jsonb)', [id, JSON.stringify({ repartidor_id: vendedor })]);
      expect(e2.message).toBe('El repartidor no es válido');
    });
  });

  it('repartidor solo ve y gestiona lo asignado', async () => {
    await withTx(async (db) => {
      await db.query('reset role');
      const a = await crearUsuario(db, 'repartidor', 'Rep A');
      const b = await crearUsuario(db, 'repartidor', 'Rep B');
      const { id, rosa, lRosa } = await base(db, { repartidor_id: a });
      await asUser(db, b);
      expect((await db.query('select 1 from v_entregas where pedido_id=$1', [id])).rowCount).toBe(0);
      const e = await expectError(db, 'select registrar_entrega($1,$2,$3)', [randomUUID(), id, 'entregado']);
      expect(e.message).toBe('No tiene permiso para esta operación');
      // sin acceso directo
      for (const t of ['pedidos', 'pagos', 'v_stock', 'v_pedidos', 'lineas_pedido']) {
        expect((await db.query(`select 1 from ${t}`)).rowCount, t).toBe(0);
      }
      await asUser(db, a);
      const v = (await db.query('select lineas, estado_pago, saldo, cliente_nombre, repartidor from v_entregas where pedido_id=$1', [id])).rows;
      expect(v).toHaveLength(1);
      expect(v[0].lineas).toHaveLength(2);
      expect(v[0].lineas[0]).toMatchObject({ linea_id: Number(lRosa), cantidad: 10, entregada: 0, pendiente: 10 });
      expect(v[0]).toMatchObject({ estado_pago: 'pendiente', saldo: 13200, repartidor: 'Rep A' });
      await entregar(db, randomUUID(), id, 'entregado', [{ linea_id: lRosa, cantidad: 2 }]);
      await db.query('reset role');
      expect((await db.query('select stock_fisico from productos where id=$1', [rosa])).rows[0].stock_fisico).toBe(98);
      expect((await db.query('select usuario_id from eventos_entrega where pedido_id=$1', [id])).rows[0].usuario_id).toBe(a);
    });
  });

  it('repartidor sin asignar ve pedidos con fecha vencida pero no futuros', async () => {
    await withTx(async (db) => {
      const { id } = await base(db); // programado en el futuro, sin repartidor
      await db.query('reset role');
      const a = await crearUsuario(db, 'repartidor');
      await asUser(db, a);
      expect((await db.query('select 1 from v_entregas where pedido_id=$1', [id])).rowCount).toBe(0);
      await db.query('reset role');
      await db.query('update pedidos set fecha_entrega_programada = fecha_pedido, fecha_pedido = fecha_pedido - 1 where id=$1', [id]);
      await asUser(db, a);
      expect((await db.query('select 1 from v_entregas where pedido_id=$1', [id])).rowCount).toBe(1);
      await entregar(db, randomUUID(), id, 'en_reparto');
      await db.query('reset role');
      expect((await ped(db, id)).repartidor_id).toBe(a);
    });
  });

  it('repartidor no ve pedidos cerrados que no puede gestionar', async () => {
    await withTx(async (db) => {
      await db.query('reset role');
      const a = await crearUsuario(db, 'repartidor', 'Rep A');
      const b = await crearUsuario(db, 'repartidor', 'Rep B');
      const x = await base(db, { repartidor_id: a });          // asignado a A, se entrega hoy
      const y = await base(db, { repartidor_id: a });          // asignado a A, cancelado
      const z = await base(db);                                // sin asignar, vencido, entregado
      await entregar(db, randomUUID(), x.id, 'entregado');
      await db.query('select cancelar_pedido($1,$2)', [y.id, 'no']);
      await entregar(db, randomUUID(), z.id, 'entregado');
      await db.query('reset role');
      await db.query('update pedidos set fecha_entrega_programada = fecha_pedido, fecha_pedido = fecha_pedido - 1 where id=$1', [z.id]);
      const ve = async (u: string, id: number) => {
        await asUser(db, u);
        const n = (await db.query('select 1 from v_entregas where pedido_id=$1', [id])).rowCount;
        await db.query('reset role');
        return n;
      };
      expect(await ve(a, x.id)).toBe(1);
      expect(await ve(a, y.id)).toBe(0);
      expect(await ve(b, z.id)).toBe(0);
      expect(await ve(b, x.id)).toBe(0);
    });
  });

  it('editar todas las líneas a lo ya entregado cierra el pedido', async () => {
    await withTx(async (db) => {
      const { id, rosa, lRosa, lGira } = await base(db);
      await entregar(db, randomUUID(), id, 'entregado', [{ linea_id: lRosa, cantidad: 6 }, { linea_id: lGira, cantidad: 4 }]);
      expect((await ped(db, id)).estado).toBe('pendiente');
      await db.query('select actualizar_pedido($1, $2::jsonb)', [id, JSON.stringify({ lineas: [{ id: lRosa, cantidad: 6 }, { id: lGira, cantidad: 4 }] })]);
      const p = await ped(db, id);
      expect(p).toMatchObject({ estado: 'entregado', estado_entrega: 'entregado' });
      expect(p.f).toBeTruthy();
      expect(await stock(db, rosa)).toMatchObject({ fisico: 94, reservado: 0 });
    });
  });
});
