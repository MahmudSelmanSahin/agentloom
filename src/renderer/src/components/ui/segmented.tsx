import { cn } from '@/lib/utils'

interface SegmentedProps<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}

/** A row of mutually exclusive options (radio group), used for theme and language. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange
}: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-muted p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded-md px-3 py-1 text-body transition-colors',
            option.value === value
              ? 'bg-surface font-medium text-primary shadow-sm'
              : 'text-muted-foreground hover:text-primary'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
