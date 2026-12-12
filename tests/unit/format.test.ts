import { describe, it, expect } from 'vitest';
import { formatCLP, normalizePhoneCL, hoySantiago } from '@/lib/format';

describe('formatCLP', () => {
  it('formatea montos', () => {
    expect(formatCLP(12500)).toBe('$12.500');
    expect(formatCLP(0)).toBe('$0');
    expect(formatCLP(-3000)).toBe('-$3.000');
    expect(formatCLP(1234567)).toBe('$1.234.567');
  });
});

describe('normalizePhoneCL', () => {
  it('normaliza formatos variados', () => {
    expect(normalizePhoneCL('9 1234 5678')).toBe('+56912345678');
    expect(normalizePhoneCL('+56 9 1234-5678')).toBe('+56912345678');
    expect(normalizePhoneCL('912345678')).toBe('+56912345678');
    expect(normalizePhoneCL('56912345678')).toBe('+56912345678');
    expect(normalizePhoneCL('22 123 4567')).toBe('+56221234567');
  });
  it('rechaza inválidos', () => {
    expect(normalizePhoneCL('12345')).toBeNull();
    expect(normalizePhoneCL('012345678')).toBeNull();
    expect(normalizePhoneCL('')).toBeNull();
  });
});

describe('hoySantiago', () => {
  it('devuelve YYYY-MM-DD', () => {
    expect(hoySantiago()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
