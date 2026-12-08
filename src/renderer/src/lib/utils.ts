import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Our font sizes (see globals.css). Without this, tailwind-merge takes `text-body`
// for a color and drops a real one such as `text-on-accent`.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ['display', 'title', 'body', 'small', 'caption'] } }
})

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
