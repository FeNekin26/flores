export function formatCLP(monto: number): string {
  const abs = Math.abs(Math.round(monto));
  const texto = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${monto < 0 && abs !== 0 ? '-' : ''}$${texto}`;
}

/** Devuelve `+56` + 9 dígitos, o null si el número no es válido. */
export function normalizePhoneCL(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('56')) d = d.slice(2);
  return /^[2-9]\d{8}$/.test(d) ? `+56${d}` : null;
}

/** Fecha de hoy (YYYY-MM-DD) en America/Santiago. */
export function hoySantiago(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
}

/** Quita los caracteres que rompen los filtros `.or()`/`ilike` de PostgREST. */
export function limpiarBusqueda(q: string): string {
  return q.replace(/[%,()*\\]/g, ' ').trim();
}
