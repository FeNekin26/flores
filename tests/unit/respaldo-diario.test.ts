import { describe, expect, it } from 'vitest';
import { aBorrar, autorizado } from '@/app/api/respaldo-diario/logica';

describe('autorizado', () => {
  it('rechaza sin cabecera o sin secreto', () => {
    expect(autorizado(null, 'x')).toBe(false);
    expect(autorizado('Bearer x', undefined)).toBe(false);
    expect(autorizado('Bearer y', 'x')).toBe(false);
  });
  it('acepta la clave correcta', () => expect(autorizado('Bearer x', 'x')).toBe(true));
});

describe('aBorrar', () => {
  it('deja 30 diarios y borra los más antiguos, ignorando antes-de-restaurar', () => {
    const nombres = Array.from({ length: 32 }, (_, i) => `diario-2026-01-${String(i + 1).padStart(2, '0')}.json`);
    nombres.push('antes-de-restaurar-2025-01-01.json');
    expect(aBorrar(nombres)).toEqual(['diario-2026-01-01.json', 'diario-2026-01-02.json']);
  });
  it('no borra nada si no sobran', () => expect(aBorrar(['diario-2026-01-01.json'])).toEqual([]));
});
