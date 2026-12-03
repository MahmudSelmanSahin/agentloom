import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listFiles, MAX_READ_BYTES, readTextFile, writeTextFile } from './files'
import { Workspace } from './workspace'

let base: string
let root: string
let outside: string
let workspace: Workspace

beforeEach(async () => {
  base = await mkdtemp(path.join(tmpdir(), 'agentloom-ws-'))
  root = path.join(base, 'root')
  outside = path.join(base, 'outside')
  await mkdir(path.join(root, 'docs'), { recursive: true })
  await mkdir(outside)
  await writeFile(path.join(root, 'notes.md'), '# Notes\nhello')
  await writeFile(path.join(root, 'docs', 'a.txt'), 'A')
  await writeFile(path.join(outside, 'secret.txt'), 'secret')
  workspace = await Workspace.open(root)
})
afterEach(() => rm(base, { recursive: true, force: true }))

describe('Workspace', () => {
  it.each(['../outside/secret.txt', 'docs/../../outside/secret.txt', '..'])(
    'refuses %s',
    async (p) => {
      await expect(workspace.resolve(p)).rejects.toThrow('outside the working folder')
    }
  )

  it('refuses absolute paths', async () => {
    await expect(workspace.resolve(path.join(outside, 'secret.txt'))).rejects.toThrow(
      'relative to the working folder'
    )
    await expect(workspace.resolve('C:\\Windows\\win.ini')).rejects.toThrow('relative')
  })

  it('refuses symlinks that point outside', async () => {
    await symlink(outside, path.join(root, 'escape'))
    await symlink(path.join(outside, 'secret.txt'), path.join(root, 'secret-link.txt'))
    await expect(readTextFile(workspace, { path: 'escape/secret.txt' })).rejects.toThrow('outside')
    await expect(readTextFile(workspace, { path: 'secret-link.txt' })).rejects.toThrow('outside')
    await expect(
      writeTextFile(workspace, { path: 'escape/new.txt', content: 'x' })
    ).rejects.toThrow('outside')
  })

  it('reports missing files', async () => {
    await expect(readTextFile(workspace, { path: 'nope.txt' })).rejects.toThrow('Not found')
  })
})

describe('file tools', () => {
  it('lists files, recursively when asked', async () => {
    expect(await listFiles(workspace, { path: '.', recursive: false })).toBe(
      'docs/\nnotes.md (13 bytes)'
    )
    expect(await listFiles(workspace, { path: '.', recursive: true })).toContain(
      'docs/a.txt (1 bytes)'
    )
  })

  it('reads text but not binary or large files', async () => {
    expect(await readTextFile(workspace, { path: 'notes.md' })).toBe('# Notes\nhello')
    await writeFile(path.join(root, 'image.png'), Buffer.from([0x89, 0x50, 0x00, 0x01]))
    await expect(readTextFile(workspace, { path: 'image.png' })).rejects.toThrow('binary')
    await writeFile(path.join(root, 'big.txt'), 'x'.repeat(MAX_READ_BYTES + 1))
    await expect(readTextFile(workspace, { path: 'big.txt' })).rejects.toThrow('larger than')
  })

  it('creates and replaces files, making parent folders', async () => {
    expect(await writeTextFile(workspace, { path: 'out/report.md', content: 'a\nb' })).toBe(
      'Created out/report.md (2 lines).'
    )
    expect(await writeTextFile(workspace, { path: 'out/report.md', content: 'c' })).toBe(
      'Replaced out/report.md (1 lines).'
    )
    expect(await readFile(path.join(root, 'out', 'report.md'), 'utf8')).toBe('c')
    await expect(writeTextFile(workspace, { path: 'docs', content: 'x' })).rejects.toThrow('folder')
  })
})
