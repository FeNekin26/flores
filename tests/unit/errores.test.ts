import { describe, expect, it } from 'vitest';
import { mensajeError } from '@/lib/errores';

describe('mensajeError', () => {
  it('P0001 pasa el mensaje de negocio', () => {
    expect(mensajeError({ code: 'P0001', message: 'Stock insuficiente' })).toBe('Stock insuficiente');
  });
  it('23505 duplicado', () => {
    expect(mensajeError({ code: '23505', message: 'duplicate key ...' })).toBe('Ya existe un registro con esos datos');
  });
  it('23503 en uso', () => {
    expect(mensajeError({ code: '23503', message: 'fk violation' })).toBe('En uso: desactívelo en lugar de borrarlo');
  });
  it('otros códigos o sin código dan mensaje genérico', () => {
    expect(mensajeError({ code: '42P01', message: 'relation x' })).toBe('Ocurrió un error, intente nuevamente');
    expect(mensajeError({ message: 'boom' })).toBe('Ocurrió un error, intente nuevamente');
  });
});
