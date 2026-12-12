# Gestión de Flores — Fase 1 (núcleo) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una aplicación web funcional con inicio de sesión y roles. Cubre clientes, pedidos con varias líneas, inventario (físico, reservado y disponible, con cierre semanal), entregas parciales, pagos, gastos, ventas y ganancias, y un panel de indicadores, todo persistido en Supabase.

**Architecture:** Toda regla que mueve stock o dinero vive en PostgreSQL: funciones RPC transaccionales y vistas calculadas. Row Level Security aplica los roles. La interfaz Next.js (App Router) lee vistas y llama a las RPC mediante server actions; nunca escribe stock ni totales directamente. Las pruebas de base de datos corren contra un PostgreSQL 16 local, con un *shim* que imita el esquema `auth` de Supabase.

**Tech Stack:** Next.js 16 (App Router, TypeScript), Tailwind CSS, @supabase/ssr + @supabase/supabase-js, zod, Recharts (solo en la Fase 2), Vitest + `pg` para pruebas, Playwright para la prueba de punta a punta y Supabase CLI para las migraciones.

**Spec:** `docs/superpowers/specs/2026-12-12-gestion-flores-design.md` (leer §6 y §7 antes de cada tarea de base de datos).

## Global Constraints

- Interfaz completamente en español de Chile. Los mensajes de error que lanza SQL también van en español, porque la interfaz los muestra tal cual.
- Montos en CLP como `integer` (sin decimales). Se muestran con `formatCLP`: `12500` → `$12.500`.
- Zona horaria del negocio: `America/Santiago`. "Hoy" y los rangos de período se calculan en esa zona. Las fechas de negocio son `date`, no `timestamptz`.
- Teléfonos guardados como `+56` seguido de 9 dígitos (`+56912345678`), únicos por cliente.
- Sin datos ficticios en las migraciones. La única precarga son los tipos (Rosa, Astromelia, Girasol), los tamaños (Pequeña, Mediana, Grande, Extra grande) y los métodos de pago (Efectivo, Transferencia, Tarjeta, Otro). Los datos de prueba viven solo en los archivos de test.
- `SUPABASE_SERVICE_ROLE_KEY` solo se usa en código de servidor (`server-only`).
- Ninguna tabla con stock o dinero se escribe desde la interfaz con `insert/update` directo. Siempre se usa una RPC.
- Paleta: verde principal `#2f6b4f`, verde claro `#e8f3ec`, fondo `#fbfcfa`, acento rosa suave `#e9a6b4`, texto `#1f2a24`.
- Diseño adaptable: Pedidos y Entregas deben poder usarse cómodamente a 375 px de ancho.

## Review Focus

1. **Doble toque en "Guardar pedido"** con mala señal: no debe crear dos pedidos. `crear_pedido` recibe `solicitud_id uuid` único y repetirlo devuelve el mismo pedido (prueba en la Tarea 5).
2. **Doble envío de una entrega**, por reintento o dos personas a la vez: no debe descontar stock dos veces. `registrar_entrega` recibe `evento_id uuid` único (prueba en la Tarea 7, incluida la llamada concurrente desde dos conexiones).
3. **Editar un pedido ya entregado o cancelado**, o bajar una línea por debajo de lo entregado: se rechaza con un mensaje claro (pruebas en las Tareas 5 y 7).
4. **Pago mayor al saldo pendiente**, por error de tipeo: se rechaza mostrando el saldo (prueba en la Tarea 6).
5. **Teléfonos fijos** (`22 123 4567`) **y con formatos variados** (`+56 9 1234-5678`, `912345678`): se normalizan igual. Un número inválido se rechaza (prueba en la Tarea 1).

---

## File Structure

```
supabase/
  migrations/
    0001_base_catalogos.sql      perfiles, ciudades, tipos, tamaños, productos, configuracion, rol_actual(), RLS
    0002_clientes.sql            clientes, clientes_similares()
    0003_inventario.sql          semanas_stock, movimientos_stock, registrar_movimiento(), trigger stock_fisico
    0004_pedidos.sql             pedidos, lineas_pedido, crear/actualizar/cancelar/cambiar_estado, v_stock, v_pedidos
    0005_pagos.sql               pagos, registrar_pago(), saldo/estado_pago en v_pedidos
    0006_entregas.sql            eventos_entrega, lineas_evento_entrega, registrar_entrega(), RLS repartidor
    0007_finanzas.sql            gastos, v_gastos, cerrar_semana(), resumen_financiero(), ventas_por(), indicadores_panel()
    0008_historial.sql           historial + triggers
  tests/shim_auth.sql            esquema auth + roles anon/authenticated/service_role (solo pruebas)
scripts/db-test-up.sh            levanta PG16 local en .pgtest/ (puerto 54329) y aplica shim + migraciones
tests/db/helpers.ts              conexión, withTx(), asUser(), crearUsuario(), fixtures
tests/db/*.test.ts               una por migración
src/lib/format.ts                formatCLP, normalizePhoneCL, hoySantiago
src/lib/periodos.ts              rangoPeriodo()
src/lib/menu.ts                  menuParaRol()
src/lib/schemas.ts               esquemas zod de formularios
src/lib/supabase/{server,client,admin}.ts
src/middleware.ts                sesión obligatoria + redirección por rol
src/app/login/page.tsx
src/app/(app)/layout.tsx         menú lateral + barra superior
src/app/(app)/{panel,pedidos,clientes,entregas,inventario,ventas,gastos,configuracion}/...
src/components/ui/*              Button, Input, Select, Table, Badge, Card, Dialog, Toast
tests/e2e/flujo-principal.spec.ts
README.md                        guía de publicación (Supabase + Vercel)
```

**Convención de errores:** las funciones SQL usan `raise exception '<mensaje en español>' using errcode = 'P0001'`. En la interfaz, `src/lib/supabase/server.ts` exporta `rpc<T>(nombre, args): Promise<{ok:true,data:T}|{ok:false,error:string}>`, que devuelve `error.message` tal cual.

**Convención de pruebas de base de datos:** cada test usa `withTx(async (db) => …)`, que hace `BEGIN … ROLLBACK`. `asUser(db, userId)` hace `set local role authenticated` y `set local request.jwt.claims = '{"sub":"<id>","role":"authenticated"}'`. `crearUsuario(db, rol, nombre?)` inserta en `auth.users` y `perfiles` (como superusuario) y devuelve el `uuid`.

---

### Task 1: Proyecto base, utilidades y entorno de pruebas de base de datos

**Files:**
- Create: `package.json`, configuración de Next/Tailwind/TS (con `create-next-app`, `--ts --tailwind --app --src-dir --eslint`), `vitest.config.ts`, `.gitignore` (incluye `.pgtest/`, `.env*.local`)
- Create: `src/lib/format.ts`, `supabase/tests/shim_auth.sql`, `scripts/db-test-up.sh`, `tests/db/helpers.ts`, `tests/db/setup.ts` (globalSetup de vitest que ejecuta el script)
- Test: `tests/unit/format.test.ts`, `tests/db/smoke.test.ts`

**Interfaces:**
- Produces:
  - `formatCLP(monto: number): string`
  - `normalizePhoneCL(raw: string): string | null`
  - `hoySantiago(): string` (formato `YYYY-MM-DD`)
  - `withTx`, `asUser`, `crearUsuario(db, rol: 'admin'|'vendedor'|'repartidor', nombre?: string): Promise<string>`
  - Scripts npm: `test:unit`, `test:db`, `test:e2e`

- [ ] **Step 1: Write the failing unit tests**

```ts
expect(formatCLP(12500)).toBe('$12.500');
expect(formatCLP(0)).toBe('$0');
expect(formatCLP(-3000)).toBe('-$3.000');
expect(formatCLP(1234567)).toBe('$1.234.567');
expect(normalizePhoneCL('9 1234 5678')).toBe('+56912345678');
expect(normalizePhoneCL('+56 9 1234-5678')).toBe('+56912345678');
expect(normalizePhoneCL('912345678')).toBe('+56912345678');
expect(normalizePhoneCL('56912345678')).toBe('+56912345678');
expect(normalizePhoneCL('22 123 4567')).toBe('+56221234567');
expect(normalizePhoneCL('12345')).toBeNull();
expect(normalizePhoneCL('012345678')).toBeNull();   // no puede empezar en 0 o 1
expect(normalizePhoneCL('')).toBeNull();
```

- [ ] **Step 2: Run `npm run test:unit` and confirm it FAILS (module not found)**

- [ ] **Step 3: Implement `src/lib/format.ts`**

Reglas de `normalizePhoneCL`: quitar todo lo que no sea dígito, quitar el prefijo `56` si quedan 11 dígitos, y exigir 9 dígitos con el primero entre 2 y 9. `formatCLP` usa separador de miles `.` y no muestra decimales. `hoySantiago` usa `Intl.DateTimeFormat('en-CA', {timeZone:'America/Santiago'})`.

- [ ] **Step 4: Run `npm run test:unit` and confirm it PASSES**

- [ ] **Step 5: Write the DB shim, script and smoke test**

`shim_auth.sql` contiene:
- Los roles `anon`, `authenticated` y `service_role` (nologin).
- El esquema `auth` con la tabla `auth.users(id uuid primary key, email text)`.
- Las funciones `auth.uid()`, que devuelve `(current_setting('request.jwt.claims', true)::jsonb->>'sub')::uuid`, y `auth.role()`.
- `grant usage on schema public to anon, authenticated, service_role`.

`db-test-up.sh` es idempotente:
- Si `.pgtest/` no existe, ejecuta `initdb` (con `runuser -u postgres` cuando el uid es 0; el directorio debe pertenecer a `postgres`).
- Arranca con `pg_ctl` en el puerto 54329.
- Recrea la base `flores_test`.
- Aplica `shim_auth.sql` y luego `supabase/migrations/*.sql` en orden, con `psql -v ON_ERROR_STOP=1`.

La prueba de humo verifica `select auth.uid()` y espera `null` sin claims y el uuid correcto con `asUser`.

- [ ] **Step 6: Run `npm run test:db` and confirm the smoke test PASSES**

- [ ] **Step 7: Commit** (`git add -A && git commit -m "chore: proyecto base, utilidades y entorno de pruebas de BD"`)

---

### Task 2: Catálogos, perfiles, roles y RLS base (`0001_base_catalogos.sql`)

**Files:**
- Create: `supabase/migrations/0001_base_catalogos.sql`
- Test: `tests/db/catalogos.test.ts`

**Interfaces:**
- Produces:
  - Tabla `perfiles(id uuid pk references auth.users, nombre text not null, rol text check in ('admin','vendedor','repartidor'), telefono text null, activo bool default true)`.
  - Función `public.rol_actual() returns text`: `security definer`, `stable`. Devuelve el rol del perfil activo de `auth.uid()`, o `null`.
  - Tablas `ciudades(id bigint identity, nombre text, activo)`, con índice único sobre `lower(public.unaccent_inmutable(trim(nombre)))`. `unaccent_inmutable(text)` es un envoltorio `immutable` de `unaccent`; requiere `create extension unaccent` y `pg_trgm`.
  - Tablas `tipos_flor` y `tamanos_flor` `(id, nombre unique, orden int, activo)`, con la precarga de la spec.
  - Tabla `productos(id, tipo_id fk restrict, tamano_id fk restrict, costo_adquisicion int ≥0, precio_venta int ≥0, umbral_stock_bajo int ≥0 default 10, stock_fisico int not null default 0, activo, unique(tipo_id,tamano_id))`.
  - Tabla `configuracion` (fila única, `id=1`): `nombre_empresa, rut, direccion, telefono, dias_alerta_entrega int default 1, metodos_pago text[] default '{Efectivo,Transferencia,Tarjeta,Otro}'`.
  - Vista `v_productos(id, tipo, tamano, nombre text = tipo||' '||tamano, …)`.
- RLS:
  - Todos los usuarios autenticados con perfil activo pueden hacer `select` en los catálogos.
  - Solo `admin` puede escribir en catálogos, productos y configuración. `vendedor` también puede insertar en `ciudades`.
  - `perfiles`: cada usuario ve el suyo; `admin` ve y edita todos.
  - Nadie actualiza `productos.stock_fisico` directamente. Un trigger `before update` lo rechaza salvo que `current_setting('flores.mov_stock', true) = 'on'`, ajuste que solo pone la Tarea 3.

- [ ] **Step 1: Write the failing tests**

```ts
test('ciudad duplicada ignorando mayúsculas, espacios y tildes', …)   // insert 'Santiago' ok; ' santiago', 'Santiágo' → error 23505
test('producto tipo+tamaño único', …)                                  // segundo insert Rosa/Grande → 23505
test('precarga de catálogos', …)                                       // tipos = [Rosa, Astromelia, Girasol]; tamaños = 4 en orden
test('vendedor no puede crear tipos ni editar productos', …)            // asUser(vendedor): insert tipos_flor → error 42501
test('vendedor puede crear ciudad', …)
test('repartidor puede leer productos', …)
test('usuario desactivado no lee nada', …)                              // perfil activo=false → select productos devuelve 0 filas
test('stock_fisico no se puede editar directamente', …)                 // incluso como admin → error con mensaje 'El stock solo cambia mediante movimientos'
test('tipo en uso no se puede borrar', …)                               // delete tipos_flor con producto → 23503
```

- [ ] **Step 2: Run `npm run test:db -- catalogos` and confirm it FAILS**
- [ ] **Step 3: Write `0001_base_catalogos.sql` per the Interfaces above**
- [ ] **Step 4: Run `npm run test:db -- catalogos` and confirm it PASSES**
- [ ] **Step 5: Commit**

---

### Task 3: Clientes (`0002_clientes.sql`)

**Files:**
- Create: `supabase/migrations/0002_clientes.sql`
- Test: `tests/db/clientes.test.ts`

**Interfaces:**
- Consumes: `ciudades`, `rol_actual()`
- Produces:
  - Tabla `clientes(id bigint, nombre text not null check(length(trim(nombre))>=2), telefono text not null unique check (telefono ~ '^\+56[2-9][0-9]{8}$'), ciudad_id fk, direccion text, observaciones text, creado_en timestamptz)`.
  - Función `clientes_similares(p_nombre text, p_ciudad_id bigint) returns table(id bigint, nombre text, telefono text)`: `similarity(unaccent_inmutable(lower(nombre)), …) > 0.55` dentro de la misma ciudad, máximo 5 resultados.
- RLS: `admin` y `vendedor` tienen CRUD. `repartidor` no tiene acceso directo (ve los datos del cliente a través del pedido, en la Tarea 7).

- [ ] **Step 1: Write the failing tests**

```ts
test('teléfono duplicado rechazado', …)          // 23505
test('teléfono con formato inválido rechazado', …) // '+5691234' → 23514
test('similares encuentra "Maria Perez" para "María Pérez" en la misma ciudad y no en otra', …)
test('repartidor no ve clientes', …)              // 0 filas
```

- [ ] **Step 2: Run and confirm it FAILS** · **Step 3: Implement** · **Step 4: Run and confirm it PASSES** · **Step 5: Commit**

---

### Task 4: Movimientos de inventario y semanas (`0003_inventario.sql`)

**Files:**
- Create: `supabase/migrations/0003_inventario.sql`
- Test: `tests/db/inventario.test.ts`

**Interfaces:**
- Consumes: `productos`, `rol_actual()`
- Produces:
  - Tabla `semanas_stock(id bigint, inicio timestamptz default now(), cerrada_en timestamptz null, cerrada_por uuid null)`. La migración crea la semana inicial abierta. Función `semana_actual() returns bigint`: la única con `cerrada_en is null`, garantizada por un índice único parcial.
  - Tabla `movimientos_stock(id bigint, producto_id fk, tipo text check in ('inicial','reposicion','salida_entrega','merma','ajuste','cierre_semanal'), cantidad int not null check(cantidad<>0), costo_unitario int not null default 0, pedido_id bigint null, evento_entrega_id uuid null, linea_pedido_id bigint null, motivo text, usuario_id uuid default auth.uid(), fecha timestamptz default now(), semana_id bigint not null default semana_actual())`. Índice único `(evento_entrega_id, linea_pedido_id)` cuando `evento_entrega_id is not null`. Las claves foráneas a pedidos se agregan en la Tarea 5.
  - Trigger `after insert` en `movimientos_stock`: hace `update productos set stock_fisico = stock_fisico + new.cantidad` con `flores.mov_stock='on'` local. Si el resultado es < 0, lanza `'Stock insuficiente de <producto>: hay X, se intenta sacar Y'`. Excepción: los tipos `ajuste` y `cierre_semanal` tampoco pueden dejarlo negativo.
  - `registrar_movimiento(p_producto_id bigint, p_tipo text, p_cantidad int, p_costo_unitario int default null, p_motivo text default null, p_actualizar_costo bool default false) returns bigint`, `security definer`. Reglas:
    - Solo acepta los tipos `inicial`, `reposicion`, `merma` y `ajuste`.
    - `inicial`, `reposicion` y `merma` reciben `p_cantidad > 0`. El signo lo pone la función: la merma es negativa. `ajuste` acepta cantidades con signo.
    - `merma` y `ajuste` exigen motivo (`'Debe indicar un motivo'`).
    - En `reposicion`, si no se envía costo se usa el costo del producto. Con `p_actualizar_costo` se actualiza `productos.costo_adquisicion`.
    - `merma` valoriza al `costo_adquisicion` actual del producto.
    - Permisos: `admin` puede todo; `vendedor` solo `reposicion` y `merma`. Si no, `'No tiene permiso para esta operación'`.
- RLS: `select` de movimientos y semanas para `admin` y `vendedor`. Sin escritura directa: se revoca `insert` a `authenticated`.

- [ ] **Step 1: Write the failing tests**

```ts
test('inicial 100 + reposición 50 → stock_fisico 150', …)
test('merma 10 resta y queda con costo = costo_adquisicion', …)        // cantidad = -10, costo_unitario = 500
test('merma sin motivo rechazada', …)
test('merma mayor al físico rechazada con mensaje Stock insuficiente', …)
test('reposición con actualizar costo cambia costo_adquisicion', …)
test('vendedor no puede hacer ajuste', …)
test('insert directo en movimientos_stock rechazado para authenticated', …) // 42501
```

- [ ] **Step 2: Run and confirm it FAILS** · **Step 3: Implement** · **Step 4: Run and confirm it PASSES** · **Step 5: Commit**

---

### Task 5: Pedidos, reservas y stock disponible (`0004_pedidos.sql`)

**Files:**
- Create: `supabase/migrations/0004_pedidos.sql`
- Test: `tests/db/pedidos.test.ts`

**Interfaces:**
- Consumes: `clientes`, `productos`, `movimientos_stock`
- Produces:
  - Tabla `pedidos(id bigint, numero bigint identity unique, solicitud_id uuid unique not null, cliente_id fk, telefono text, ciudad_id fk, direccion_entrega text not null, fecha_pedido date not null default (now() at time zone 'America/Santiago')::date, fecha_entrega_programada date not null check (>= fecha_pedido), fecha_entrega_efectiva date null, estado text check in ('pendiente','preparado','listo','entregado','cancelado') default 'pendiente', estado_entrega text check in ('pendiente','en_preparacion','en_reparto','entregado','no_entregado','reprogramado') default 'pendiente', metodo_pago text, repartidor_id uuid null fk perfiles, observaciones text, motivo_cancelacion text, total int not null default 0, creado_por uuid default auth.uid(), creado_en timestamptz)`.
  - Tabla `lineas_pedido(id bigint, pedido_id fk on delete cascade, producto_id fk restrict, cantidad int >0, precio_unitario int ≥0, costo_unitario int ≥0, cantidad_entregada int default 0 check (0 <= cantidad_entregada <= cantidad), subtotal int generated always as (cantidad*precio_unitario) stored)`.
  - Trigger: mantiene `pedidos.total = Σ subtotal` tras cualquier cambio en las líneas.
  - Vista `v_stock(producto_id, tipo, tamano, nombre, fisico, reservado, disponible, umbral, stock_bajo bool, costo, precio)`. `reservado` es Σ `(cantidad − cantidad_entregada)` de las líneas de pedidos con estado distinto de `entregado` y `cancelado`. `stock_bajo` es `disponible <= umbral`.
  - Vista `v_pedidos`: pedidos + nombre del cliente + ciudad + `falta_stock bool`. Es verdadero si alguna línea pendiente tiene un producto con `disponible < 0`.
  - `crear_pedido(p jsonb) returns bigint` (id del pedido).
    - Claves de `p`: `solicitud_id`, `cliente_id`, `telefono`, `ciudad_id`, `direccion_entrega`, `fecha_entrega_programada`, `metodo_pago`, `repartidor_id?`, `observaciones?`, `lineas: [{producto_id, cantidad, precio_unitario?}]`, `pago_inicial?: {monto, metodo, tipo}`.
    - Si ya existe un pedido con ese `solicitud_id`, devuelve su id sin cambiar nada.
    - Exige al menos una línea (`'El pedido debe tener al menos un producto'`).
    - Rechaza productos inactivos.
    - El precio por defecto es `precio_venta`. El costo se copia de `costo_adquisicion`.
    - `pago_inicial` se registra cuando exista `registrar_pago` (Tarea 6). En esta tarea ignora la clave; la Tarea 6 modifica la función.
  - `actualizar_pedido(p_pedido_id bigint, p jsonb) returns void`.
    - Solo para estados `pendiente`, `preparado` y `listo`. Si no: `'No se puede modificar un pedido entregado o cancelado'`.
    - Actualiza la cabecera. Las líneas con `id` se actualizan y las nuevas se insertan.
    - Una línea omitida se borra solo si `cantidad_entregada = 0`. Si no: `'No se puede quitar un producto ya entregado'`.
    - Bajar una cantidad por debajo de lo entregado: `'La cantidad no puede ser menor a lo ya entregado (N)'`.
  - `cambiar_estado_pedido(p_pedido_id bigint, p_estado text) returns void`. Solo acepta `pendiente`, `preparado` y `listo` (entregado y cancelado tienen su propia función). No toca stock ni pagos.
  - `cancelar_pedido(p_pedido_id bigint, p_motivo text) returns int`. Devuelve el saldo a favor (Σ pagos; 0 hasta la Tarea 6). Pone `estado='cancelado'`, así la reserva se libera porque la vista deja de contarlo. Rechaza pedidos ya entregados.
  - Todas las funciones son `security definer` y verifican `rol_actual() in ('admin','vendedor')`. Hacen `select … for update` sobre el pedido.
- RLS: `select` de `pedidos` y `lineas_pedido` para `admin` y `vendedor`. El repartidor se agrega en la Tarea 7. Sin escritura directa.

- [ ] **Step 1: Write the failing tests** (fixture: Rosa Grande con costo 500, precio 1000 y stock inicial 100)

```ts
test('crear pedido reserva sin tocar físico', …)        // 30 u → fisico 100, reservado 30, disponible 70; total 30000
test('varias líneas, precio personalizado', …)          // Rosa G 10 × 1200 + Girasol M 5 (precio por defecto) → total correcto; costo_unitario copiado
test('mismo solicitud_id devuelve el mismo pedido', …)  // 2 llamadas → mismo id, 1 fila, reservado 30 (no 60)
test('stock insuficiente se permite y marca falta_stock', …) // 150 u → disponible -50, v_pedidos.falta_stock = true
test('editar cantidad ajusta la reserva', …)            // 30 → 10 → reservado 10
test('cancelar libera la reserva', …)                   // reservado 0, físico 100
test('no se edita ni cancela un pedido cancelado', …)   // mensaje exacto
test('pedido sin líneas rechazado', …)
test('fecha de entrega anterior al pedido rechazada', …)
test('repartidor no puede crear pedidos', …)
```

- [ ] **Step 2: Run and confirm it FAILS** · **Step 3: Implement** · **Step 4: Run and confirm it PASSES** · **Step 5: Commit**

---

### Task 6: Pagos (`0005_pagos.sql`)

**Files:**
- Create: `supabase/migrations/0005_pagos.sql` (redefine `v_pedidos`, `crear_pedido` y `cancelar_pedido` con `create or replace`)
- Test: `tests/db/pagos.test.ts`

**Interfaces:**
- Consumes: `pedidos`, `crear_pedido`
- Produces:
  - Tabla `pagos(id bigint, pedido_id fk, monto int not null check (monto<>0), metodo text not null, tipo text check in ('anticipo','parcial','total','devolucion'), fecha date default hoy Santiago, nota text, usuario_id uuid default auth.uid(), creado_en timestamptz)`.
  - `registrar_pago(p_pedido_id bigint, p_monto int, p_metodo text, p_tipo text, p_fecha date default null, p_nota text default null) returns bigint`.
    - Para un tipo distinto de `devolucion`, el monto debe ser > 0 y ≤ saldo. Si no: `'El pago supera el saldo pendiente ($X)'`, con el saldo formateado en CLP desde SQL con `to_char` y `.` como separador de miles.
    - `devolucion`: recibe un monto positivo, se guarda negativo y no puede superar Σ pagos.
    - No permite pagos (no devoluciones) en pedidos cancelados.
    - No modifica `estado` ni `estado_entrega`.
  - `v_pedidos` agrega `pagado int`, `saldo int` (`total − pagado`, o `−pagado` si el pedido está cancelado) y `estado_pago text`. `estado_pago` es `'pendiente'` si `pagado = 0`, `'parcial'` si `0 < pagado < total` y `'pagado'` si `pagado >= total`. En un pedido cancelado es `'a_favor'` si `pagado > 0`.
  - `crear_pedido` registra `pago_inicial` si viene.
  - `cancelar_pedido` devuelve Σ pagos.
- RLS: `select` de `pagos` para `admin` y `vendedor`.

- [ ] **Step 1: Write the failing tests** (pedido de total 30000)

```ts
test('sin pagos → pendiente, saldo 30000', …)
test('anticipo 10000 → parcial, saldo 20000', …)
test('pago que completa → pagado, saldo 0', …)
test('pago mayor al saldo rechazado', …)       // saldo 20000, pago 25000 → mensaje contiene '$20.000'
test('pago no cambia estado ni estado_entrega', …)
test('crear_pedido con pago_inicial', …)
test('cancelar con pagos devuelve saldo a favor y permite devolución', …) // cancelar → 10000; devolucion 10000 → pagado 0
test('devolución mayor a lo pagado rechazada', …)
```

- [ ] **Step 2: Run and confirm it FAILS** · **Step 3: Implement** · **Step 4: Run and confirm it PASSES** · **Step 5: Commit**

---

### Task 7: Entregas (`0006_entregas.sql`)

**Files:**
- Create: `supabase/migrations/0006_entregas.sql`
- Test: `tests/db/entregas.test.ts`

**Interfaces:**
- Consumes: `pedidos`, `lineas_pedido`, `movimientos_stock` (trigger de stock)
- Produces:
  - Tabla `eventos_entrega(id uuid pk, pedido_id fk, estado text (los 6 estados de entrega), fecha date default hoy, repartidor_id uuid null, motivo text, nueva_fecha date, usuario_id uuid default auth.uid(), creado_en timestamptz)`.
  - Tabla `lineas_evento_entrega(evento_id fk, linea_pedido_id fk, cantidad int >0, pk(evento_id, linea_pedido_id))`.
  - `registrar_entrega(p_evento_id uuid, p_pedido_id bigint, p_estado text, p_lineas jsonb default '[]', p_motivo text default null, p_nueva_fecha date default null, p_repartidor_id uuid default null, p_fecha date default null) returns void`. Reglas:
    - Si `p_evento_id` ya existe, retorna sin hacer nada (idempotente). Para la carrera entre dos conexiones: `insert … on conflict (id) do nothing`, y si no se insertó, retornar.
    - Rechaza pedidos cancelados o ya entregados.
    - `no_entregado` exige motivo. `reprogramado` exige `nueva_fecha` y actualiza `fecha_entrega_programada`.
    - `entregado`:
      - `p_lineas` vacío significa "todo lo pendiente".
      - Cada línea suma a `cantidad_entregada`, sin superar lo pendiente (`'Se intenta entregar más de lo pendiente'`).
      - Genera un movimiento `salida_entrega` (cantidad negativa, costo = `costo_unitario` de la línea, con `evento_entrega_id` y `linea_pedido_id`).
      - Si todas las líneas quedan completas: `pedidos.estado='entregado'`, `estado_entrega='entregado'` y `fecha_entrega_efectiva = p_fecha` u hoy.
      - Si no, `estado_entrega='en_reparto'` (entrega parcial).
    - Otros estados (`pendiente`, `en_preparacion`, `en_reparto`): solo actualizan `pedidos.estado_entrega`.
    - Quién entregó: `p_repartidor_id`, o `auth.uid()` si quien llama es repartidor. Se guarda en el evento y también en `pedidos.repartidor_id` cuando está vacío.
    - **Nunca toca `pagos`.**
    - Permisos: `admin` y `vendedor` sobre cualquier pedido. `repartidor` solo sobre pedidos con `repartidor_id = auth.uid()`, o sin repartidor y con `fecha_entrega_programada <= hoy`.
  - Vista `v_entregas`: pedido, cliente (nombre y teléfono), ciudad, dirección, `lineas jsonb` (`[{linea_id, producto, cantidad, entregada, pendiente}]`), total, `estado_pago`, saldo, fecha programada, observaciones, `estado_entrega`, repartidor (nombre) y `ultimo_motivo`. Es `security_invoker = false`, pero filtra por rol dentro de la vista: el repartidor solo ve lo que puede gestionar y `admin`/`vendedor` ven todo.
- RLS: el repartidor no lee `pedidos` directamente; usa `v_entregas`.

- [ ] **Step 1: Write the failing tests** (pedido: Rosa G 10 + Girasol M 4; físico 100 y 50)

```ts
test('entrega parcial descuenta solo lo entregado', …)    // Rosa 6 → físico 94, reservado Rosa 4, estado sigue 'pendiente', estado_entrega 'en_reparto'
test('completar entrega marca entregado y fecha efectiva', …) // segundo evento con lo restante → estado 'entregado', reservado 0, físico Rosa 90, Girasol 46
test('mismo evento_id dos veces no descuenta dos veces', …)
test('mismo evento_id desde dos conexiones simultáneas', …)   // Promise.all con dos clientes pg reales (fuera de withTx, limpiando después) → físico 94 exactamente
test('entregar más de lo pendiente rechazado', …)
test('estado de pago no cambia al entregar', …)               // estado_pago antes = después
test('no_entregado sin motivo rechazado; con motivo queda ultimo_motivo', …)
test('reprogramado cambia la fecha programada', …)
test('cancelar tras entrega parcial libera solo lo pendiente', …) // Rosa 6 entregadas → cancelar → reservado 0, físico 94
test('editar por debajo de lo entregado rechazado', …)        // actualizar_pedido Rosa → 5 → mensaje '(6)'
test('repartidor solo ve y gestiona lo asignado', …)          // asignado a A: A ve y registra; B no ve y recibe 'No tiene permiso'
```

- [ ] **Step 2: Run and confirm it FAILS** · **Step 3: Implement** · **Step 4: Run and confirm it PASSES** · **Step 5: Commit**

---

### Task 8: Gastos, cierre semanal y finanzas (`0007_finanzas.sql`)

**Files:**
- Create: `supabase/migrations/0007_finanzas.sql`
- Test: `tests/db/finanzas.test.ts`

**Interfaces:**
- Consumes: todo lo anterior
- Produces:
  - Tabla `gastos(id, descripcion text not null, categoria text check in ('Transporte','Combustible','Embalaje','Personal','Otros'), monto int >0, fecha date, metodo_pago text, observaciones text, usuario_id, creado_en)`. CRUD solo para `admin`.
  - Vista `v_gastos(origen 'gasto'|'reposicion', id, descripcion, categoria, monto, fecha, metodo_pago, observaciones, solo_lectura bool)`. Es la unión de los gastos con los movimientos `reposicion`, presentados como categoría `'Compra de flores'`, con `monto = cantidad*costo_unitario`, `fecha = fecha::date` en Santiago y `solo_lectura = true`.
  - `cerrar_semana(p_conservar bigint[] default '{}') returns bigint` (id de la nueva semana). Solo `admin`.
    - Para cada producto con `stock_fisico > 0` que no esté en `p_conservar`, inserta un `cierre_semanal` con `−stock_fisico` y costo = `costo_adquisicion`, en la semana que se cierra.
    - Cierra la semana actual y abre una nueva.
    - No toca pedidos.
  - `resumen_financiero(p_desde date, p_hasta date) returns table(ventas bigint, cobrado bigint, pendiente bigint, costo_vendido bigint, ganancia_bruta bigint, gastos bigint, mermas bigint, ganancia_neta bigint, compras_flores bigint)`, con las fórmulas de la spec §7.2:
    - Ventas y costo: líneas de pedidos no cancelados con `fecha_pedido` en el rango. En un pedido cancelado con entregas parciales, cuenta solo lo entregado (`cantidad_entregada`).
    - Cobrado: pagos con `fecha` en el rango, devoluciones incluidas.
    - Pendiente: Σ saldos positivos de pedidos no cancelados con `fecha_pedido` en el rango.
    - Gastos: tabla `gastos`.
    - Mermas: Σ `|cantidad|*costo_unitario` de los movimientos `merma` y `cierre_semanal` en el rango.
    - Compras de flores: reposiciones, solo como dato informativo; no se restan.
    - Solo `admin`.
  - `ventas_por(p_dimension text, p_desde date, p_hasta date) returns table(clave text, orden text, cantidad bigint, ventas bigint, ganancia_bruta bigint)`. `p_dimension` toma `'tipo'`, `'tamano'`, `'producto'`, `'ciudad'`, `'dia'`, `'semana'` o `'mes'`; para las de tiempo, `orden` permite ordenar cronológicamente. Solo `admin`.
  - `indicadores_panel(p_hoy date) returns jsonb` con las claves `pedidos_hoy`, `pedidos_pendientes`, `entregas_hoy_realizadas`, `entregas_pendientes`, `ventas_hoy`, `cobrado_hoy`, `pagos_pendientes`, `ganancia_neta_mes` (null si el rol no es `admin`), `productos_stock_bajo` y `pedidos_falta_stock`. Para `admin` y `vendedor`.

- [ ] **Step 1: Write the failing tests** (escenario fijo de la spec, Rosa G costo 500, precio 1000)

```ts
// Escenario:
// - inicial 100 (01-12)
// - reposición 20 a 500 (01-12)
// - pedido A: 10 × 1000 (01-12), pago 4000 (02-12)
// - pedido B: 5 × 1200 (01-12), cancelado
// - gasto Transporte 1500 (03-12)
// - merma 2 (03-12)
test('resumen financiero diciembre', …) // ventas 10000, cobrado 4000, pendiente 6000, costo 5000, bruta 5000, gastos 1500, mermas 1000, neta 2500, compras_flores 10000
test('rango que excluye el pedido', …)  // desde 02-12: ventas 0, cobrado 4000
test('v_gastos incluye la reposición como Compra de flores solo lectura', …)
test('ventas_por tipo y ciudad', …)
test('cerrar semana descarta todo salvo lo conservado', …) // Rosa físico 118 → 0, merma 118×500; Girasol conservado intacto; nueva semana abierta; reservado de pedido pendiente sigue igual; falta_stock pasa a true
test('vendedor no puede cerrar semana ni ver resumen financiero', …)
test('indicadores_panel', …)            // conteos esperados del escenario con p_hoy = 01-12; ganancia_neta_mes null para vendedor
```

- [ ] **Step 2: Run and confirm it FAILS** · **Step 3: Implement** · **Step 4: Run and confirm it PASSES** · **Step 5: Commit**

---

### Task 9: Historial de cambios (`0008_historial.sql`)

**Files:**
- Create: `supabase/migrations/0008_historial.sql`
- Test: `tests/db/historial.test.ts`

**Interfaces:**
- Produces:
  - Tabla `historial(id bigint, tabla text, registro_id text, accion text check in ('insert','update','delete'), antes jsonb, despues jsonb, usuario_id uuid, fecha timestamptz default now())`.
  - Trigger genérico `registrar_historial()` en `clientes`, `pedidos`, `lineas_pedido`, `pagos`, `gastos`, `productos`, `movimientos_stock`, `eventos_entrega`, `tipos_flor`, `tamanos_flor` y `ciudades`.
  - `select` solo para `admin`. Sin escritura directa.

- [ ] **Step 1: Failing tests:** crear y editar un cliente deja 2 filas con `antes` y `despues` correctos y el `usuario_id` del que actuó. Un vendedor no puede leer el historial.
- [ ] **Step 2: Run and confirm it FAILS** · **Step 3: Implement** · **Step 4: Run and confirm it PASSES** · **Step 5: Commit**

---

### Task 10: Autenticación, layout y menú por rol

**Files:**
- Create: `src/lib/supabase/server.ts` (incluye `rpc()`), `src/lib/supabase/client.ts`, `src/lib/supabase/admin.ts` (`server-only`, clave de servicio), `src/middleware.ts`, `src/lib/menu.ts`, `src/app/login/page.tsx`, `src/app/(app)/layout.tsx`, `src/components/ui/*`, `.env.example` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)
- Test: `tests/unit/menu.test.ts`

**Interfaces:**
- Produces:
  - `type Rol = 'admin'|'vendedor'|'repartidor'`
  - `menuParaRol(rol: Rol): {href:string; label:string; icono:string}[]`
  - `getSesion(): Promise<{userId:string; rol:Rol; nombre:string} | null>` (server)
  - `rpc<T>(nombre:string, args:Record<string,unknown>)` (server)

- [ ] **Step 1: Failing test**

```ts
expect(menuParaRol('admin').map(m=>m.label)).toEqual(['Panel','Pedidos','Clientes','Entregas','Inventario','Ventas y ganancias','Gastos','Reportes','Configuración']);
expect(menuParaRol('vendedor').map(m=>m.label)).toEqual(['Panel','Pedidos','Clientes','Entregas','Inventario']);
expect(menuParaRol('repartidor').map(m=>m.label)).toEqual(['Entregas']);
```

- [ ] **Step 2: Run and confirm it FAILS**
- [ ] **Step 3: Implement**
  - `menuParaRol`.
  - El middleware redirige a `/login` sin sesión y a la primera ruta del menú cuando el rol no tiene acceso a la ruta pedida. Un usuario sin perfil activo cierra sesión y ve "Usuario desactivado".
  - Login con correo y contraseña.
  - Layout: menú lateral fijo en pantallas ≥ 1024 px y menú desplegable en móvil. La barra superior muestra el nombre, el rol y "Cerrar sesión".
  - "Reportes" queda como página con el texto "Disponible en la siguiente fase".
- [ ] **Step 4: Run `npm run test:unit` and `npm run build`, and confirm both PASS**
- [ ] **Step 5: Commit**

---

### Task 11: Configuración (catálogos, productos, ciudades, usuarios, empresa)

**Files:**
- Create: `src/app/(app)/configuracion/page.tsx` (pestañas), `…/configuracion/actions.ts`, `src/lib/schemas.ts` (`productoSchema`, `usuarioSchema`, `catalogoSchema`)
- Test: `tests/unit/schemas.test.ts` (parte de configuración)

**Interfaces:**
- Consumes: `rpc`, `getSesion`, `admin.ts`
- Produces: las server actions `crearUsuario({email, password, nombre, rol, telefono?})`, que usan `auth.admin.createUser` + insert en `perfiles` con la clave de servicio, y `actualizarUsuario(id, {rol?, activo?, telefono?})`.

- [ ] **Step 1: Failing schema tests:**
  - Precio y costo negativos se rechazan.
  - Umbral vacío toma 10.
  - Contraseña de menos de 8 caracteres se rechaza.
  - El teléfono del usuario se normaliza con `normalizePhoneCL`.
- [ ] **Step 2: Run and confirm it FAILS**
- [ ] **Step 3: Implement**
  - Pestañas: Tipos de flor, Tamaños, Productos (tabla editable de tipo × tamaño, botón "Crear todas las combinaciones faltantes"), Ciudades, Usuarios, Empresa y métodos de pago.
  - Desactivar en lugar de borrar cuando hay uso; el error 23503 se muestra como "En uso: desactívelo en lugar de borrarlo".
- [ ] **Step 4: Run tests and build, and confirm they PASS**
- [ ] **Step 5: Commit**

---

### Task 12: Clientes

**Files:**
- Create: `src/app/(app)/clientes/page.tsx` (lista), `…/clientes/[id]/page.tsx` (ficha), `…/clientes/actions.ts`, `src/components/ClienteForm.tsx`, y en `0002_clientes.sql` o una migración nueva `0009_vistas_clientes.sql`, la vista `v_clientes`
- Test: `tests/db/vistas_clientes.test.ts`, `tests/unit/schemas.test.ts` (`clienteSchema`)

**Interfaces:**
- Produces:
  - Vista `v_clientes(id, nombre, telefono, ciudad_id, ciudad, direccion, observaciones, total_comprado, deuda, pedidos_count, ultimo_pedido)`. Excluye los cancelados; la deuda es Σ saldos positivos.
  - `productos_habituales(p_cliente_id bigint) returns table(producto text, cantidad bigint, veces bigint)`.
  - `compras_cliente(p_cliente_id bigint, p_desde date, p_hasta date) returns table(total bigint, pedidos bigint)`.
  - El componente `ClienteForm` se reutiliza en Pedidos.

- [ ] **Step 1: Failing tests:**
  - `v_clientes` calcula `total_comprado` y `deuda` correctamente con un pedido pagado en parte y otro cancelado.
  - `productos_habituales` ordena por cantidad.
  - `clienteSchema` normaliza el teléfono y exige ciudad.
- [ ] **Step 2: Run and confirm it FAILS**
- [ ] **Step 3: Implement**
  - Lista con buscador (nombre o teléfono, con espera de 300 ms antes de buscar), filtro por ciudad y opción "Agrupar por ciudad" (secciones con contador).
  - Ficha: datos editables, total comprado con selector de período, deuda, productos habituales e historial de pedidos con enlace a cada uno.
  - Al crear un cliente: si el teléfono ya existe, mostrar "Ya existe: <nombre>" con un enlace; si hay similares, una advertencia con lista y la opción "Crear de todas formas".
- [ ] **Step 4: Run tests and build, and confirm they PASS**
- [ ] **Step 5: Commit**

---

### Task 13: Pedidos (lista, formulario rápido y detalle con pagos)

**Files:**
- Create: `src/app/(app)/pedidos/page.tsx`, `…/pedidos/nuevo/page.tsx`, `…/pedidos/[id]/page.tsx`, `…/pedidos/[id]/editar/page.tsx`, `…/pedidos/actions.ts`, `src/components/PedidoForm.tsx`, `src/components/PagoDialog.tsx`, `src/lib/pedido.ts`
- Test: `tests/unit/pedido.test.ts`

**Interfaces:**
- Consumes: `crear_pedido`, `actualizar_pedido`, `cambiar_estado_pedido`, `cancelar_pedido`, `registrar_pago`, `v_pedidos`, `v_stock`, `ClienteForm`
- Produces: `calcularTotal(lineas:{cantidad:number; precio_unitario:number}[]): number` y `pedidoSchema` (zod).

- [ ] **Step 1: Failing tests:**
  - `calcularTotal([{cantidad:10,precio_unitario:1000},{cantidad:3,precio_unitario:2500}]) === 17500`.
  - `pedidoSchema` rechaza un pedido sin líneas, con cantidad 0 o con fecha de entrega pasada respecto de hoy.
  - `pedidoSchema` acepta un pago inicial mayor que 0 y no mayor que el total.
- [ ] **Step 2: Run and confirm it FAILS**
- [ ] **Step 3: Implement**
  - **Lista:**
    - Buscador por nombre, teléfono, ciudad o número.
    - Filtros por ciudad, estado, estado de pago, rango de fechas (programada o de pedido) y "Falta stock". Los filtros se guardan en la URL (`searchParams`).
    - Insignias de color por estado. En móvil, tarjetas en lugar de tabla.
  - **Formulario rápido:**
    - El teléfono va primero. Al salir del campo busca el cliente y autocompleta; si no existe, despliega `ClienteForm` en línea.
    - La dirección y la ciudad se precargan desde el cliente y se pueden editar.
    - Líneas con selector de tipo, tamaño, cantidad y precio. El precio se sugiere y se puede editar. Cada línea muestra "Disponible: N", en rojo si queda negativo.
    - "Agregar otro producto". Total en vivo.
    - Pago inicial opcional. Observaciones.
    - Al guardar, si alguna línea queda sin stock, se pide confirmación ("Falta stock de X. ¿Guardar igual?").
    - `solicitud_id = crypto.randomUUID()`, generado al abrir el formulario. El botón se deshabilita mientras guarda.
  - **Detalle:**
    - Muestra las líneas (pedido, entregado, pendiente), el total, lo pagado, el saldo y el estado del pago.
    - Lista de pagos con el botón "Registrar pago" (diálogo: monto prellenado con el saldo, método y tipo).
    - Cambiar estado (pendiente, preparado o listo). Editar. Cancelar, con motivo y aviso de saldo a favor más el botón "Registrar devolución".
    - Historial de entregas.
- [ ] **Step 4: Run tests and build, and confirm they PASS**
- [ ] **Step 5: Commit**

---

### Task 14: Inventario (stock, movimientos y cierre semanal)

**Files:**
- Create: `src/app/(app)/inventario/page.tsx`, `…/inventario/movimientos/page.tsx`, `…/inventario/actions.ts`, `src/components/MovimientoDialog.tsx`, `src/components/CierreSemanaDialog.tsx`

**Interfaces:**
- Consumes: `v_stock`, `registrar_movimiento`, `cerrar_semana`, `semana_actual`, `movimientos_stock`

- [ ] **Step 1: Failing test:** agregar a `tests/unit/schemas.test.ts` el `movimientoSchema`: merma y ajuste sin motivo se rechazan; una reposición con cantidad ≤ 0 se rechaza.
- [ ] **Step 2: Run and confirm it FAILS**
- [ ] **Step 3: Implement**
  - Tabla con tipo, tamaño, físico, reservado, disponible e insignia "Stock bajo"; filtros por tipo y tamaño; resumen arriba.
  - Botones por fila: Reposición, Merma y Ajuste (solo `admin`).
  - Historial de movimientos de la semana actual, con selector de semanas anteriores.
  - Botón "Cerrar semana" (solo `admin`): diálogo con lo que sobra por producto, casilla "Conservar", total a descartar valorizado y confirmación escribiendo `CERRAR`.
- [ ] **Step 4: Run tests and build, and confirm they PASS**
- [ ] **Step 5: Commit**

---

### Task 15: Entregas

**Files:**
- Create: `src/app/(app)/entregas/page.tsx`, `…/entregas/actions.ts`, `src/components/EntregaCard.tsx`, `src/components/EntregaDialog.tsx`

**Interfaces:**
- Consumes: `v_entregas`, `registrar_entrega`, `perfiles` (repartidores, para asignar)

- [ ] **Step 1: Failing test:** agregar a `tests/unit/pedido.test.ts` la función `agruparPorCiudad(entregas: {ciudad:string}[]): {ciudad:string; items:T[]}[]`, que ordena alfabéticamente con `localeCompare('es')` y no altera el orden interno.
- [ ] **Step 2: Run and confirm it FAILS**
- [ ] **Step 3: Implement**
  - Vista agrupada por ciudad. Filtros por ciudad, fecha (por defecto "hoy y atrasadas"), estado y repartidor; la opción "Ver todas" incluye las entregadas.
  - Tarjeta: cliente, teléfono con enlace `tel:`, dirección, productos con lo pendiente, total, insignia de estado de pago (solo informativa), fecha programada y observaciones.
  - Botones grandes:
    - "En reparto".
    - "Entregado": todo, o parcial con una cantidad por línea.
    - "No entregado": exige motivo.
    - "Reprogramar": exige fecha.
  - Selector de repartidor para admin y vendedor.
  - Cada acción genera su `evento_id = crypto.randomUUID()` al abrir el diálogo.
- [ ] **Step 4: Run tests and build, and confirm they PASS**
- [ ] **Step 5: Commit**

---

### Task 16: Ventas y ganancias + Gastos

**Files:**
- Create: `src/lib/periodos.ts`, `src/app/(app)/ventas/page.tsx`, `src/app/(app)/gastos/page.tsx`, `…/gastos/actions.ts`
- Test: `tests/unit/periodos.test.ts`

**Interfaces:**
- Consumes: `resumen_financiero`, `ventas_por`, `v_gastos`, tabla `gastos`
- Produces: `rangoPeriodo(tipo:'dia'|'semana'|'mes'|'anio', ref:string /*YYYY-MM-DD*/): {desde:string; hasta:string}` (la semana va de lunes a domingo).

- [ ] **Step 1: Failing tests**

```ts
expect(rangoPeriodo('dia','2026-12-12')).toEqual({desde:'2026-12-12',hasta:'2026-12-12'});
expect(rangoPeriodo('semana','2026-12-12')).toEqual({desde:'2026-12-07',hasta:'2026-12-13'}); // sábado → lunes 7 a domingo 13
expect(rangoPeriodo('mes','2026-02-10')).toEqual({desde:'2026-02-01',hasta:'2026-02-28'});
expect(rangoPeriodo('anio','2026-12-12')).toEqual({desde:'2026-01-01',hasta:'2026-12-31'});
```

- [ ] **Step 2: Run and confirm it FAILS**
- [ ] **Step 3: Implement**
  - **Ventas:**
    - Selector Día, Semana, Mes, Año o Personalizado, con flechas para ir al período anterior o siguiente.
    - Tarjetas de ventas registradas, cobrado, pendiente, costo de lo vendido, ganancia bruta, gastos, mermas y ganancia neta.
    - Nota visible: "Las compras de flores (reposiciones) no se restan aparte: ya están en el costo de lo vendido y en las mermas".
    - Tablas por tipo, tamaño, producto (con margen %), ciudad y período (por día en vistas de semana y mes, por mes en la vista de año).
  - **Gastos:**
    - Lista de `v_gastos` con filtros por categoría y fecha, y total del período.
    - Formulario de nuevo gasto, con las categorías de la spec excepto "Compra de flores".
    - Las filas de solo lectura muestran "Desde reposición" y no se pueden editar.
- [ ] **Step 4: Run tests and build, and confirm they PASS**
- [ ] **Step 5: Commit**

---

### Task 17: Panel con indicadores en tiempo real

**Files:**
- Create: `src/app/(app)/panel/page.tsx`, `src/components/IndicadoresPanel.tsx` (client), migración `0010_realtime.sql` (`alter publication supabase_realtime add table pedidos, pagos, gastos, movimientos_stock, eventos_entrega`, envuelto en un bloque `DO` que ignora la publicación si no existe, para que no falle en PG local)

**Interfaces:**
- Consumes: `indicadores_panel`

- [ ] **Step 1: Implement**
  - Tarjetas con los 10 indicadores de `indicadores_panel`, enlazadas a la sección filtrada correspondiente. Por ejemplo, "Pedidos pendientes" lleva a `/pedidos?estado=pendiente`.
  - "Ganancia del mes" se muestra solo si no es `null`.
  - El componente cliente se suscribe a cambios en `postgres_changes` de esas tablas y vuelve a llamar a `indicadores_panel`, con una espera de 1 s para agrupar cambios seguidos.
  - Los gráficos se dejan para la Fase 2. En su lugar va la tarjeta "Gráficos disponibles en la siguiente fase".
- [ ] **Step 2: Run `npm run test:db` (confirm the migration applies on local PG) and `npm run build`; both PASS**
- [ ] **Step 3: Commit**

---

### Task 18: Prueba de punta a punta y guía de publicación

**Files:**
- Create: `tests/e2e/flujo-principal.spec.ts`, `playwright.config.ts`, `README.md`, `supabase/config.toml` (de `supabase init`)

- [ ] **Step 1: Write the e2e test** (necesita Supabase local, `npx supabase start`, que requiere Docker. Si Docker no está disponible, el test se omite con `test.skip` y un mensaje claro, y el paso de verificación se hace contra el proyecto real del dueño después de publicar)

Flujo:
1. El admin crea un producto Rosa Grande (costo 500, precio 1000), registra un stock inicial de 50 y crea un vendedor.
2. El vendedor inicia sesión y crea el cliente "Cliente Prueba" (`+56911111111`, ciudad Talca) desde el pedido. El pedido es de 10 Rosa Grande con pago inicial de 4000.
3. Verificar: Inventario muestra físico 50, reservado 10 y disponible 40. El pedido muestra un saldo de `$6.000` y "Parcial".
4. En Entregas, entregar 4 (parcial): físico 46 y estado de pago todavía "Parcial".
5. Entregar el resto: el pedido queda "Entregado" y el panel muestra "Entregas realizadas" igual a 1.
6. El admin ve en Ventas del mes: ventas `$10.000`, cobrado `$4.000` y ganancia bruta `$5.000`.

- [ ] **Step 2: Run `npm run test:e2e -- --trace off`; expected PASS (or SKIPPED with the Docker message)**
- [ ] **Step 3: Write `README.md`** (en español, paso a paso para alguien no técnico):
  1. Crear un proyecto en Supabase.
  2. Aplicar las migraciones con `npx supabase link` + `npx supabase db push`, o pegarlas en el SQL Editor en orden.
  3. Crear el primer usuario en Authentication e insertar su perfil admin con la consulta incluida.
  4. Importar el repositorio en Vercel y configurar las 3 variables de entorno.
  5. Entrar y configurar los tipos, tamaños, productos, ciudades y usuarios.
  6. Aviso: el plan gratuito pausa el proyecto tras 7 días sin uso.
- [ ] **Step 4: Run all suites (`npm run test:unit && npm run test:db && npm run build`) and confirm everything PASSES**
- [ ] **Step 5: Commit**
