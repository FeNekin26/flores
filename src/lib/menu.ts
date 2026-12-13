export type Rol = 'admin' | 'vendedor' | 'repartidor';
export type ItemMenu = { href: string; label: string; icono: string };

const TODOS: (ItemMenu & { roles: Rol[] })[] = [
  { href: '/panel', label: 'Panel', icono: 'panel', roles: ['admin', 'vendedor'] },
  { href: '/pedidos', label: 'Pedidos', icono: 'pedidos', roles: ['admin', 'vendedor'] },
  { href: '/clientes', label: 'Clientes', icono: 'clientes', roles: ['admin', 'vendedor'] },
  { href: '/entregas', label: 'Entregas', icono: 'entregas', roles: ['admin', 'vendedor', 'repartidor'] },
  { href: '/inventario', label: 'Inventario', icono: 'inventario', roles: ['admin', 'vendedor'] },
  { href: '/ventas', label: 'Ventas y ganancias', icono: 'ventas', roles: ['admin'] },
  { href: '/gastos', label: 'Gastos', icono: 'gastos', roles: ['admin'] },
  { href: '/reportes', label: 'Reportes', icono: 'reportes', roles: ['admin'] },
  { href: '/configuracion', label: 'Configuración', icono: 'configuracion', roles: ['admin'] },
];

export function menuParaRol(rol: Rol): ItemMenu[] {
  return TODOS.filter((m) => m.roles.includes(rol)).map(({ href, label, icono }) => ({ href, label, icono }));
}

export function rutaPermitida(rol: Rol, pathname: string): boolean {
  return menuParaRol(rol).some((m) => pathname === m.href || pathname.startsWith(m.href + '/'));
}
