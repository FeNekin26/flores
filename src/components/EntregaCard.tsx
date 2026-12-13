import { formatCLP } from '@/lib/format';
import { ESTADO_ENTREGA, ESTADO_PAGO } from '@/lib/pedido';
import { Badge } from '@/components/ui/Badge';
import { BotonWhatsapp } from '@/components/BotonWhatsapp';
import { msgPedidoRepartidor, msgProblemaEntrega, type Miembro } from '@/lib/whatsapp';
import { AsignarRepartidor, EntregaDialog, type LineaEntrega } from './EntregaDialog';

export type Entrega = {
  pedido_id: number; numero: number; cliente_nombre: string; cliente_telefono: string; ciudad: string; direccion: string;
  lineas: LineaEntrega[]; total: number; estado_pago: string; saldo: number; fecha_entrega_programada: string;
  observaciones: string | null; estado: string; estado_entrega: string; repartidor: string | null; repartidor_id: string | null; ultimo_motivo: string | null;
};
const tonoPago = (e: string) => ({ pagado: 'verde', parcial: 'ambar', pendiente: 'rojo', a_favor: 'azul', anulado: 'gris' } as const)[e as 'pagado'];

export function EntregaCard({ e, hoy, repartidores, equipo = [], rol }: { e: Entrega; hoy: string; repartidores: { id: string; nombre: string }[] | null; equipo?: Miembro[]; rol?: string }) {
  const abierta = e.estado !== 'entregado' && e.estado !== 'cancelado';
  const telRepartidor = e.repartidor_id ? equipo.find((m) => m.id === e.repartidor_id)?.telefono ?? null : null;
  return (
    <li className="space-y-3 rounded-xl border border-tierra/15 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">#{e.numero} {e.cliente_nombre}</p>
          <a href={`tel:${e.cliente_telefono}`} className="inline-flex min-h-11 items-center text-fucsia underline">{e.cliente_telefono}</a>
        </div>
        <b>{formatCLP(e.total)}</b>
      </div>
      <p className="text-sm">{e.direccion}</p>
      <ul className="text-sm">
        {e.lineas.map((l) => (
          <li key={l.linea_id}>{l.producto}: {l.pendiente > 0 ? `${l.pendiente} pendiente${l.pendiente === 1 ? '' : 's'} de ${l.cantidad}` : `${l.cantidad} entregadas`}</li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-1 text-sm">
        {e.estado === 'cancelado' ? <Badge tono="gris">Cancelado</Badge> : <Badge tono={e.estado === 'entregado' ? 'verde' : 'azul'}>{e.estado === 'entregado' ? 'Entregado' : ESTADO_ENTREGA[e.estado_entrega]}</Badge>}
        <Badge tono={tonoPago(e.estado_pago)}>{ESTADO_PAGO[e.estado_pago]}{e.estado_pago === 'parcial' || e.estado_pago === 'pendiente' ? ` (saldo ${formatCLP(e.saldo)})` : ''}</Badge>
        <span>Programada {e.fecha_entrega_programada}</span>
        {e.repartidor && <span>· {e.repartidor}</span>}
      </div>
      {e.observaciones && <p className="text-sm text-tinta/70">Obs.: {e.observaciones}</p>}
      {e.ultimo_motivo && <p className="text-sm text-amber-800">Último motivo: {e.ultimo_motivo}</p>}
      {abierta && repartidores && <AsignarRepartidor pedidoId={e.pedido_id} actual={e.repartidor_id} repartidores={repartidores} />}
      {abierta && (rol === 'admin' || rol === 'vendedor') && e.repartidor_id && (
        <BotonWhatsapp etiqueta="Enviar al repartidor" telefono={telRepartidor} texto={msgPedidoRepartidor(e)} />
      )}
      {abierta && rol === 'repartidor' && (
        <BotonWhatsapp etiqueta="Avisar problema en entrega" equipo={equipo.filter((m) => m.rol === 'admin' || m.rol === 'vendedor')} texto={msgProblemaEntrega(e, e.ultimo_motivo ?? '(escriba el motivo)')} />
      )}
      {abierta && <EntregaDialog pedidoId={e.pedido_id} lineas={e.lineas} repartidores={repartidores} actual={e.repartidor_id} enReparto={e.estado_entrega === 'en_reparto'} hoy={hoy} />}
    </li>
  );
}
