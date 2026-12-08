export type SaveStatus = 'saved' | 'saving' | 'error'

export interface Autosave<T> {
  /** Saves `value` after a short pause without further changes. */
  change: (value: T) => void
  /** Saves a waiting change now. Also retries after an error. */
  flush: () => void
}

/**
 * Saves the latest value after a pause. Saves never overlap: a change made
 * during a save is sent when that save has finished.
 */
export function createAutosave<T>(
  save: (value: T) => Promise<void>,
  onStatus: (status: SaveStatus) => void,
  delay = 500
): Autosave<T> {
  let waiting: { value: T } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let running = false

  const run = async () => {
    clearTimeout(timer)
    if (running || !waiting) return
    running = true
    onStatus('saving')
    let failed = false
    while (waiting && !failed) {
      const current: { value: T } = waiting
      waiting = null
      try {
        await save(current.value)
      } catch {
        failed = true
        // Keep it for the next attempt, unless there is something newer.
        waiting ??= current
      }
    }
    running = false
    onStatus(failed ? 'error' : 'saved')
  }

  return {
    change: (value) => {
      waiting = { value }
      onStatus('saving')
      clearTimeout(timer)
      timer = setTimeout(() => void run(), delay)
    },
    flush: () => void run()
  }
}
