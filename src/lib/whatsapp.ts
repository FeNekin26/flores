import type { Entrega } from '@/components/EntregaCard';
import { formatCLP, normalizePhoneCL } from '@/lib/format';

export type Miembro = { id: string; nombre: string; rol: string; telefono: string };

/** Enlace wa.me: solo dígitos en el número; sin teléfono abre WhatsApp para elegir contacto. */
export function enlaceWa(telefono: string | null, texto: string): string {
  const crudo = telefono ?? '';
  const n = normalizePhoneCL(crudo);
  const digitos = (n ?? crudo).replace(/\D/g, '');
  return `https://wa.me/${digitos}?text=${encodeURIComponent(texto)}`;
}

export function msgPedidoRepartidor(e: Entrega): string {
  return [
    `Pedido N°${e.numero}`,
    `Cliente: ${e.cliente_nombre}`,
    `Teléfono: ${e.cliente_telefono}`,
    `Dirección: ${e.direccion}, ${e.ciudad}`,
    ...e.lineas.map((l) => `• ${l.producto} x${l.pendiente}`),
    `Fecha programada: ${e.fecha_entrega_programada}`,
    `Total: ${formatCLP(e.total)}`,
    `Saldo a cobrar: ${formatCLP(e.saldo)}`,
    ...(e.observaciones ? [`Observaciones: ${e.observaciones}`] : []),
  ].join('\n');
}

export function msgRuta(ciudad: string, fecha: string, es: Entrega[]): string {
  return [
    `Ruta ${ciudad} - ${fecha}`,
    ...es.map((e) => `#${e.numero} ${e.cliente_nombre} - ${e.direccion} - ${e.fecha_entrega_programada} - saldo ${formatCLP(e.saldo)}`),
  ].join('\n');
}

export function msgReposicion(items: { nombre: string; disponible: number; umbral: number }[]): string {
  return [
    'Lista de reposición',
    ...items.map((i) => `• ${i.nombre}: ${i.disponible < 0 ? `Falta para pedidos: ${-i.disponible}` : `Stock bajo: disponible ${i.disponible} (mínimo ${i.umbral})`}`),
  ].join('\n');
}

export function msgResumenDia(r: { pedidos_hoy: number; entregas_pendientes: number; pagos_pendientes: number }): string {
  return [
    'Resumen del día',
    `Pedidos de hoy: ${r.pedidos_hoy}`,
    `Entregas pendientes: ${r.entregas_pendientes}`,
    `Pagos pendientes: ${formatCLP(r.pagos_pendientes)}`,
  ].join('\n');
}

export function msgProblemaEntrega(e: Entrega, motivo: string): string {
  return [
    `Problema en entrega del pedido N°${e.numero}`,
    `Cliente: ${e.cliente_nombre}`,
    `Dirección: ${e.direccion}, ${e.ciudad}`,
    `Motivo: ${motivo}`,
  ].join('\n');
}
