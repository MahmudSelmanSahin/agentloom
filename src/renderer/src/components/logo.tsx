import { Workflow } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-md bg-accent text-on-accent',
        className
      )}
      aria-hidden
    >
      <Workflow className="size-3.5" />
    </span>
  )
}
