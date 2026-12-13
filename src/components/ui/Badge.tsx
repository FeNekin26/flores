export function Badge({ children, tono = 'gris' }: { children: React.ReactNode; tono?: 'verde' | 'ambar' | 'rojo' | 'azul' | 'gris' }) {
  const c = { verde: 'bg-[#e4f3e1] text-[#2a6627]', ambar: 'bg-[#fdebd3] text-[#83470a]', rojo: 'bg-red-100 text-red-800', azul: 'bg-sky-100 text-sky-800', gris: 'bg-[#f1ebe4] text-tinta/80' }[tono];
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${c}`}>{children}</span>;
}
