import { describe, it, expect } from 'vitest';
import { rangoPeriodo, sumarDias, fechaValida } from '@/lib/periodos';

describe('rangoPeriodo', () => {
  it('día', () => expect(rangoPeriodo('dia', '2026-12-12')).toEqual({ desde: '2026-12-12', hasta: '2026-12-12' }));
  it('semana de lunes a domingo', () => {
    expect(rangoPeriodo('semana', '2026-12-12')).toEqual({ desde: '2026-12-07', hasta: '2026-12-13' });
    expect(rangoPeriodo('semana', '2026-12-13')).toEqual({ desde: '2026-12-07', hasta: '2026-12-13' });
    expect(rangoPeriodo('semana', '2026-12-07')).toEqual({ desde: '2026-12-07', hasta: '2026-12-13' });
  });
  it('mes', () => {
    expect(rangoPeriodo('mes', '2026-02-10')).toEqual({ desde: '2026-02-01', hasta: '2026-02-28' });
    expect(rangoPeriodo('mes', '2028-02-10')).toEqual({ desde: '2028-02-01', hasta: '2028-02-29' });
  });
  it('año', () => expect(rangoPeriodo('anio', '2026-12-12')).toEqual({ desde: '2026-01-01', hasta: '2026-12-31' }));
});

describe('sumarDias / fechaValida', () => {
  it('suma cruzando mes y año', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('valida fechas reales', () => {
    expect(fechaValida('2026-02-28')).toBe(true);
    expect(fechaValida('2026-02-30')).toBe(false);
    expect(fechaValida('2026-2-3')).toBe(false);
    expect(fechaValida(undefined)).toBe(false);
  });
});
