import { describe, expect, it } from 'vitest';
import type { Entrega } from '@/components/EntregaCard';
import { enlaceWa, msgPedidoRepartidor, msgProblemaEntrega, msgReposicion, msgResumenDia, msgRuta } from '@/lib/whatsapp';

const e: Entrega = {
  pedido_id: 1, numero: 12, cliente_nombre: 'Ana Pérez', cliente_telefono: '+56912345678', ciudad: 'Temuco', direccion: 'Calle 1 #23',
  lineas: [{ linea_id: 1, producto: 'Rosa Grande', cantidad: 2, entregada: 0, pendiente: 2 }], total: 10000, estado_pago: 'parcial', saldo: 4000,
  fecha_entrega_programada: '2026-12-14', observaciones: 'Timbre malo', estado: 'pendiente', estado_entrega: 'preparado', repartidor: null, repartidor_id: null, ultimo_motivo: null,
};

describe('enlaceWa', () => {
  it('solo dígitos y texto codificado', () => {
    expect(enlaceWa('+56912345678', 'a & b\n#1')).toBe('https://wa.me/56912345678?text=a%20%26%20b%0A%231');
  });
  it('sin teléfono abre WhatsApp para elegir', () => {
    expect(enlaceWa(null, 'x')).toBe('https://wa.me/?text=x');
    expect(enlaceWa('', 'x')).toBe('https://wa.me/?text=x');
  });
  it('completa 56 en números de 9 dígitos', () => {
    expect(enlaceWa('912345678', 'x').startsWith('https://wa.me/56912345678')).toBe(true);
  });
});

describe('mensajes', () => {
  it('pedido al repartidor', () => {
    const m = msgPedidoRepartidor(e);
    expect(m).toContain('Pedido N°12');
    expect(m).toContain('Saldo a cobrar: $4.000');
    expect(m).toContain('• Rosa Grande x2');
    expect(m).toContain('Timbre malo');
    expect(m).toContain('Fecha programada: 2026-12-14');
    expect(msgPedidoRepartidor({ ...e, observaciones: null })).not.toContain('Obs');
  });
  it('ruta', () => {
    const m = msgRuta('Temuco', '2026-12-14', [e]);
    expect(m).toContain('Temuco');
    expect(m).toContain('#12 Ana Pérez - Calle 1 #23 - 2026-12-14 - saldo $4.000');
  });
  it('reposición', () => {
    const m = msgReposicion([{ nombre: 'Rosa', disponible: -5, umbral: 3 }, { nombre: 'Lirio', disponible: 1, umbral: 3 }]);
    expect(m).toContain('Falta para pedidos: 5');
    expect(m).toContain('Stock bajo: disponible 1 (mínimo 3)');
  });
  it('resumen sin ganancias', () => {
    const m = msgResumenDia({ pedidos_hoy: 3, entregas_pendientes: 2, pagos_pendientes: 5000 });
    expect(m).toContain('$5.000');
    expect(m.toLowerCase()).not.toContain('ganancia');
  });
  it('problema en entrega', () => {
    expect(msgProblemaEntrega(e, 'No estaba')).toContain('No estaba');
  });
});
