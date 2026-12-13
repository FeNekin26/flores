import type { HTMLAttributes } from 'react';

export function Card({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-xl border border-tierra/15 bg-white p-4 shadow-[0_2px_8px_-2px_rgba(59,36,22,0.12)] ${className}`} {...props} />;
}
