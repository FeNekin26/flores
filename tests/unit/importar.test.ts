import { describe, expect, it } from 'vitest';
import { leerContactos } from '@/lib/importar';

describe('leerContactos', () => {
  it('VCF con dos tarjetas y teléfonos en distintos formatos', () => {
    const vcf = [
      'BEGIN:VCARD', 'VERSION:3.0', 'FN:Ana Pérez', 'TEL;TYPE=CELL:+56 9 1234 5678', 'END:VCARD',
      'BEGIN:VCARD', 'FN:Beto', 'TEL:9-8765-4321', 'END:VCARD',
    ].join('\r\n');
    const r = leerContactos(vcf, 'c.vcf');
    expect(r.validos).toEqual([
      { nombre: 'Ana Pérez', telefono: '+56912345678' },
      { nombre: 'Beto', telefono: '+56987654321' },
    ]);
    expect(r.invalidos).toEqual([]);
  });

  it('decodifica quoted-printable de Android', () => {
    const vcf = 'BEGIN:VCARD\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Mar=C3=ADa\nTEL;CELL:912345678\nEND:VCARD';
    expect(leerContactos(vcf, 'c.vcf').validos[0].nombre).toBe('María');
  });

  it('une líneas plegadas y usa N si falta FN', () => {
    const vcf = 'BEGIN:VCARD\nN:Soto;Luis;;;\nTEL:+56 9 1111\n 2222\nEND:VCARD';
    expect(leerContactos(vcf, 'c.vcf').validos).toEqual([{ nombre: 'Luis Soto', telefono: '+56911112222' }]);
  });

  it('teléfono extranjero y tarjeta sin nombre son inválidos', () => {
    const vcf = 'BEGIN:VCARD\nFN:Jim\nTEL:+1 415 555 0100\nEND:VCARD\nBEGIN:VCARD\nTEL:912345678\nEND:VCARD';
    const r = leerContactos(vcf, 'c.vcf');
    expect(r.validos).toEqual([]);
    expect(r.invalidos).toEqual([
      { nombre: 'Jim', motivo: 'Sin teléfono chileno válido' },
      { nombre: '', motivo: 'Sin nombre' },
    ]);
  });

  it('CSV de Google: primer teléfono chileno y nombre con coma entre comillas', () => {
    const csv = 'First Name,Last Name,Phone 1 - Value\n' +
      'Ana,Díaz,"+56 9 1111 2222 ::: +56 2 2333 4444"\n' +
      '"Pérez, Juan",,"+1 555 123 4567 ::: 9 8888 7777"\n';
    const r = leerContactos(csv, 'google.csv');
    expect(r.validos).toEqual([
      { nombre: 'Ana Díaz', telefono: '+56911112222' },
      { nombre: 'Pérez, Juan', telefono: '+56988887777' },
    ]);
  });

  it('CSV con columna Name', () => {
    const csv = 'Name,Phone 1 - Value\nMaría,912345678\n';
    expect(leerContactos(csv, 'a.CSV').validos).toEqual([{ nombre: 'María', telefono: '+56912345678' }]);
  });

  it('mismo teléfono dos veces se cuenta una', () => {
    const vcf = 'BEGIN:VCARD\nFN:Ana\nTEL:912345678\nEND:VCARD\nBEGIN:VCARD\nFN:Ana 2\nTEL:+56912345678\nEND:VCARD';
    expect(leerContactos(vcf, 'c.vcf').validos).toEqual([{ nombre: 'Ana', telefono: '+56912345678' }]);
  });

  it('nombre de 1 carácter es inválido y el largo se recorta a 80', () => {
    const vcf = `BEGIN:VCARD\nFN:A\nTEL:912345678\nEND:VCARD\nBEGIN:VCARD\nFN:${'x'.repeat(100)}\nTEL:922222222\nEND:VCARD`;
    const r = leerContactos(vcf, 'c.vcf');
    expect(r.invalidos[0].motivo).toBe('Sin nombre');
    expect(r.validos[0].nombre).toHaveLength(80);
  });

  it('formato no soportado', () => {
    expect(() => leerContactos('x', 'archivo.txt')).toThrow('Formato no soportado: use .vcf o .csv');
  });
});
