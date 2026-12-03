import { cva } from 'class-variance-authority'

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-on-accent hover:bg-accent-hover',
        secondary: 'border border-default bg-surface text-primary hover:bg-hover',
        ghost: 'text-secondary hover:bg-hover hover:text-primary',
        danger: 'bg-danger text-white hover:opacity-90'
      },
      size: {
        md: 'h-8 px-3 text-body',
        sm: 'h-7 px-2.5 text-small'
      }
    },
    defaultVariants: { variant: 'primary', size: 'md' }
  }
)
