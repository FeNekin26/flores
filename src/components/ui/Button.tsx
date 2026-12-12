import type { ButtonHTMLAttributes } from 'react';

export function Button({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`min-h-11 rounded-lg bg-[#2f6b4f] px-4 py-2 font-medium text-white hover:bg-[#265a42] disabled:opacity-50 ${className}`}
      {...props}
    />
  );
}
