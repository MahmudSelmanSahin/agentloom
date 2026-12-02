import { describe, expect, it } from 'vitest'
import { appInfoSchema, themeSourceSchema } from './ipc'

describe('ipc schemas', () => {
  it('rejects unknown theme values', () => {
    expect(themeSourceSchema.safeParse('blue').success).toBe(false)
    expect(themeSourceSchema.safeParse('dark').success).toBe(true)
  })

  it('rejects unsupported platforms', () => {
    expect(appInfoSchema.safeParse({ name: 'a', version: '1', platform: 'aix' }).success).toBe(
      false
    )
  })
})
