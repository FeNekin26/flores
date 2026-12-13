import Link from 'next/link';
import { createClient, getSesion } from '@/lib/supabase/server';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { createAdminClient } from '@/lib/supabase/admin';
import { BUCKET } from '@/lib/respaldo-storage';
import { RestaurarForm } from './RestaurarForm';
import * as a from './actions';

const TABS = [
  ['tipos', 'Tipos de flor'], ['tamanos', 'Tamaños'], ['productos', 'Productos'],
  ['ciudades', 'Ciudades'], ['usuarios', 'Usuarios'], ['empresa', 'Empresa y pagos'], ['respaldos', 'Respaldos'],
] as const;

const sel = 'mt-1 block min-h-11 w-full rounded-lg border border-tierra/30 bg-white px-3 py-2 text-base';
const Activo = ({ v }: { v: boolean }) => (
  <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="activo" defaultChecked={v} className="size-5" />Activo</label>
);

type Cat = { id: number; nombre: string; orden?: number; activo: boolean };

async function Catalogo({ tabla, titulo }: { tabla: 'tipos_flor' | 'tamanos_flor' | 'ciudades'; titulo: string }) {
  const supabase = await createClient();
  const conOrden = tabla !== 'ciudades';
  const { data } = await supabase.from(tabla).select('*').order(conOrden ? 'orden' : 'nombre');
  return (
    <div className="space-y-3">
      <Card>
        <form action={a.crearCatalogo.bind(null, tabla)} className="flex flex-wrap items-end gap-3">
          <Input label={`Nuevo (${titulo})`} name="nombre" required />
          {conOrden && <Input label="Orden" name="orden" type="number" defaultValue={0} />}
          <Button>Agregar</Button>
        </form>
      </Card>
      {(data as Cat[] | null)?.map((c) => (
        <Card key={c.id} className="flex flex-wrap items-end gap-3">
          <form action={a.actualizarCatalogo.bind(null, tabla, c.id)} className="flex flex-wrap items-end gap-3">
            <Input label="Nombre" name="nombre" defaultValue={c.nombre} required />
            {conOrden && <Input label="Orden" name="orden" type="number" defaultValue={c.orden} />}
            <Activo v={c.activo} />
            <Button>Guardar</Button>
          </form>
          <form action={a.eliminarCatalogo.bind(null, tabla, c.id)}>
            <button className="min-h-11 px-2 text-sm text-red-700 underline">Eliminar</button>
          </form>
        </Card>
      ))}
    </div>
  );
}

async function Productos() {
  const supabase = await createClient();
  const { data } = await supabase.from('v_productos').select('*').order('tipo').order('tamano');
  return (
    <div className="space-y-3">
      <form action={a.crearCombinaciones}><Button>Crear todas las combinaciones faltantes</Button></form>
      {data?.map((p) => (
        <Card key={p.id}>
          <form action={a.actualizarProducto.bind(null, p.id)} className="flex flex-wrap items-end gap-3">
            <p className="w-full font-medium">{p.nombre} <span className="text-sm font-normal text-fucsia">(stock físico {p.stock_fisico})</span></p>
            <Input label="Costo" name="costo_adquisicion" type="number" min={0} defaultValue={p.costo_adquisicion} required />
            <Input label="Precio" name="precio_venta" type="number" min={0} defaultValue={p.precio_venta} required />
            <Input label="Umbral stock bajo" name="umbral_stock_bajo" type="number" min={0} defaultValue={p.umbral_stock_bajo} />
            <Activo v={p.activo} />
            <Button>Guardar</Button>
          </form>
        </Card>
      ))}
    </div>
  );
}

async function Usuarios({ yo }: { yo: string }) {
  const supabase = await createClient();
  const { data } = await supabase.from('perfiles').select('*').order('nombre');
  return (
    <div className="space-y-3">
      <Card>
        <form action={a.crearUsuarioForm} className="grid gap-3 sm:grid-cols-2">
          <Input label="Nombre" name="nombre" required />
          <Input label="Correo" name="email" type="email" required />
          <Input label="Contraseña (mín. 8)" name="password" type="password" minLength={8} required />
          <Input label="Teléfono (opcional)" name="telefono" />
          <label className="block text-sm font-medium">Rol
            <select name="rol" className={sel} defaultValue="vendedor">
              <option value="vendedor">Vendedor</option><option value="repartidor">Repartidor</option><option value="admin">Administrador</option>
            </select>
          </label>
          <div className="flex items-end"><Button>Crear usuario</Button></div>
        </form>
      </Card>
      {data?.map((u) => (
        <Card key={u.id}>
          <form action={a.actualizarUsuarioForm.bind(null, u.id)} className="flex flex-wrap items-end gap-3">
            <p className="w-full font-medium">{u.nombre}{u.id === yo && ' (usted)'}</p>
            <label className="block text-sm font-medium">Rol
              <select name="rol" className={sel} defaultValue={u.rol}>
                <option value="vendedor">Vendedor</option><option value="repartidor">Repartidor</option><option value="admin">Administrador</option>
              </select>
            </label>
            <Input label="Teléfono" name="telefono" defaultValue={u.telefono ?? ''} />
            <Activo v={u.activo} />
            <Button>Guardar</Button>
          </form>
        </Card>
      ))}
    </div>
  );
}

async function Empresa() {
  const supabase = await createClient();
  const { data: c } = await supabase.from('configuracion').select('*').eq('id', 1).single();
  return (
    <Card>
      <form action={a.guardarEmpresa} className="grid gap-3 sm:grid-cols-2">
        <Input label="Nombre de la empresa" name="nombre_empresa" defaultValue={c?.nombre_empresa ?? ''} />
        <Input label="RUT" name="rut" defaultValue={c?.rut ?? ''} />
        <Input label="Dirección" name="direccion" defaultValue={c?.direccion ?? ''} />
        <Input label="Teléfono" name="telefono" defaultValue={c?.telefono ?? ''} />
        <Input label="Días de alerta de entrega" name="dias_alerta_entrega" type="number" min={0} defaultValue={c?.dias_alerta_entrega ?? 1} />
        <Input label="Métodos de pago (separados por coma)" name="metodos_pago" defaultValue={(c?.metodos_pago ?? []).join(', ')} />
        <div><Button>Guardar</Button></div>
      </form>
    </Card>
  );
}

async function Respaldos() {
  const storage = createAdminClient().storage.from(BUCKET);
  const { data } = await storage.list('', { limit: 1000, sortBy: { column: 'name', order: 'desc' } });
  const archivos = await Promise.all((data ?? []).filter((o) => o.name.endsWith('.json')).map(async (o) => ({
    nombre: o.name,
    fecha: o.created_at ? new Date(o.created_at).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) : '',
    kb: Math.max(1, Math.round(((o.metadata as { size?: number } | null)?.size ?? 0) / 1024)),
    url: (await storage.createSignedUrl(o.name, 3600)).data?.signedUrl,
  })));
  return (
    <div className="space-y-4">
      <Card className="space-y-2">
        <p className="text-sm">Descargue una copia de todos los datos en un archivo JSON.</p>
        <a href="/configuracion/respaldo" className="inline-flex min-h-11 items-center rounded-lg bg-fucsia px-4 py-2 font-medium text-white">Descargar respaldo</a>
      </Card>
      <Card className="space-y-2">
        <h2 className="font-semibold">Respaldos guardados</h2>
        {archivos.length === 0 && <p className="text-sm text-tierra">Aún no hay respaldos guardados.</p>}
        {archivos.map((f) => (
          <div key={f.nombre} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{f.nombre} <span className="text-tierra">({f.fecha}, {f.kb} KB)</span></span>
            {f.url && <a href={f.url} className="min-h-11 py-2 text-fucsia underline">Descargar</a>}
          </div>
        ))}
      </Card>
      <Card><h2 className="mb-2 font-semibold">Restaurar</h2><RestaurarForm /></Card>
    </div>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; error?: string; ok?: string }> }) {
  const { tab: t, error, ok } = await searchParams;
  const tab = TABS.some(([k]) => k === t) ? t! : 'tipos';
  const s = await getSesion();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Configuración</h1>
      <nav className="flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/configuracion?tab=${k}`}
            className={`min-h-11 rounded-lg px-3 py-2 text-sm font-medium ${k === tab ? 'bg-fucsia text-white' : 'bg-rosa text-fucsia'}`}>{label}</Link>
        ))}
      </nav>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {ok && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">Respaldo restaurado correctamente.</p>}
      {tab === 'tipos' && <Catalogo tabla="tipos_flor" titulo="tipo de flor" />}
      {tab === 'tamanos' && <Catalogo tabla="tamanos_flor" titulo="tamaño" />}
      {tab === 'productos' && <Productos />}
      {tab === 'ciudades' && <Catalogo tabla="ciudades" titulo="ciudad" />}
      {tab === 'usuarios' && <Usuarios yo={s?.userId ?? ''} />}
      {tab === 'empresa' && <Empresa />}
      {tab === 'respaldos' && s?.rol === 'admin' && <Respaldos />}
    </div>
  );
}
