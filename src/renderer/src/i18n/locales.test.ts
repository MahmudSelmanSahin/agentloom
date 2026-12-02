import { describe, expect, it } from 'vitest'
import en from './locales/en.json'
import tr from './locales/tr.json'

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? keys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`]
  )
}

describe('locales', () => {
  it('Turkish has exactly the same keys as English', () => {
    expect(keys(tr).sort()).toEqual(keys(en).sort())
  })
})
