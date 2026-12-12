'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ClienteForm } from '@/components/ClienteForm';
import { buscarClientePorTelefono, crearPedido, editarPedido, type ClienteEncontrado } from '@/app/(app)/pedidos/actions';
import { formatCLP } from '@/lib/format';
import { calcularTotal } from '@/lib/pedido';

export type ProductoStock = { producto_id: number; nombre: string; disponible: number; precio: number };
type Linea = { id?: number; producto_id: string; cantidad: string; precio_unitario: string; original: number; entregada: number };
export type PedidoEditable = {
  id: number; cliente: { id: number; nombre: string; telefono: string }; ciudad_id: number | null; direccion_entrega: string;
  fecha_entrega_programada: string; observaciones: string | null;
  lineas: { id: number; producto_id: number; cantidad: number; cantidad_entregada: number; precio_unitario: number }[];
};

const caja = 'mt-1 block min-h-11 w-full rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base';

export function PedidoForm({ ciudades, productos, metodos, hoy, pedido }: {
  ciudades: { id: number; nombre: string }[];
  productos: ProductoStock[];
  metodos: string[];
  hoy: string;
  pedido?: PedidoEditable;
}) {
  const router = useRouter();
  const [solicitudId] = useState(() => crypto.randomUUID());
  const [guardando, empezar] = useTransition();
  const [listo, setListo] = useState(false);
  const [error, setError] = useState('');

  const [telefono, setTelefono] = useState(pedido?.cliente.telefono ?? '');
  const [cliente, setCliente] = useState<ClienteEncontrado | null>(pedido ? { ...pedido.cliente, ciudad_id: pedido.ciudad_id, direccion: pedido.direccion_entrega } : null);
  const [crearCli, setCrearCli] = useState(false);
  const [aviso, setAviso] = useState('');
  const [ciudadId, setCiudadId] = useState(String(pedido?.ciudad_id ?? ''));
  const [direccion, setDireccion] = useState(pedido?.direccion_entrega ?? '');
  const [fecha, setFecha] = useState(pedido?.fecha_entrega_programada ?? hoy);
  const [observaciones, setObservaciones] = useState(pedido?.observaciones ?? '');
  const [pago, setPago] = useState('');
  const [metodo, setMetodo] = useState(metodos[0] ?? '');
  const [lineas, setLineas] = useState<Linea[]>(
    pedido?.lineas.map((l) => ({ id: l.id, producto_id: String(l.producto_id), cantidad: String(l.cantidad), precio_unitario: String(l.precio_unitario), original: l.cantidad, entregada: l.cantidad_entregada }))
      ?? [{ producto_id: '', cantidad: '1', precio_unitario: '', original: 0, entregada: 0 }],
  );

  async function buscar(tel: string) {
    setAviso('');
    if (!tel.trim()) return;
    const r = await buscarClientePorTelefono(tel);
    if (!r.ok) { setAviso(r.error); setCliente(null); setCrearCli(false); return; }
    setCliente(r.cliente);
    setCrearCli(!r.cliente);
    if (r.cliente) {
      setTelefono(r.cliente.telefono);
      setCiudadId(String(r.cliente.ciudad_id ?? ''));
      setDireccion(r.cliente.direccion ?? '');
    }
  }

  const cambiar = (i: number, c: Partial<Linea>) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, ...c } : l)));
  const elegirProducto = (i: number, id: string) =>
    cambiar(i, { producto_id: id, precio_unitario: String(productos.find((p) => String(p.producto_id) === id)?.precio ?? '') });

  // Disponible tras este pedido: lo que ya reserva el pedido (original) se devuelve, lo nuevo se descuenta.
  const restante = (productoId: string) => {
    const p = productos.find((x) => String(x.producto_id) === productoId);
    if (!p) return null;
    const delta = lineas.filter((l) => l.producto_id === productoId).reduce((t, l) => t + (Number(l.cantidad) || 0) - l.original, 0);
    return { p, disp: p.disponible - delta, delta };
  };

  const total = calcularTotal(lineas.map((l) => ({ cantidad: Number(l.cantidad) || 0, precio_unitario: Number(l.precio_unitario) || 0 })));

  function guardar() {
    setError('');
    const faltan = [...new Set(lineas.map((l) => l.producto_id))].map(restante).filter((r) => r && r.delta > 0 && r.disp < 0);
    if (faltan.length && !confirm(`Falta stock de ${faltan.map((r) => r!.p.nombre).join(', ')}. ¿Guardar igual?`)) return;
    const base = {
      cliente_id: cliente?.id, telefono: cliente?.telefono, ciudad_id: ciudadId, direccion_entrega: direccion,
      fecha_entrega_programada: fecha, observaciones,
      lineas: lineas.map(({ id, producto_id, cantidad, precio_unitario }) => ({ id, producto_id, cantidad, precio_unitario })),
    };
    empezar(async () => {
      const r = pedido
        ? { ...(await editarPedido(pedido.id, base)), id: pedido.id }
        : await crearPedido({ ...base, metodo_pago: metodo, pago_inicial: { monto: pago, metodo } }, solicitudId);
      if (!r.ok) { setError(r.error); return; }
      setListo(true);
      router.push(`/pedidos/${r.id}`);
    });
  }

  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-xl border border-[#2f6b4f]/15 bg-white p-4">
        {pedido ? (
          <p className="font-medium">{pedido.cliente.nombre} <span className="text-sm font-normal text-[#1f2a24]/70">{pedido.cliente.telefono}</span></p>
        ) : (
          <>
            <Input label="Teléfono del cliente" type="tel" inputMode="tel" placeholder="9 1234 5678" autoFocus value={telefono}
              onChange={(e) => { setTelefono(e.target.value); setCliente(null); setCrearCli(false); }}
              onBlur={() => !cliente && buscar(telefono)} />
            {aviso && <p role="alert" className="text-sm text-red-700">{aviso}</p>}
            {cliente && <p role="status" className="text-sm text-[#2f6b4f]">Cliente: <b>{cliente.nombre}</b></p>}
            {crearCli && (
              <div className="rounded-lg bg-[#e8f3ec] p-3">
                <p className="mb-2 text-sm font-medium">Cliente nuevo</p>
                <ClienteForm ciudades={ciudades} telefonoInicial={telefono} onSaved={() => buscar(telefono)} />
              </div>
            )}
          </>
        )}
      </section>

      <form onSubmit={(e) => { e.preventDefault(); guardar(); }} className="space-y-4">
      <section className="space-y-3 rounded-xl border border-[#2f6b4f]/15 bg-white p-4">
        <label className="block text-sm font-medium">Ciudad
          <select value={ciudadId} onChange={(e) => setCiudadId(e.target.value)} required className={caja}>
            <option value="" disabled>Seleccione…</option>
            {ciudades.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </label>
        <Input label="Dirección de entrega" value={direccion} onChange={(e) => setDireccion(e.target.value)} required />
        <Input label="Fecha de entrega" type="date" value={fecha} min={pedido ? undefined : hoy} onChange={(e) => setFecha(e.target.value)} required />
      </section>

      <section className="space-y-3 rounded-xl border border-[#2f6b4f]/15 bg-white p-4">
        <h2 className="font-semibold">Productos</h2>
        {lineas.map((l, i) => {
          const r = restante(l.producto_id);
          return (
            <div key={l.id ?? i} className="space-y-2 rounded-lg border border-[#2f6b4f]/15 p-3">
              <select aria-label="Producto" value={l.producto_id} onChange={(e) => elegirProducto(i, e.target.value)} required disabled={!!l.id} className={caja}>
                <option value="" disabled>Tipo y tamaño…</option>
                {productos.map((p) => <option key={p.producto_id} value={p.producto_id}>{p.nombre}</option>)}
              </select>
              <div className="flex gap-2">
                <label className="block flex-1 text-sm font-medium">Cantidad
                  <input type="number" inputMode="numeric" min={Math.max(1, l.entregada)} value={l.cantidad} onChange={(e) => cambiar(i, { cantidad: e.target.value })} required className={caja} />
                </label>
                <label className="block flex-1 text-sm font-medium">Precio
                  <input type="number" inputMode="numeric" min={0} value={l.precio_unitario} onChange={(e) => cambiar(i, { precio_unitario: e.target.value })} required className={caja} />
                </label>
              </div>
              <div className="flex items-center justify-between text-sm">
                {r ? <span className={r.disp < 0 ? 'font-medium text-red-700' : 'text-[#1f2a24]/70'}>Disponible: {r.disp}</span> : <span />}
                {lineas.length > 1 && l.entregada === 0 && (
                  <button type="button" className="min-h-11 px-2 text-red-700 underline" onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))}>Quitar</button>
                )}
              </div>
            </div>
          );
        })}
        <button type="button" className="min-h-11 rounded-lg border border-[#2f6b4f] px-3 font-medium text-[#2f6b4f]"
          onClick={() => setLineas((ls) => [...ls, { producto_id: '', cantidad: '1', precio_unitario: '', original: 0, entregada: 0 }])}>
          Agregar otro producto
        </button>
        <p className="text-right text-lg font-semibold">Total: {formatCLP(total)}</p>
      </section>

      <section className="space-y-3 rounded-xl border border-[#2f6b4f]/15 bg-white p-4">
        {!pedido && (
          <div className="flex gap-2">
            <Input label="Pago inicial (opcional)" type="number" inputMode="numeric" min={0} max={total} value={pago} onChange={(e) => setPago(e.target.value)} />
            <label className="block text-sm font-medium">Método
              <select value={metodo} onChange={(e) => setMetodo(e.target.value)} className={caja}>
                {metodos.map((m) => <option key={m}>{m}</option>)}
              </select>
            </label>
          </div>
        )}
        <Input label="Observaciones" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
      </section>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <Button disabled={guardando || listo || !cliente} className="w-full">{pedido ? 'Guardar cambios' : 'Guardar pedido'}</Button>
      </form>
    </div>
  );
}
