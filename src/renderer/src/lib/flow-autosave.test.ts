import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAutosave, type SaveStatus } from './flow-autosave'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('createAutosave', () => {
  it('saves only the last change after a pause', async () => {
    const saved: number[] = []
    const statuses: SaveStatus[] = []
    const autosave = createAutosave<number>(
      async (value) => void saved.push(value),
      (status) => statuses.push(status)
    )
    autosave.change(1)
    await vi.advanceTimersByTimeAsync(400)
    autosave.change(2)
    await vi.advanceTimersByTimeAsync(400)
    expect(saved).toEqual([])
    await vi.advanceTimersByTimeAsync(100)
    expect(saved).toEqual([2])
    expect(statuses.at(-1)).toBe('saved')
  })

  it('never overlaps saves and keeps their order', async () => {
    const log: string[] = []
    const autosave = createAutosave<number>(
      async (value) => {
        log.push(`start ${value}`)
        await new Promise((resolve) => setTimeout(resolve, 1000))
        log.push(`end ${value}`)
      },
      () => {}
    )
    autosave.change(1)
    autosave.flush()
    autosave.change(2)
    autosave.flush()
    await vi.advanceTimersByTimeAsync(3000)
    expect(log).toEqual(['start 1', 'end 1', 'start 2', 'end 2'])
  })

  it('reports an error and saves the same change on retry', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('disk')).mockResolvedValue(undefined)
    const statuses: SaveStatus[] = []
    const autosave = createAutosave<number>(save, (status) => statuses.push(status))
    autosave.change(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(statuses.at(-1)).toBe('error')
    autosave.flush()
    await vi.advanceTimersByTimeAsync(0)
    expect(save).toHaveBeenLastCalledWith(1)
    expect(statuses.at(-1)).toBe('saved')
    autosave.flush()
    expect(save).toHaveBeenCalledTimes(2)
  })
})
