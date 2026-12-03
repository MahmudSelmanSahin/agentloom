import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface FieldProps {
  label: string
  htmlFor?: string
  hint?: string
  error?: string
  aside?: ReactNode
  className?: string
  children: ReactNode
}

/** A form control with its label, an optional hint and an error message. */
export function Field({ label, htmlFor, hint, error, aside, className, children }: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={htmlFor} className="font-medium">
          {label}
        </label>
        {aside}
      </div>
      {hint && <p className="-mt-1 text-small text-muted-foreground">{hint}</p>}
      {children}
      {error && (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

export function Card({
  title,
  className,
  children
}: {
  title?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn('rounded-xl border border-default bg-surface p-5', className)}>
      {title && <h2 className="mb-4 text-title font-semibold">{title}</h2>}
      {children}
    </section>
  )
}
