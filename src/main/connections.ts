import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import {
  addToConfig,
  claudeCodeCommand,
  clientConfigJson,
  desktopState,
  removeFromConfig,
  type DesktopState,
  type McpLaunch
} from './mcp/config'

export interface ConnectionsStatus {
  desktop: { configPath: string; state: DesktopState }
  claudeCodeCommand: string
  clientConfig: string
}

async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/**
 * Connects Agentloom's MCP server to Claude. Claude Desktop's settings file is
 * only changed when the user asks, and a backup is written first.
 */
export class Connections {
  constructor(
    private readonly launch: McpLaunch,
    private readonly desktopConfigPath: string,
    private readonly now: () => number = Date.now
  ) {}

  async status(): Promise<ConnectionsStatus> {
    const text = await readText(this.desktopConfigPath).catch(() => null)
    return {
      desktop: { configPath: this.desktopConfigPath, state: desktopState(text, this.launch) },
      claudeCodeCommand: claudeCodeCommand(this.launch),
      clientConfig: clientConfigJson(this.launch)
    }
  }

  private async rewrite(change: (text: string | null) => string): Promise<void> {
    const text = await readText(this.desktopConfigPath)
    const next = change(text) // throws ConfigFileError before anything is touched
    if (text !== null) {
      await copyFile(
        this.desktopConfigPath,
        `${this.desktopConfigPath}.agentloom-backup-${this.now()}`
      )
    }
    await mkdir(dirname(this.desktopConfigPath), { recursive: true })
    await writeFile(this.desktopConfigPath, next, 'utf8')
  }

  async addToDesktop(): Promise<ConnectionsStatus> {
    await this.rewrite((text) => addToConfig(text, this.launch))
    return this.status()
  }

  async removeFromDesktop(): Promise<ConnectionsStatus> {
    await this.rewrite((text) => removeFromConfig(text))
    return this.status()
  }
}
