export type TipoPeriodo = 'dia' | 'semana' | 'mes' | 'anio';

// Aritmética de fechas YYYY-MM-DD en UTC, sin depender de la zona horaria del servidor.
const aFecha = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const aTexto = (d: Date) => d.toISOString().slice(0, 10);

export function sumarDias(ref: string, n: number): string {
  const d = aFecha(ref);
  d.setUTCDate(d.getUTCDate() + n);
  return aTexto(d);
}

export function fechaValida(s: string | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && aTexto(aFecha(s)) === s;
}

export function rangoPeriodo(tipo: TipoPeriodo, ref: string): { desde: string; hasta: string } {
  const d = aFecha(ref);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  switch (tipo) {
    case 'dia': return { desde: ref, hasta: ref };
    case 'semana': {
      const desde = sumarDias(ref, -((d.getUTCDay() + 6) % 7)); // lunes
      return { desde, hasta: sumarDias(desde, 6) };
    }
    case 'mes': return { desde: aTexto(new Date(Date.UTC(y, m, 1))), hasta: aTexto(new Date(Date.UTC(y, m + 1, 0))) };
    case 'anio': return { desde: `${y}-01-01`, hasta: `${y}-12-31` };
  }
}
