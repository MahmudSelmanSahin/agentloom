import { describe, expect, it } from 'vitest'
import { formatRelative } from './format'

describe('formatRelative', () => {
  const now = 1_800_000_000_000
  const ago = (ms: number, locale = 'en') => formatRelative(now - ms, locale, now)

  it('uses the largest unit that fits', () => {
    expect(ago(5_000)).toBe('now')
    expect(ago(2 * 3_600_000 + 5_000)).toBe('2 hours ago')
    expect(ago(86_400_000)).toBe('yesterday')
    expect(ago(8 * 86_400_000)).toBe('last week')
    expect(ago(2 * 3_600_000, 'tr')).toBe('2 saat önce')
  })

  it('never shows a time in the future', () => {
    expect(ago(-60_000)).toBe('now')
  })
})
