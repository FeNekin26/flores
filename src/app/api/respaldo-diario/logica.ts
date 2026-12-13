export function autorizado(header: string | null, secreto: string | undefined): boolean {
  return !!secreto && header === `Bearer ${secreto}`;
}

/** De los `diario-*`, los más antiguos que sobran sobre `conservar`. */
export function aBorrar(nombres: string[], conservar = 30): string[] {
  const diarios = nombres.filter((n) => n.startsWith('diario-')).sort();
  return diarios.slice(0, Math.max(0, diarios.length - conservar));
}
