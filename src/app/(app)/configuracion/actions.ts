'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient, getSesion, type Resultado } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { mensajeError } from '@/lib/errores';
import { catalogoSchema, productoSchema, usuarioSchema } from '@/lib/schemas';
import { normalizePhoneCL } from '@/lib/format';

const TABLAS = ['tipos_flor', 'tamanos_flor', 'ciudades'] as const;
type Tabla = (typeof TABLAS)[number];
const TAB: Record<Tabla, string> = { tipos_flor: 'tipos', tamanos_flor: 'tamanos', ciudades: 'ciudades' };
const ERR = 'Ocurrió un error, intente nuevamente';

async function admin() {
  const s = await getSesion();
  if (s?.rol !== 'admin') throw new Error('No autorizado');
  return s;
}

/** Vuelve a la pestaña mostrando el error (si lo hay). */
function volver(tab: string, error?: string): never {
  revalidatePath('/configuracion');
  redirect(`/configuracion?tab=${tab}${error ? `&error=${encodeURIComponent(error)}` : ''}`);
}

const primerError = (e: { issues: { message: string }[] }) => e.issues[0].message;
const texto = (f: FormData, k: string) => String(f.get(k) ?? '');

// ───────── tipos, tamaños y ciudades ─────────
export async function crearCatalogo(tabla: Tabla, f: FormData) {
  await admin();
  const p = catalogoSchema.safeParse({ nombre: texto(f, 'nombre') });
  if (!p.success || !TABLAS.includes(tabla)) volver(TAB[tabla], p.success ? ERR : primerError(p.error));
  const { error } = await (await createClient()).from(tabla).insert((tabla === 'ciudades' ? p.data : { ...p.data, orden: Number(texto(f, 'orden')) || 0 }) as { nombre: string });
  volver(TAB[tabla], error ? mensajeError(error) : undefined);
}

export async function actualizarCatalogo(tabla: Tabla, id: number, f: FormData) {
  await admin();
  const p = catalogoSchema.safeParse({ nombre: texto(f, 'nombre') });
  if (!p.success || !TABLAS.includes(tabla)) volver(TAB[tabla], p.success ? ERR : primerError(p.error));
  const cambios = tabla === 'ciudades' ? { ...p.data } : { ...p.data, orden: Number(texto(f, 'orden')) || 0 };
  const { error } = await (await createClient()).from(tabla).update({ ...cambios, activo: f.get('activo') === 'on' }).eq('id', id);
  volver(TAB[tabla], error ? mensajeError(error) : undefined);
}

export async function eliminarCatalogo(tabla: Tabla, id: number) {
  await admin();
  if (!TABLAS.includes(tabla)) volver('tipos', ERR);
  const { error } = await (await createClient()).from(tabla).delete().eq('id', id);
  volver(TAB[tabla], error ? mensajeError(error) : undefined);
}

// ───────── productos ─────────
export async function actualizarProducto(id: number, f: FormData) {
  await admin();
  const p = productoSchema.safeParse({
    costo_adquisicion: texto(f, 'costo_adquisicion'),
    precio_venta: texto(f, 'precio_venta'),
    umbral_stock_bajo: texto(f, 'umbral_stock_bajo'),
  });
  if (!p.success) volver('productos', primerError(p.error));
  const { error } = await (await createClient()).from('productos').update({ ...p.data, activo: f.get('activo') === 'on' }).eq('id', id);
  volver('productos', error ? mensajeError(error) : undefined);
}

export async function crearCombinaciones() {
  await admin();
  const supabase = await createClient();
  const [tipos, tamanos, prods] = await Promise.all([
    supabase.from('tipos_flor').select('id').eq('activo', true),
    supabase.from('tamanos_flor').select('id').eq('activo', true),
    supabase.from('productos').select('tipo_id, tamano_id'),
  ]);
  const fallo = tipos.error ?? tamanos.error ?? prods.error;
  if (fallo) volver('productos', mensajeError(fallo));
  const existen = new Set(prods.data!.map((p) => `${p.tipo_id}-${p.tamano_id}`));
  const nuevos = tipos.data!.flatMap((t) => tamanos.data!.map((z) => ({ tipo_id: t.id, tamano_id: z.id })))
    .filter((c) => !existen.has(`${c.tipo_id}-${c.tamano_id}`))
    .map((c) => ({ ...c, costo_adquisicion: 0, precio_venta: 0, umbral_stock_bajo: 10 }));
  if (nuevos.length) {
    const { error } = await supabase.from('productos').insert(nuevos);
    if (error) volver('productos', mensajeError(error));
  }
  volver('productos');
}

// ───────── usuarios ─────────
export async function crearUsuario(datos: { email: string; password: string; nombre: string; rol: string; telefono?: string }): Promise<Resultado<{ id: string }>> {
  await admin();
  const p = usuarioSchema.safeParse(datos);
  if (!p.success) return { ok: false, error: primerError(p.error) };
  const adminClient = createAdminClient();
  const { data, error } = await adminClient.auth.admin.createUser({ email: p.data.email, password: p.data.password, email_confirm: true });
  if (error || !data.user) {
    return { ok: false, error: error?.message.toLowerCase().includes('already') ? 'Ya existe un usuario con ese correo' : ERR };
  }
  const { error: e2 } = await adminClient.from('perfiles').insert({ id: data.user.id, nombre: p.data.nombre, rol: p.data.rol, telefono: p.data.telefono ?? null });
  if (e2) {
    await adminClient.auth.admin.deleteUser(data.user.id);
    return { ok: false, error: mensajeError(e2) };
  }
  return { ok: true, data: { id: data.user.id } };
}

export async function actualizarUsuario(id: string, c: { rol?: string; activo?: boolean; telefono?: string }): Promise<Resultado<null>> {
  const s = await admin();
  if (id === s.userId && (c.activo === false || (c.rol && c.rol !== 'admin'))) {
    return { ok: false, error: 'No puede desactivarse ni quitarse el rol de administrador a sí mismo' };
  }
  const cambios: Record<string, unknown> = {};
  if (c.rol) cambios.rol = c.rol;
  if (c.activo !== undefined) cambios.activo = c.activo;
  if (c.telefono !== undefined) {
    const t = c.telefono.trim() === '' ? null : normalizePhoneCL(c.telefono);
    if (c.telefono.trim() !== '' && !t) return { ok: false, error: 'Teléfono inválido' };
    cambios.telefono = t;
  }
  const { error } = await (await createClient()).from('perfiles').update(cambios).eq('id', id);
  return error ? { ok: false, error: mensajeError(error) } : { ok: true, data: null };
}

export async function crearUsuarioForm(f: FormData) {
  const r = await crearUsuario({ email: texto(f, 'email'), password: texto(f, 'password'), nombre: texto(f, 'nombre'), rol: texto(f, 'rol'), telefono: texto(f, 'telefono') });
  volver('usuarios', r.ok ? undefined : r.error);
}

export async function actualizarUsuarioForm(id: string, f: FormData) {
  const r = await actualizarUsuario(id, { rol: texto(f, 'rol'), activo: f.get('activo') === 'on', telefono: texto(f, 'telefono') });
  volver('usuarios', r.ok ? undefined : r.error);
}

// ───────── empresa ─────────
export async function guardarEmpresa(f: FormData) {
  await admin();
  const metodos = texto(f, 'metodos_pago').split(',').map((m) => m.trim()).filter(Boolean);
  const dias = Number(texto(f, 'dias_alerta_entrega'));
  if (!metodos.length) volver('empresa', 'Ingrese al menos un método de pago');
  if (!Number.isInteger(dias) || dias < 0) volver('empresa', 'Los días de alerta deben ser un número entero, 0 o más');
  const { error } = await (await createClient()).from('configuracion').update({
    nombre_empresa: texto(f, 'nombre_empresa') || null,
    rut: texto(f, 'rut') || null,
    direccion: texto(f, 'direccion') || null,
    telefono: texto(f, 'telefono') || null,
    dias_alerta_entrega: dias,
    metodos_pago: metodos,
  }).eq('id', 1);
  volver('empresa', error ? mensajeError(error) : undefined);
}
