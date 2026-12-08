import { describe, expect, it } from 'vitest'
import { cn } from './utils'

describe('cn', () => {
  it('keeps a text color next to one of our font sizes', () => {
    expect(cn('text-on-accent', 'text-body')).toBe('text-on-accent text-body')
  })

  it('still lets later classes win', () => {
    expect(cn('text-body text-primary', 'text-small text-muted-foreground')).toBe(
      'text-small text-muted-foreground'
    )
  })
})
