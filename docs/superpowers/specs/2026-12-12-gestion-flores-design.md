# Diseño: Aplicación de gestión para empresa de venta y reparto de flores

Fecha: 2026-12-12 · Estado: borrador para aprobación

> Las decisiones marcadas **[decisión técnica]** las tomé yo para completar el diseño; se pueden cambiar.

## 1. Intención

Una empresa chilena que vende y reparte flores necesita una sola aplicación web donde registrar clientes, pedidos, inventario, entregas, pagos y gastos, y saber en todo momento cuánto vende, cuánto cobra y cuánto gana. La usan 3 o 4 personas a la vez, desde el celular, la tablet o el computador. Tiene que ser rápido registrar un pedido y actualizar una entrega.

**Éxito:** el equipo deja de usar cuadernos, mensajes y planillas sueltas. El stock, las deudas y las ganancias que muestra la aplicación coinciden con la realidad sin cálculos manuales.

## 2. Objetivos, no-objetivos y anti-objetivos

**Objetivos**
- Aplicación funcional con almacenamiento persistente real, no una maqueta.
- Todos los módulos conectados: un pedido mueve el inventario, los pagos, las entregas, las finanzas y el panel.
- Inventario consistente: stock físico, reservado y disponible bien diferenciados, sin descuentos dobles.
- Acceso con usuario y contraseña y tres roles (administrador, vendedor y repartidor).
- Montos en pesos chilenos (CLP), sin decimales y con formato `$12.500`.

**No-objetivos (por ahora)**
- Tienda online para clientes finales, pagos en línea o integración con medios de pago.
- Optimización automática de rutas o mapas. Las entregas se agrupan por ciudad, sin calcular la ruta.
- Notificaciones automáticas por correo, SMS o WhatsApp, y mensajes a clientes. WhatsApp se usa solo para el equipo, mediante botones que abren el mensaje ya escrito (§8.9).
- Facturación electrónica con el SII. El comprobante en PDF no es una boleta tributaria.

**Anti-objetivos (sería un fracaso aunque "funcione")**
- Que un pedido descuente stock dos veces, o que editar o cancelar un pedido deje el stock descuadrado.
- Que cambiar el estado de una entrega cambie el estado del pago, o al revés.
- Que la compra de flores se reste dos veces en la ganancia.
- Clientes duplicados.
- Datos de ejemplo mezclados con los datos reales.

## 3. Restricciones

- Costo de alojamiento $0: planes gratuitos de Supabase y Vercel.
- El plan gratuito de Supabase pausa el proyecto tras 7 días sin uso y no incluye respaldos automáticos. Por eso la aplicación hace sus propios respaldos (§8.6).
- El dueño crea las cuentas de Supabase y Vercel. El código incluye una guía paso a paso para publicar.
- Interfaz completamente en español de Chile.

## 4. Enfoques considerados

| Enfoque | Ventajas | Desventajas |
|---|---|---|
| **A. Next.js + Supabase (PostgreSQL + Auth) + Vercel** ✅ elegido | Costo $0, sin servidor que mantener, base de datos sólida, inicio de sesión seguro listo. Las reglas de stock viven en la base de datos, así que se respetan aunque dos personas trabajen al mismo tiempo. | Pausa tras 7 días sin uso (no aplica con uso diario) y sin respaldos automáticos en el plan gratuito. |
| B. Una sola aplicación + base de datos en Railway | Todo en un lugar. | Unos 5 USD al mes, y el inicio de sesión, los permisos y los respaldos serían código propio que mantener. |
| C. Aplicación instalada en un solo computador | Simple. | No permite entrar desde varios dispositivos, así que se descartó. |

El dueño eligió **A**.

## 5. Stack técnico [decisión técnica]

- **Next.js** (App Router) + **TypeScript** + **Tailwind CSS**. Componentes propios sencillos o shadcn/ui.
- **Supabase**: PostgreSQL, Auth (correo + contraseña), Row Level Security por rol y Realtime para que el panel se actualice solo.
- **Lógica crítica en PostgreSQL**: todo lo que mueve stock o dinero es una función SQL (RPC) que corre en una transacción. La interfaz nunca escribe stock directamente.
- **Recharts** para gráficos. **@react-pdf/renderer** (o jsPDF) para comprobantes. **SheetJS (xlsx)** para Excel y CSV.
- Migraciones SQL versionadas en `supabase/migrations/`.
- Diseño adaptable (móvil primero en Pedidos y Entregas). Paleta verde, blanca y con acentos suaves.

## 6. Modelo de datos

Tablas principales (nombres orientativos):

- **perfiles**: `id` (= usuario de Auth), `nombre`, `rol` (`admin` | `vendedor` | `repartidor`), `telefono` (WhatsApp, opcional), `activo`.
- **ciudades**: `nombre` único sin distinguir mayúsculas ni tildes, `activo`. Se usa una lista para que "Santiago" y "santiago" no queden separadas al agrupar y filtrar. Se agregan desde Configuración o al vuelo desde el formulario de cliente. [decisión técnica]
- **tipos_flor** y **tamanos_flor**: `nombre` único, `orden`, `activo`. Se precargan Rosa, Astromelia y Girasol, y Pequeña, Mediana, Grande y Extra grande. Es configuración, no son datos ficticios.
- **productos**: una fila por combinación tipo + tamaño (única), con `costo_adquisicion`, `precio_venta`, `umbral_stock_bajo`, `stock_fisico` y `activo`. Se crean desde Configuración o Inventario.
- **movimientos_stock**: `producto_id`, `tipo` (`inicial` | `reposicion` | `salida_entrega` | `merma` | `ajuste` | `cierre_semanal`), `cantidad` (con signo), `costo_unitario`, `pedido_id` y `entrega_id` si aplican, `motivo`, `usuario_id`, `fecha` y `semana_id`. Es la única vía para cambiar `stock_fisico`.
- **semanas_stock**: `inicio`, `cerrada_en`, `cerrada_por` (§8.3).
- **clientes**: `nombre`, `telefono` normalizado y **único**, `ciudad_id`, `direccion`, `observaciones`. Las compras, el total comprado y la deuda se calculan; no se guardan.
- **pedidos**: `numero` correlativo, `cliente_id`, copia de `telefono`, `ciudad_id` y `direccion_entrega` (pueden diferir de los del cliente), `fecha_pedido`, `fecha_entrega_programada`, `estado`, `estado_entrega`, `metodo_pago` previsto, `repartidor_id`, `observaciones`, `falta_stock` (marca calculada) y `total` (calculado de las líneas).
- **lineas_pedido**: `pedido_id`, `producto_id`, `cantidad`, `precio_unitario` y `costo_unitario` copiados al crear la línea, y `cantidad_entregada`.
- **eventos_entrega**: `pedido_id`, `estado`, `fecha`, `repartidor_id`, `motivo` (para entregas fallidas), `nueva_fecha` (para reprogramadas) y las cantidades entregadas por línea (para entregas parciales).
- **pagos**: `pedido_id`, `monto` (negativo para devoluciones), `metodo`, `tipo` (`anticipo` | `parcial` | `total` | `devolucion`), `fecha`, `nota` y `usuario_id`.
- **gastos**: `descripcion`, `categoria` (Transporte, Combustible, Embalaje, Personal, Otros), `monto`, `fecha`, `metodo_pago` y `observaciones`.
- **historial**: registro automático (triggers) de cada creación, cambio y borrado en clientes, pedidos, líneas, pagos, gastos, productos y movimientos. Guarda el antes, el después, quién y cuándo.
- **configuracion**: nombre de la empresa, RUT, dirección y teléfono (para el PDF), días de anticipación para las alertas de entrega y métodos de pago disponibles (Efectivo, Transferencia, Tarjeta, Otro).

**Valores calculados (vistas o funciones, nunca guardados por separado):**
- `reservado(producto)` = Σ (`cantidad` − `cantidad_entregada`) de las líneas de pedidos que no están entregados ni cancelados.
- `disponible(producto)` = `stock_fisico` − `reservado`.
- `pagado(pedido)` = Σ pagos. `saldo(pedido)` = `total` − `pagado`.
- `estado_pago(pedido)` = **Pendiente** (sin pagos), **Parcial** (pagos menores al total) o **Pagado** (pagos iguales o mayores al total). Se calcula solo desde los pagos y no depende de la entrega.

Como la reserva se calcula a partir de las líneas vivas, editar o cancelar un pedido ajusta la reserva solo, sin movimientos que puedan duplicarse.

## 7. Reglas de negocio (aprobadas por el dueño)

### 7.1 Inventario (regla 1)
1. **Registrar un pedido** (no cancelado) **reserva** las unidades. El stock físico no cambia y el disponible baja.
2. **Entregar**, total o parcialmente, genera un movimiento `salida_entrega` por la cantidad entregada de cada línea: baja el stock físico y la reserva se reduce en lo mismo. Cada evento de entrega genera sus movimientos una sola vez (único por `entrega_id` + línea).
3. **Cancelar** o **modificar cantidades** ajusta la reserva automáticamente. No se puede bajar una cantidad por debajo de lo ya entregado. Cancelar un pedido parcialmente entregado libera solo lo no entregado; lo entregado sigue contando como venta. [decisión técnica]
4. **Si no alcanza el disponible**, la aplicación avisa y **permite guardar**. El pedido queda marcado "Falta stock", visible en Pedidos, Inventario y alertas.
5. Reposiciones, mermas (flores dañadas o descartadas) y ajustes manuales se registran con un motivo y quedan en el historial de movimientos.

### 7.2 Compra de flores y ganancias (regla 2)
- La compra de flores se registra **solo como reposición** de stock, con su costo unitario. En el módulo Gastos aparece como categoría "Compra de flores" de solo lectura, enlazada a la reposición. No existe como gasto manual aparte.
- **Ventas registradas** = Σ totales de pedidos no cancelados en el período.
- **Dinero cobrado** = Σ pagos recibidos en el período, según la fecha del pago.
- **Pagos pendientes** = Σ saldos positivos de pedidos no cancelados.
- **Costo de lo vendido** = Σ (`cantidad` × `costo_unitario` copiado) de las líneas de pedidos no cancelados.
- **Ganancia bruta** = ventas registradas − costo de lo vendido.
- **Ganancia neta** = ganancia bruta − gastos operacionales − mermas valorizadas al costo (incluidas las del cierre semanal).
- El período de una venta se asigna por la **fecha del pedido**. [decisión técnica]

### 7.3 Pagos y entregas son independientes
- Cambiar el estado de entrega nunca toca los pagos, y registrar un pago nunca toca la entrega.
- Un pedido se puede guardar sin ningún pago.
- Si se cancela un pedido que tenía pagos, la aplicación avisa que hay un saldo a favor y permite registrar una devolución (pago negativo). [decisión técnica]

### 7.4 Estados del pedido y de la entrega [decisión técnica sobre cómo conviven]
- **Estado del pedido**: Pendiente → Preparado → Listo para entregar → Entregado, o Cancelado. Lo maneja el vendedor.
- **Estado de entrega**: Pendiente, En preparación, En reparto, Entregado, No entregado o Reprogramado. Lo maneja el repartidor o el vendedor.
- Única conexión automática: cuando todas las líneas quedan entregadas, el pedido pasa a **Entregado** y se registra la fecha efectiva. "No entregado" exige motivo y "Reprogramado" exige nueva fecha (actualiza la fecha programada).

### 7.5 Clientes sin duplicados
- El teléfono se normaliza al formato `+569XXXXXXXX` y es único.
- Al escribir un teléfono en un pedido nuevo, si el cliente existe se completan sus datos. Si no existe, se crea en el mismo formulario.
- También se avisa si ya hay un cliente con un nombre muy parecido en la misma ciudad (aviso, no bloqueo).

## 8. Módulos

Menú lateral con: Panel, Pedidos, Clientes, Entregas, Inventario, Ventas y ganancias, Gastos, Reportes y Configuración. Cada rol ve solo sus secciones. En el celular el menú se pliega.

### 8.1 Pedidos
- Lista con buscador (nombre, teléfono, ciudad o número), filtros por ciudad, estado, estado de pago, rango de fechas y "Falta stock".
- **Formulario rápido**: teléfono primero (autocompleta el cliente), luego líneas tipo + tamaño + cantidad (el precio se sugiere desde el producto y se puede cambiar por línea), fecha de entrega, método de pago previsto, pago inicial opcional y observaciones. El total se calcula en vivo. Cada línea muestra el disponible.
- Detalle del pedido: líneas, pagos (agregar anticipo, pago parcial, total o devolución), saldo, entregas, historial de cambios, botón de comprobante PDF, editar y cancelar.

### 8.2 Clientes
- Lista agrupada o filtrable por ciudad, buscador, total comprado y deuda pendiente.
- Ficha: datos, historial de pedidos, productos que compra habitualmente (ranking por cantidad), total comprado en un período elegido y deuda.

### 8.3 Inventario
- Tabla por producto (tipo × tamaño): físico, reservado, disponible, umbral y alerta de stock bajo. Filtros por tipo y tamaño.
- Acciones: stock inicial, reposición (cantidad + costo unitario; actualiza el costo del producto si se indica), merma (motivo), ajuste manual (motivo) y ver historial de movimientos.
- **Cierre semanal / nueva semana** (pedido por el dueño: el stock se renueva cada semana):
  - Muestra lo que sobra de la semana por producto. Por defecto **todo se descarta**: se registra un movimiento `cierre_semanal` que deja el físico en 0 y valoriza lo descartado al costo como merma. Se puede marcar "conservar" en productos puntuales.
  - Abre una nueva semana. La pantalla de Inventario muestra solo los movimientos de la semana actual. Las semanas anteriores quedan archivadas (consultables en Reportes y en el historial), sin borrarse, para que las ganancias pasadas sigan cuadrando. [decisión técnica: archivar en vez de borrar]
  - Las reservas de pedidos pendientes se mantienen. Si después del cierre no alcanza, esos pedidos quedan como "Falta stock" hasta la reposición.
  - Solo el administrador puede cerrar la semana, y se pide confirmación.

### 8.4 Entregas
- Vista principal: entregas pendientes **agrupadas por ciudad**, con filtros por ciudad, fecha y repartidor.
- Cada tarjeta muestra cliente, teléfono (con enlace para llamar), dirección exacta, productos y cantidades, total, estado del pago (solo informativo), fecha programada y observaciones.
- Acciones en un toque: cambiar el estado, marcar como entregado (todo o parcial, por línea), registrar quién entregó y la fecha efectiva, el motivo de una entrega fallida y la nueva fecha de una reprogramada.
- El repartidor ve solo los pedidos asignados a él (o, si no hay asignación, los del día; ver §11).

### 8.5 Ventas y ganancias / Gastos / Reportes
- **Ventas y ganancias**: período Día, Semana, Mes, Año o personalizado. Indicadores de ventas registradas, cobrado, pendiente, bruta, gastos, mermas y neta. Desgloses por tipo de flor, tamaño, ciudad y período. Margen por producto.
- **Gastos**: CRUD con descripción, categoría, monto, fecha, método y observaciones. Filtros por categoría y fecha. Las compras de flores se muestran desde las reposiciones (solo lectura).
- **Reportes**: los mismos datos en tablas exportables a **Excel y CSV** (ventas, clientes, pedidos, inventario, movimientos, gastos), semanas archivadas e historial de cambios con filtros.

### 8.6 Configuración (solo administrador)
- Tipos y tamaños de flor, productos (costo, precio y umbral), ciudades, métodos de pago y datos de la empresa para el PDF.
- **Usuarios**: crear, desactivar, cambiar rol y registrar su teléfono de WhatsApp. Se hace en el servidor con la clave de servicio de Supabase, que nunca llega al navegador.
- **Respaldos**:
  - Botón "Descargar respaldo completo" (JSON + Excel).
  - Respaldo automático diario con Vercel Cron, guardado en Supabase Storage, conservando los últimos 30.
  - Restaurar desde un respaldo (solo administrador, con confirmación fuerte).

### 8.7 Panel principal
- Indicadores: pedidos del día, pedidos pendientes, entregas realizadas y pendientes (hoy), ventas del día, cobrado hoy, pagos pendientes totales, ganancia neta del mes y cantidad de productos con stock bajo.
- Gráficos: ventas de los últimos 6 meses, productos más vendidos, ventas por ciudad, evolución de la ganancia neta mensual y pedidos por estado.
- Se actualiza solo (Supabase Realtime) cuando cambian pedidos, pagos, gastos o movimientos.

### 8.8 Notificaciones
Campana en la barra superior con:
- Entregas de hoy y mañana (configurable).
- Entregas atrasadas.
- Pedidos entregados con saldo pendiente.
- Productos bajo el umbral.
- Pedidos con "Falta stock".

### 8.9 Botones de WhatsApp para el equipo (pedido por el dueño)
Cada botón abre WhatsApp (app o web) con el mensaje ya redactado, y la persona solo pulsa enviar. Usa enlaces `https://wa.me/<número>?text=...`, gratis, desde el número propio de quien envía. No hay envío automático ni costos. Si el destinatario no tiene teléfono registrado, se abre WhatsApp para que elija el contacto o grupo.
- **Entregas, en cada pedido:** "Enviar al repartidor". Va al repartidor asignado e incluye número de pedido, cliente, teléfono, dirección, ciudad, productos y cantidades, total, **saldo a cobrar**, fecha programada y observaciones.
- **Entregas, en cada grupo por ciudad:** "Enviar ruta". Manda a un repartidor elegido la lista de entregas pendientes de esa ciudad y fecha, con los mismos datos resumidos.
- **Inventario y notificaciones:** "Enviar lista de reposición". Incluye los productos con stock bajo o con "Falta stock" y la cantidad que falta para cubrir los pedidos. Va a un miembro del equipo elegido.
- **Panel:** "Compartir resumen del día". Incluye los pedidos del día, las entregas pendientes y los pagos por cobrar (sin ganancias), y va a un miembro o grupo elegido.
- Los textos de los mensajes son fijos en la Fase 2. Se pueden hacer editables más adelante.
- El repartidor ve el botón para avisar al vendedor ("Avisar problema en entrega"), con el pedido y el motivo ya escritos.

## 9. Roles y permisos (aplicados con Row Level Security en la base de datos)

| Sección | Administrador | Vendedor | Repartidor |
|---|---|---|---|
| Panel | Completo | Sin ganancias | — |
| Pedidos y pagos | Todo | Todo | — |
| Clientes | Todo | Todo | — |
| Entregas | Todo | Todo | Solo asignadas: ver y cambiar estado |
| Inventario | Todo, incluido el cierre semanal | Ver + reposición y merma | — |
| Ventas, gastos y reportes | Todo | — | — |
| Configuración, usuarios y respaldos | Todo | — | — |

## 10. Calidad y validación
- Validaciones en el formulario (zod) y repetidas en la base de datos: restricciones `CHECK`, `UNIQUE` y claves foráneas. Por ejemplo cantidades > 0, montos ≥ 0 salvo devoluciones, teléfono chileno válido y fecha de entrega ≥ fecha de pedido.
- Las funciones de stock y dinero tienen pruebas automáticas contra un PostgreSQL local:
  - Crear, editar y cancelar pedidos.
  - Entrega parcial y total, sin doble descuento.
  - Reposición, merma y cierre semanal.
  - Cálculo de las ganancias.
- Prueba de punta a punta del flujo principal en el navegador: crear cliente → pedido → pago parcial → entrega parcial → entrega final → ver las cifras en el panel.
- Sin datos de ejemplo en producción. Si se usan datos de prueba, viven solo en el entorno local.

## 11. Fases

**Fase 1, núcleo funcional:**
- Inicio de sesión y roles.
- Configuración de catálogos y productos.
- Clientes.
- Pedidos con varias líneas.
- Inventario con reservas, reposiciones, mermas, ajustes y cierre semanal.
- Entregas (parciales incluidas).
- Pagos.
- Gastos.
- Ventas y ganancias.
- Panel con indicadores.
- Guía de publicación.

**Fase 2:**
- Gráficos del panel.
- Reportes y exportación Excel/CSV.
- Comprobantes PDF.
- Respaldos (manual, automático y restauración).
- Notificaciones.
- Botones de WhatsApp para el equipo.
- Visor del historial de cambios.

## 12. Lo que queda a criterio del constructor
- Estructura de carpetas, librería de componentes y detalles visuales dentro de la paleta acordada.
- Cómo se asigna repartidor a un pedido (campo opcional en el pedido). Si un pedido no tiene repartidor, los repartidores lo ven en la lista del día. Es mi propuesta, modificable.
- Numeración de pedidos (correlativo simple).
- Formato exacto del PDF.
