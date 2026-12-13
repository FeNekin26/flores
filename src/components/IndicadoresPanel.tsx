'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { formatCLP } from '@/lib/format';
import { ESTADO_PEDIDO } from '@/lib/pedido';
import { Card } from '@/components/ui/Card';
import { BotonWhatsapp } from '@/components/BotonWhatsapp';
import { msgResumenDia, type Miembro } from '@/lib/whatsapp';
import { GraficoBarras, type Punto } from '@/components/GraficoBarras';

export type Indicadores = {
  pedidos_hoy: number; pedidos_pendientes: number; entregas_hoy_realizadas: number; entregas_pendientes: number;
  ventas_hoy: number; cobrado_hoy: number; pagos_pendientes: number; ganancia_neta_mes: number | null;
  productos_stock_bajo: number; pedidos_falta_stock: number;
};

export type Graficos = {
  ventas_meses: Punto[]; ganancia_meses: Punto[] | null; top_productos: Punto[];
  ventas_ciudad: Punto[]; pedidos_estado: Punto[];
};

const TABLAS = ['pedidos', 'pagos', 'gastos', 'movimientos_stock', 'eventos_entrega'];

export function IndicadoresPanel({ datos, graficos, equipo, hoy, esAdmin }: { datos: Indicadores; graficos: Graficos | null; equipo: Miembro[]; hoy: string; esAdmin: boolean }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let t: ReturnType<typeof setTimeout> | undefined;
    const refrescar = () => { clearTimeout(t); t = setTimeout(() => router.refresh(), 1000); };
    const canal = TABLAS.reduce(
      (c, tabla) => c.on('postgres_changes', { event: '*', schema: 'public', table: tabla }, refrescar),
      supabase.channel('panel'),
    ).subscribe();
    return () => { clearTimeout(t); supabase.removeChannel(canal); };
  }, [router]);

  const dia = `por=pedido&desde=${hoy}&hasta=${hoy}`;
  const tarjetas: [string, string | number, string | null][] = [
    ['Pedidos de hoy', datos.pedidos_hoy, `/pedidos?${dia}`],
    ['Pedidos pendientes', datos.pedidos_pendientes, '/pedidos?estado=pendiente'],
    ['Entregas realizadas hoy', datos.entregas_hoy_realizadas, '/entregas?ver=todas&estado=entregado'],
    ['Entregas pendientes', datos.entregas_pendientes, '/entregas'],
    ['Ventas de hoy', formatCLP(datos.ventas_hoy), esAdmin ? '/ventas?tipo=dia' : `/pedidos?${dia}`],
    ['Cobrado hoy', formatCLP(datos.cobrado_hoy), esAdmin ? '/ventas?tipo=dia' : null],
    ['Pagos pendientes', formatCLP(datos.pagos_pendientes), '/pedidos?pago=pendiente'],
    ...(datos.ganancia_neta_mes === null ? [] : [['Ganancia del mes', formatCLP(datos.ganancia_neta_mes), '/ventas?tipo=mes'] as [string, string, string]]),
    ['Productos con stock bajo', datos.productos_stock_bajo, '/inventario'],
    ['Pedidos con falta de stock', datos.pedidos_falta_stock, '/pedidos?falta=1'],
  ];

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {tarjetas.map(([titulo, valor, href]) => {
          const cuerpo = (
            <Card className="h-full">
              <p className="text-sm text-tinta/70">{titulo}</p>
              <p className="mt-1 text-2xl font-semibold text-fucsia">{valor}</p>
            </Card>
          );
          return <li key={titulo}>{href ? <Link href={href} className="block h-full">{cuerpo}</Link> : cuerpo}</li>;
        })}
      </ul>
      <BotonWhatsapp etiqueta="Compartir resumen del día" equipo={equipo} texto={msgResumenDia(datos)} />
      {graficos ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <GraficoBarras titulo="Ventas de los últimos 6 meses" datos={graficos.ventas_meses} formato="clp" />
          {graficos.ganancia_meses && (
            <GraficoBarras titulo="Ganancia neta de los últimos 6 meses" datos={graficos.ganancia_meses} formato="clp" />
          )}
          <GraficoBarras titulo="Productos más vendidos (30 días)" datos={graficos.top_productos} orientacion="horizontal" />
          <GraficoBarras titulo="Ventas por ciudad (30 días)" datos={graficos.ventas_ciudad} formato="clp" orientacion="horizontal" />
          <GraficoBarras titulo="Pedidos por estado (30 días)" datos={graficos.pedidos_estado.map((p) => ({ ...p, clave: ESTADO_PEDIDO[p.clave] ?? p.clave }))} orientacion="horizontal" />
        </div>
      ) : (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">No se pudieron cargar los gráficos.</p>
      )}
    </>
  );
}
