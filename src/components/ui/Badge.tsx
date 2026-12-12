export function Badge({ children, tono = 'gris' }: { children: React.ReactNode; tono?: 'verde' | 'ambar' | 'rojo' | 'azul' | 'gris' }) {
  const c = { verde: 'bg-[#e8f3ec] text-[#2f6b4f]', ambar: 'bg-amber-100 text-amber-800', rojo: 'bg-red-100 text-red-800', azul: 'bg-sky-100 text-sky-800', gris: 'bg-gray-100 text-gray-700' }[tono];
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${c}`}>{children}</span>;
}
