# Gestión de Flores

Aplicación web para administrar un negocio de flores: clientes, pedidos con varias líneas, inventario (físico, reservado y disponible, con cierre semanal), entregas parciales, pagos, gastos, ventas y ganancias, y un panel de indicadores. Los usuarios tienen rol de administrador, vendedor o repartidor.

Esta guía explica, paso a paso, cómo publicarla con **Supabase** (base de datos y usuarios) y **Vercel** (el sitio web). Ambos tienen plan gratuito.

## 1. Crear el proyecto en Supabase

1. Cree una cuenta en <https://supabase.com> y pulse **New project**.
2. Elija un nombre, una contraseña para la base de datos (guárdela) y la región más cercana.
3. Espere a que termine de crearse.
4. En **Authentication → Sign In / Providers** (o **Settings**) desactive **Allow new users to sign up**. Así nadie puede registrarse por su cuenta: solo el administrador crea usuarios.
5. En **Project Settings → API** anote tres datos, que usará en el paso 4:
   - **Project URL**
   - **anon public key**
   - **service_role key** (es secreta: no la comparta ni la publique)

## 2. Aplicar las migraciones (crear las tablas)

Las migraciones están en la carpeta `supabase/migrations` (de `0001` a `0016`) y **deben aplicarse en ese orden**. Elija una de estas dos formas.

**Opción A, con la terminal** (en la carpeta del proyecto):

```bash
npx supabase login
npx supabase link --project-ref <ID-DEL-PROYECTO>
npx supabase db push
```

El ID del proyecto aparece en la URL de Supabase (`https://<ID>.supabase.co`). Le pedirá la contraseña de la base de datos del paso 1.

**Opción B, sin terminal (instalación nueva):** abra **SQL Editor** en Supabase y, uno por uno y en orden (`0001_…`, `0002_…`, hasta `0016_…`), pegue el contenido de cada archivo y pulse **Run**. No se salte ninguno.

### Actualizar una instalación existente

Si la base de datos ya está funcionando con la aplicación, **no** vuelva a ejecutar `0001`–`0011`: solo faltan las migraciones nuevas **0012 a 0016**.

1. Aplíquelas con `npx supabase db push` (aplica solo las pendientes) o, en **SQL Editor**, pegue y ejecute únicamente `0012_…` a `0016_…`, en ese orden.
2. En Vercel, **Settings → Environment Variables**, agregue `CRON_SECRET` en **Production** (un texto largo al azar que usted inventa).
3. Vuelva a desplegar (**Redeploy**): las variables nuevas solo llegan a los despliegues nuevos.

## 3. Crear el primer administrador

1. En Supabase, vaya a **Authentication → Users → Add user → Create new user**. Escriba el correo y una contraseña, y marque **Auto Confirm User**.
2. Abra **SQL Editor** y ejecute esta consulta, cambiando el correo y el nombre:

```sql
insert into public.perfiles (id, nombre, rol)
select id, 'Nombre del administrador', 'admin'
from auth.users
where email = 'correo@ejemplo.cl';
```

## 4. Publicar en Vercel

1. Suba este repositorio a GitHub (si aún no está).
2. Cree una cuenta en <https://vercel.com>, pulse **Add New → Project** e importe el repositorio.
3. Antes de desplegar, en **Environment Variables** agregue estas cuatro variables (las tres primeras con los datos del paso 1; `CRON_SECRET` la inventa usted):

| Variable | Valor |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key (secreta, solo la usa el servidor) |
| `CRON_SECRET` | un texto largo al azar (secreta); Vercel lo usa para autorizar el respaldo diario automático |

4. Pulse **Deploy**. Al terminar, Vercel le entrega la dirección del sitio.

**Respaldo diario:** cada día a las 08:00 UTC Vercel llama a `/api/respaldo-diario` (configurado en `vercel.json`) y el respaldo queda en Supabase Storage, bucket `respaldos` (privado; de los respaldos diarios `diario-*` se conservan los últimos 30; los `antes-de-restaurar-*` no se borran). Se ven y descargan en **Configuración → Respaldos**.

## 5. Primer uso

1. Entre al sitio con el correo y la contraseña del administrador.
2. En **Configuración** cargue, en este orden: tipos de flor, tamaños, ciudades y productos (use "Crear todas las combinaciones faltantes" y luego ponga costo y precio a cada uno), y los datos de la empresa y métodos de pago.
3. En la pestaña **Usuarios** cree a los vendedores y repartidores.
4. En **Inventario**, el administrador registra el **Stock inicial** de cada producto.
5. Para cargar clientes de una vez, entre a **Clientes → Importar contactos**. Exporte los contactos del teléfono: en Android, Contactos → Exportar (archivo `.vcf`); en iPhone, icloud.com → Contactos → Exportar vCard; en Google, contacts.google.com → Exportar → CSV de Google. Suba el archivo, elija la ciudad y revise el resumen antes de importar. Los teléfonos que ya existen no se modifican.

## Aviso importante: plan gratuito de Supabase

El plan gratuito **pausa el proyecto después de 7 días sin actividad**. Si el sitio deja de cargar datos, entre a Supabase y pulse **Restore project**. Para evitarlo, use la aplicación al menos una vez a la semana o contrate un plan de pago.

## Desarrollo local (para quien programa)

Requiere Node 22 y Docker.

```bash
npm install
dockerd > /tmp/dockerd.log 2>&1 &   # solo si el servicio de Docker no está activo
npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta
```

`supabase start` muestra las claves locales; póngalas en `.env.local` con las cuatro variables de arriba (`CRON_SECRET` es opcional en local; la URL local es `http://127.0.0.1:54321`).

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo en <http://localhost:3000> |
| `npm run build` | Compila para producción |
| `npm run lint` | Revisa el código |
| `npm run test:unit` | Pruebas unitarias |
| `npm run test:db` | Pruebas de la base de datos (PostgreSQL local, ver `scripts/db-test-up.sh`) |
| `npm run test:e2e` | Prueba de punta a punta con Playwright; necesita Supabase local en marcha y se omite si no responde |

Para el e2e (y para entrar a mano) cree un administrador local con contraseña `clave1234`: `admin@test.cl`. Con la clave de servicio de `.env.local`:

```bash
curl -s -X POST http://127.0.0.1:54321/auth/v1/admin/users -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" -H 'Content-Type: application/json' \
  -d '{"email":"admin@test.cl","password":"clave1234","email_confirm":true}'
docker exec supabase_db_flores psql -U postgres -c "insert into perfiles (id, nombre, rol) select id, 'Ana Admin', 'admin' from auth.users where email = 'admin@test.cl'"
```

Si agrega una migración, aplíquela con `npx supabase migration up` (o `npx supabase db reset` para rehacer la base local).
