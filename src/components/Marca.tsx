// Marca: esfera de cuatro capas con un brote, en los colores del logo.
import { useId } from 'react';

export function Marca({ size = 40 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <defs><clipPath id={id}><circle cx="20" cy="25" r="13" /></clipPath></defs>
      <path d="M20 12 V5 M20 7 c-2-3-6-3-6 0 c2 1 4 1 6 0 M20 9 c2-3 6-3 6 0 c-2 1-4 1-6 0" stroke="#d4005a" strokeWidth="2" fill="#d4005a" strokeLinecap="round" />
      <g clipPath={`url(#${id})`}>
        <rect x="0" y="0" width="40" height="40" fill="#8f5e24" />
        <path d="M0 18 Q20 13 40 21 V40 H0Z" fill="#f0962e" stroke="#fff" strokeWidth="1.5" />
        <path d="M0 26 Q22 22 40 28 V40 H0Z" fill="#d4005a" stroke="#fff" strokeWidth="1.5" />
        <path d="M0 32 Q20 30 40 33 V40 H0Z" fill="#f9e27a" stroke="#fff" strokeWidth="1.5" />
      </g>
    </svg>
  );
}
