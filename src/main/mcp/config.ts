/** How an MCP client starts the Agentloom server. */
export interface McpLaunch {
  command: string
  args: string[]
  env: Record<string, string>
}

export const SERVER_NAME = 'agentloom'

/**
 * The app's own executable in Node mode runs the bundled MCP script, so users
 * need nothing else installed.
 */
export function mcpLaunch(execPath: string, scriptPath: string, userData: string): McpLaunch {
  return {
    command: execPath,
    args: [scriptPath, '--user-data', userData],
    env: { ELECTRON_RUN_AS_NODE: '1' }
  }
}

const quote = (value: string) => `"${value.replaceAll('"', '\\"')}"`

/** One command that registers the server with Claude Code for all projects. */
export function claudeCodeCommand(launch: McpLaunch): string {
  const env = Object.entries(launch.env).map(([key, value]) => `--env ${key}=${value}`)
  // An option must sit between --env and the server name, or the name is read as a pair.
  return [
    'claude mcp add --scope user',
    ...env,
    '--transport stdio',
    SERVER_NAME,
    '--',
    quote(launch.command),
    ...launch.args.map((arg) => (arg.startsWith('--') ? arg : quote(arg)))
  ].join(' ')
}

/** The `mcpServers` entry other clients (and Claude Desktop) understand. */
export function clientConfigJson(launch: McpLaunch): string {
  return JSON.stringify({ mcpServers: { [SERVER_NAME]: launch } }, null, 2)
}

export class ConfigFileError extends Error {
  constructor() {
    super('config_invalid')
    this.name = 'ConfigFileError'
  }
}

/** Parses a client config file; `null` text means the file doesn't exist yet. */
function parseConfig(text: string | null): Record<string, unknown> {
  if (text === null || text.trim() === '') return {}
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new ConfigFileError()
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ConfigFileError()
  }
  const servers = (value as Record<string, unknown>)['mcpServers']
  if (
    servers !== undefined &&
    (typeof servers !== 'object' || servers === null || Array.isArray(servers))
  ) {
    throw new ConfigFileError()
  }
  return value as Record<string, unknown>
}

/** Adds or replaces the Agentloom server, keeping every other setting. */
export function addToConfig(text: string | null, launch: McpLaunch): string {
  const config = parseConfig(text)
  const servers = { ...((config['mcpServers'] as Record<string, unknown>) ?? {}) }
  servers[SERVER_NAME] = launch
  return `${JSON.stringify({ ...config, mcpServers: servers }, null, 2)}\n`
}

/** Removes the Agentloom server, keeping every other setting. */
export function removeFromConfig(text: string | null): string {
  const config = parseConfig(text)
  const servers = { ...((config['mcpServers'] as Record<string, unknown>) ?? {}) }
  delete servers[SERVER_NAME]
  return `${JSON.stringify({ ...config, mcpServers: servers }, null, 2)}\n`
}

export type DesktopState = 'missing' | 'added' | 'outdated'

/** Whether the file has our server, and whether it still points at this copy of the app. */
export function desktopState(text: string | null, launch: McpLaunch): DesktopState {
  let config: Record<string, unknown>
  try {
    config = parseConfig(text)
  } catch {
    return 'missing'
  }
  const entry = (config['mcpServers'] as Record<string, unknown> | undefined)?.[SERVER_NAME]
  if (!entry) return 'missing'
  return JSON.stringify(entry) === JSON.stringify(launch) ? 'added' : 'outdated'
}
