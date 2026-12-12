import type { InputHTMLAttributes } from 'react';

export function Input({ label, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input
        className={`mt-1 block min-h-11 w-full rounded-lg border border-[#2f6b4f]/30 bg-white px-3 py-2 text-base ${className}`}
        {...props}
      />
    </label>
  );
}
