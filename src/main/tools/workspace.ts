import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'

/** A file tool failed in a way the model should hear about (bad path, too large, …). */
export class ToolError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ToolError'
  }
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === 'ENOENT'
}

/**
 * The folder an agent's file tools are confined to. Every path the model sends
 * is resolved against the real (symlink-free) root and refused if it — or the
 * real location behind a symlink — lies outside it.
 */
export class Workspace {
  private constructor(readonly root: string) {}

  static async open(dir: string): Promise<Workspace> {
    let root: string
    try {
      root = await realpath(dir)
    } catch {
      throw new ToolError('The working folder no longer exists.')
    }
    if (!(await stat(root)).isDirectory())
      throw new ToolError('The working folder is not a folder.')
    return new Workspace(root)
  }

  private isInside(target: string): boolean {
    const relative = path.relative(this.root, target)
    if (relative === '') return true
    return !(relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative))
  }

  /** The path relative to the root, with forward slashes, for display. */
  display(target: string): string {
    return path.relative(this.root, target).split(path.sep).join('/') || '.'
  }

  /**
   * Resolves a model-supplied relative path. With `forWrite`, the target may
   * not exist yet; its nearest existing parent must then be inside the root.
   */
  async resolve(relativePath: string, options: { forWrite?: boolean } = {}): Promise<string> {
    if (path.isAbsolute(relativePath) || path.win32.isAbsolute(relativePath)) {
      throw new ToolError('Use a path relative to the working folder.')
    }
    const target = path.resolve(this.root, relativePath)
    if (!this.isInside(target)) throw new ToolError('That path is outside the working folder.')

    let existing = target
    for (;;) {
      try {
        const real = await realpath(existing)
        if (!this.isInside(real)) throw new ToolError('That path is outside the working folder.')
        return target
      } catch (error) {
        if (!isMissing(error)) throw error
        if (!options.forWrite) throw new ToolError(`Not found: ${relativePath}`)
        const parent = path.dirname(existing)
        if (parent === existing) throw new ToolError('That path is outside the working folder.')
        existing = parent
      }
    }
  }
}
