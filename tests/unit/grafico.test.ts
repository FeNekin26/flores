import { describe, expect, it } from 'vitest';
import { escala } from '@/components/GraficoBarras';

describe('escala', () => {
  it('casos', () => {
    expect(escala([])).toEqual({ min: 0, max: 1 });
    expect(escala([0, 0])).toEqual({ min: 0, max: 1 });
    expect(escala([5, 10])).toEqual({ min: 0, max: 10 });
    expect(escala([-3, 10])).toEqual({ min: -3, max: 10 });
    expect(escala([-3, -5])).toEqual({ min: -5, max: 0 });
  });
});
