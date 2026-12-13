import { formatCLP } from '@/lib/format';
import { Card } from '@/components/ui/Card';

export type Punto = { clave: string; valor: number };

/** Rango del eje: siempre incluye el 0 y max > min. */
export function escala(valores: number[]): { min: number; max: number } {
  const min = Math.min(0, ...valores);
  const max = Math.max(0, ...valores);
  return { min, max: max > min ? max : min + 1 };
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function etiqueta(clave: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(clave);
  return m ? `${MESES[Number(m[2]) - 1]} ${m[1]}` : clave;
}

export function GraficoBarras({ titulo, datos, formato = 'numero', orientacion = 'vertical' }: {
  titulo: string; datos: Punto[]; formato?: 'clp' | 'numero'; orientacion?: 'vertical' | 'horizontal';
}) {
  const fmt = (n: number) => (formato === 'clp' ? formatCLP(n) : String(n));
  const { min, max } = escala(datos.map((d) => d.valor));
  const rango = max - min;
  const horizontal = orientacion === 'horizontal';
  const fila = 28;
  const W = 320;
  const H = horizontal ? Math.max(datos.length, 1) * fila + 8 : 190;

  return (
    <Card>
      <h2 className="mb-2 text-sm font-semibold">{titulo}</h2>
      {datos.length === 0 ? (
        <p className="text-sm text-tinta/70">Sin datos en el período.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titulo} className="w-full">
          {horizontal ? (() => {
            const x0 = 110 + (-min / rango) * (W - 110 - 60);
            const ancho = (v: number) => (Math.abs(v) / rango) * (W - 110 - 60);
            return datos.map((d, i) => {
              const y = 4 + i * fila;
              const w = ancho(d.valor);
              const x = d.valor < 0 ? x0 - w : x0;
              return (
                <g key={d.clave}>
                  <title>{`${d.clave}: ${fmt(d.valor)}`}</title>
                  <text x={0} y={y + 14} fontSize="10" fill="currentColor" className="text-tinta/70">
                    {d.clave.length > 18 ? `${d.clave.slice(0, 17)}…` : d.clave}
                  </text>
                  <rect x={x} y={y + 3} width={w} height={16} rx={2} className={d.valor < 0 ? 'fill-naranjo' : 'fill-fucsia'} />
                  <text x={d.valor < 0 ? x - 3 : x + w + 3} y={y + 15} fontSize="10"
                    textAnchor={d.valor < 0 ? 'end' : 'start'} fill="currentColor">{fmt(d.valor)}</text>
                </g>
              );
            });
          })() : (() => {
            const top = 16; const bottom = 28; const alto = H - top - bottom;
            const y0 = top + (max / rango) * alto;
            const paso = W / datos.length;
            const bw = Math.min(paso * 0.6, 40);
            return (
              <>
                <line x1={0} x2={W} y1={y0} y2={y0} stroke="currentColor" className="text-tinta/30" />
                {datos.map((d, i) => {
                  const h = (Math.abs(d.valor) / rango) * alto;
                  const cx = paso * i + paso / 2;
                  const y = d.valor < 0 ? y0 : y0 - h;
                  return (
                    <g key={d.clave}>
                      <title>{`${etiqueta(d.clave)}: ${fmt(d.valor)}`}</title>
                      <rect x={cx - bw / 2} y={y} width={bw} height={h} rx={2} className={d.valor < 0 ? 'fill-naranjo' : 'fill-fucsia'} />
                      <text x={cx} y={d.valor < 0 ? y + h + 10 : y - 3} fontSize="9" textAnchor="middle" fill="currentColor">
                        {fmt(d.valor)}
                      </text>
                      <text x={cx} y={H - 8} fontSize="9" textAnchor="middle" fill="currentColor" className="text-tinta/70">
                        {etiqueta(d.clave)}
                      </text>
                    </g>
                  );
                })}
              </>
            );
          })()}
        </svg>
      )}
    </Card>
  );
}
