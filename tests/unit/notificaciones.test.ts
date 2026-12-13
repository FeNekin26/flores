import { describe, expect, it } from 'vitest';
import { textoNotificacion } from '@/lib/notificaciones';

describe('textoNotificacion', () => {
  const casos: [string, string, string, string][] = [
    ['entregas_proximas', '3 entregas para hoy y mañana', '1 entrega para hoy y mañana', '/entregas'],
    ['entregas_atrasadas', '3 entregas atrasadas', '1 entrega atrasada', '/entregas'],
    ['saldo_pendiente', '3 pedidos entregados con saldo pendiente', '1 pedido entregado con saldo pendiente', '/pedidos?pago=pendiente'],
    ['stock_bajo', '3 productos con stock bajo', '1 producto con stock bajo', '/inventario'],
    ['falta_stock', '3 pedidos con falta de stock', '1 pedido con falta de stock', '/pedidos?falta=1'],
  ];
  it.each(casos)('%s', (tipo, plural, singular, href) => {
    expect(textoNotificacion({ tipo, cantidad: 3 })).toEqual({ texto: plural, href });
    expect(textoNotificacion({ tipo, cantidad: 1 })).toEqual({ texto: singular, href });
  });
});
