'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { formatCLP } from '@/lib/format';
import { Card } from '@/components/ui/Card';

export type Indicadores = {
  pedidos_hoy: number; pedidos_pendientes: number; entregas_hoy_realizadas: number; entregas_pendientes: number;
  ventas_hoy: number; cobrado_hoy: number; pagos_pendientes: number; ganancia_neta_mes: number | null;
  productos_stock_bajo: number; pedidos_falta_stock: number;
};

const TABLAS = ['pedidos', 'pagos', 'gastos', 'movimientos_stock', 'eventos_entrega'];

export function IndicadoresPanel({ datos, hoy, esAdmin }: { datos: Indicadores; hoy: string; esAdmin: boolean }) {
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
              <p className="text-sm text-[#1f2a24]/70">{titulo}</p>
              <p className="mt-1 text-2xl font-semibold text-[#2f6b4f]">{valor}</p>
            </Card>
          );
          return <li key={titulo}>{href ? <Link href={href} className="block h-full">{cuerpo}</Link> : cuerpo}</li>;
        })}
      </ul>
      <Card className="bg-[#e8f3ec]"><p className="text-sm">Gráficos disponibles en la siguiente fase</p></Card>
    </>
  );
}
