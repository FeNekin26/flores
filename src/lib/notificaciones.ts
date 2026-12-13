export type Notificacion = { tipo: string; cantidad: number };

const TEXTOS: Record<string, { uno: string; varios: string; href: string }> = {
  entregas_proximas: { uno: 'entrega para hoy y mañana', varios: 'entregas para hoy y mañana', href: '/entregas' },
  entregas_atrasadas: { uno: 'entrega atrasada', varios: 'entregas atrasadas', href: '/entregas' },
  saldo_pendiente: {
    uno: 'pedido entregado con saldo pendiente', varios: 'pedidos entregados con saldo pendiente',
    href: '/pedidos?pago=pendiente',
  },
  stock_bajo: { uno: 'producto con stock bajo', varios: 'productos con stock bajo', href: '/inventario' },
  falta_stock: { uno: 'pedido con falta de stock', varios: 'pedidos con falta de stock', href: '/pedidos?falta=1' },
};

export function textoNotificacion(n: Notificacion): { texto: string; href: string } {
  const t = TEXTOS[n.tipo];
  if (!t) return { texto: `${n.cantidad} avisos`, href: '/' };
  return { texto: `${n.cantidad} ${n.cantidad === 1 ? t.uno : t.varios}`, href: t.href };
}
