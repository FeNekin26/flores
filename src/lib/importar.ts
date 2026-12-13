import { normalizePhoneCL } from '@/lib/format';

export type Contacto = { nombre: string; telefono: string };
export type Invalido = { nombre: string; motivo: string };
export type LecturaContactos = { validos: Contacto[]; invalidos: Invalido[] };

type Crudo = { nombre: string; telefonos: string[] };

function qp(valor: string): string {
  try {
    return decodeURIComponent(valor.replace(/=([0-9A-Fa-f]{2})/g, '%$1'));
  } catch {
    return valor;
  }
}

function leerVcf(texto: string): Crudo[] {
  const crudas = texto.replace(/^﻿/, '').split(/\r?\n/);
  // Une líneas plegadas (empiezan con espacio) y los saltos suaves de quoted-printable (terminan en "=").
  const lineas: string[] = [];
  for (const l of crudas) {
    const previa = lineas[lineas.length - 1];
    if (/^[ \t]/.test(l) && previa !== undefined) lineas[lineas.length - 1] = previa + l.slice(1);
    else if (previa !== undefined && /QUOTED-PRINTABLE/i.test(previa) && previa.endsWith('=')) lineas[lineas.length - 1] = previa.slice(0, -1) + l;
    else lineas.push(l);
  }

  const contactos: Crudo[] = [];
  let actual: Crudo | null = null;
  let fn = '';
  let n = '';
  for (const linea of lineas) {
    const i = linea.indexOf(':');
    if (i < 0) continue;
    const [nombreProp, ...params] = linea.slice(0, i).split(';');
    const prop = nombreProp.split('.').pop()!.toUpperCase();
    let valor = linea.slice(i + 1);
    if (prop === 'BEGIN') { actual = { nombre: '', telefonos: [] }; fn = ''; n = ''; continue; }
    if (prop === 'END') {
      if (actual) { actual.nombre = fn || n; contactos.push(actual); }
      actual = null;
      continue;
    }
    if (!actual) continue;
    if (params.some((p) => /ENCODING=QUOTED-PRINTABLE/i.test(p))) valor = qp(valor);
    if (prop === 'FN') fn = valor.trim();
    else if (prop === 'N') {
      const [apellido = '', nombre = ''] = valor.split(';');
      n = `${nombre} ${apellido}`.trim();
    } else if (prop === 'TEL') actual.telefonos.push(valor);
  }
  return contactos;
}

function filasCsv(texto: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = '';
  let entre = false;
  const t = texto.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (entre) {
      if (c === '"' && t[i + 1] === '"') { celda += '"'; i++; }
      else if (c === '"') entre = false;
      else celda += c;
    } else if (c === '"') entre = true;
    else if (c === ',') { fila.push(celda); celda = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      fila.push(celda); celda = '';
      filas.push(fila); fila = [];
    } else celda += c;
  }
  if (celda || fila.length) { fila.push(celda); filas.push(fila); }
  return filas;
}

function leerCsv(texto: string): Crudo[] {
  const [cab, ...filas] = filasCsv(texto);
  if (!cab) return [];
  const idx = (re: RegExp) => cab.findIndex((h) => re.test(h.trim()));
  const iName = idx(/^name$/i);
  const iNombres = [idx(/^first name$/i), idx(/^middle name$/i), idx(/^last name$/i)].filter((i) => i >= 0);
  const iTel = cab.map((h, i) => (/tel[eé]fono/i.test(h) || (/phone/i.test(h) && /value/i.test(h)) ? i : -1)).filter((i) => i >= 0);
  const contactos: Crudo[] = [];
  for (const f of filas) {
    if (f.every((c) => !c.trim())) continue;
    const nombre = (iName >= 0 && f[iName]?.trim()) || iNombres.map((i) => f[i]?.trim() ?? '').filter(Boolean).join(' ');
    const telefonos = iTel.flatMap((i) => (f[i] ?? '').split(' ::: '));
    contactos.push({ nombre, telefonos });
  }
  return contactos;
}

/** Lee contactos de un .vcf o .csv; devuelve los válidos (teléfono normalizado, sin repetidos) y los que no se pueden importar. */
export function leerContactos(texto: string, nombreArchivo: string): LecturaContactos {
  const ext = nombreArchivo.toLowerCase().match(/\.(vcf|csv)$/)?.[1];
  if (!ext) throw new Error('Formato no soportado: use .vcf o .csv');
  const crudos = ext === 'vcf' ? leerVcf(texto) : leerCsv(texto);

  const validos: Contacto[] = [];
  const invalidos: Invalido[] = [];
  const vistos = new Set<string>();
  for (const c of crudos) {
    const nombre = c.nombre.trim().slice(0, 80).trim();
    if (nombre.length < 2) { invalidos.push({ nombre, motivo: 'Sin nombre' }); continue; }
    const telefono = c.telefonos.map((t) => normalizePhoneCL(t)).find((t) => t !== null);
    if (!telefono) { invalidos.push({ nombre, motivo: 'Sin teléfono chileno válido' }); continue; }
    if (vistos.has(telefono)) continue;
    vistos.add(telefono);
    validos.push({ nombre, telefono });
  }
  return { validos, invalidos };
}
