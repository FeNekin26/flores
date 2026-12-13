import type { ButtonHTMLAttributes } from 'react';

export function Button({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`min-h-11 rounded-lg bg-fucsia px-4 py-2 font-medium text-white hover:bg-fucsia-oscuro active:bg-fucsia-oscuro disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...props}
    />
  );
}
