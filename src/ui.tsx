import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'

export function Button({
  children, variant = 'gold', loading, className = '', ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'gold' | 'ghost'; loading?: boolean }) {
  const base =
    'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] px-4 py-2 text-sm md:min-h-0 font-medium transition-all duration-150 active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100'
  // primary = the website's CTA: black with gold text, gold on hover
  const styles =
    variant === 'gold'
      ? 'bg-ink text-gold text-[12px] font-semibold uppercase tracking-[0.14em] hover:bg-gold hover:text-ink disabled:hover:bg-ink disabled:hover:text-gold'
      : 'text-stone-600 hover:bg-stone-100'
  return (
    <button className={`${base} ${styles} ${className}`} disabled={loading || rest.disabled} {...rest}>
      {loading ? <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : children}
    </button>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-[14px] border border-neutral-200/80 bg-white ${className}`}>
      {children}
    </div>
  )
}

export function Input({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full rounded-[10px] border border-neutral-200 bg-white px-3 py-2 text-base text-neutral-800 outline-none transition md:text-sm min-h-11 md:min-h-0 placeholder:text-neutral-400 focus:border-gold focus:ring-2 focus:ring-gold/20 ${className}`}
      {...rest}
    />
  )
}

export function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${checked ? 'bg-gold' : 'bg-stone-300'}`}
    >
      <span
        className={`inline-block size-[18px] rounded-full bg-white shadow ring-1 ring-black/5 transition-transform duration-200 ${checked ? 'translate-x-[23px]' : 'translate-x-[3px]'}`}
      />
    </button>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-stone-200/70 ${className}`} />
}

export function EmptyState({ icon, title, hint }: { icon: ReactNode; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed border-neutral-300 bg-white/60 py-16 text-center">
      <div className="text-stone-300">{icon}</div>
      <p className="text-sm font-medium text-stone-600">{title}</p>
      {hint && <p className="max-w-xs text-xs text-stone-400">{hint}</p>}
    </div>
  )
}
