import type { ButtonHTMLAttributes } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' };
export function Button({ variant = 'primary', className = '', type = 'button', ...props }: Props) {
  const colors = { primary: 'bg-primary text-white hover:bg-sky-800', secondary: 'border border-border bg-white text-foreground hover:bg-slate-100', danger: 'bg-destructive text-white hover:bg-red-800' };
  return <button type={type} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${colors[variant]} ${className}`} {...props} />;
}
