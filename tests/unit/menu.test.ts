import { describe, it, expect } from 'vitest';
import { menuParaRol, rutaPermitida } from '@/lib/menu';

describe('menuParaRol', () => {
  it('admin', () => {
    expect(menuParaRol('admin').map((m) => m.label)).toEqual(['Panel', 'Pedidos', 'Clientes', 'Entregas', 'Inventario', 'Ventas y ganancias', 'Gastos', 'Reportes', 'Configuración']);
  });
  it('vendedor', () => {
    expect(menuParaRol('vendedor').map((m) => m.label)).toEqual(['Panel', 'Pedidos', 'Clientes', 'Entregas', 'Inventario']);
  });
  it('repartidor', () => {
    expect(menuParaRol('repartidor').map((m) => m.label)).toEqual(['Entregas']);
  });
  it('rutaPermitida', () => {
    expect(rutaPermitida('repartidor', '/entregas/12')).toBe(true);
    expect(rutaPermitida('repartidor', '/pedidos')).toBe(false);
    expect(rutaPermitida('vendedor', '/gastos')).toBe(false);
    expect(rutaPermitida('admin', '/configuracion')).toBe(true);
  });
});
