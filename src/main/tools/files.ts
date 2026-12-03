import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import type { ToolName } from '@shared/ipc'
import type { ToolSpec } from '../providers/types'
import { ToolError, type Workspace } from './workspace'

export const MAX_READ_BYTES = 256 * 1024
export const MAX_WRITE_CHARS = 1_000_000
export const MAX_LIST_ENTRIES = 500
const SKIPPED_DIRS = new Set(['.git', 'node_modules'])

export const listFilesInput = z.object({
  path: z
    .string()
    .max(1024)
    .default('.')
    .describe('Folder to list, relative to the working folder.'),
  recursive: z.boolean().default(false).describe('Also list files in sub-folders.')
})

export const readFileInput = z.object({
  path: z.string().min(1).max(1024).describe('File to read, relative to the working folder.')
})

export const writeFileInput = z.object({
  path: z.string().min(1).max(1024).describe('File to write, relative to the working folder.'),
  content: z.string().max(MAX_WRITE_CHARS).describe('The full new content of the file.')
})
export type WriteFileInput = z.infer<typeof writeFileInput>

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json: Record<string, unknown> = { ...z.toJSONSchema(schema, { io: 'input' }) }
  delete json['$schema']
  return json
}

export const fileToolSpecs: Record<'list_files' | 'read_file' | 'write_file', ToolSpec> = {
  list_files: {
    name: 'list_files',
    description:
      'List files and folders in the working folder. Call this first when the task mentions local files and you do not know their names.',
    inputSchema: jsonSchema(listFilesInput)
  },
  read_file: {
    name: 'read_file',
    description: `Read a UTF-8 text file from the working folder (up to ${MAX_READ_BYTES / 1024} KB). Call this whenever the task depends on a local file's content.`,
    inputSchema: jsonSchema(readFileInput)
  },
  write_file: {
    name: 'write_file',
    description:
      'Create a text file in the working folder, or replace an existing file with new content. Parent folders are created. Call this when the task asks to save or update a file; send the complete content.',
    inputSchema: jsonSchema(writeFileInput)
  }
}

function isBinary(buffer: Buffer): boolean {
  return buffer.subarray(0, 8000).includes(0)
}

export async function listFiles(
  workspace: Workspace,
  input: z.infer<typeof listFilesInput>
): Promise<string> {
  const start = await workspace.resolve(input.path)
  if (!(await stat(start)).isDirectory()) throw new ToolError(`Not a folder: ${input.path}`)
  const lines: string[] = []
  let truncated = false

  const walk = async (dir: string): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true })
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (lines.length >= MAX_LIST_ENTRIES) {
        truncated = true
        return
      }
      const full = path.join(dir, entry.name)
      const shown = workspace.display(full)
      if (entry.isDirectory()) {
        lines.push(`${shown}/`)
        if (input.recursive && !SKIPPED_DIRS.has(entry.name)) await walk(full)
      } else if (entry.isSymbolicLink()) {
        lines.push(`${shown} (link)`)
      } else if (entry.isFile()) {
        lines.push(`${shown} (${(await stat(full)).size} bytes)`)
      }
    }
  }

  await walk(start)
  if (lines.length === 0) return 'The folder is empty.'
  if (truncated) lines.push(`… stopped after ${MAX_LIST_ENTRIES} entries`)
  return lines.join('\n')
}

export async function readTextFile(
  workspace: Workspace,
  input: z.infer<typeof readFileInput>
): Promise<string> {
  const target = await workspace.resolve(input.path)
  const info = await stat(target)
  if (!info.isFile()) throw new ToolError(`Not a file: ${input.path}`)
  if (info.size > MAX_READ_BYTES) {
    throw new ToolError(`The file is larger than ${MAX_READ_BYTES / 1024} KB.`)
  }
  const buffer = await readFile(target)
  if (isBinary(buffer)) throw new ToolError('This is a binary file; only text files can be read.')
  return buffer.toString('utf8')
}

export async function writeTextFile(workspace: Workspace, input: WriteFileInput): Promise<string> {
  const target = await workspace.resolve(input.path, { forWrite: true })
  const existing = await stat(target).catch(() => null)
  if (existing?.isDirectory()) throw new ToolError(`That path is a folder: ${input.path}`)
  await mkdir(path.dirname(target), { recursive: true })
  // The parent may have been created just now; check its real location again.
  await workspace.resolve(input.path, { forWrite: true })
  await writeFile(target, input.content, 'utf8')
  const lines = input.content.split('\n').length
  return `${existing ? 'Replaced' : 'Created'} ${workspace.display(target)} (${lines} lines).`
}

export type FileToolName = Extract<ToolName, 'list_files' | 'read_file' | 'write_file'>
