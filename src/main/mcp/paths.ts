import { homedir } from 'node:os'
import { join } from 'node:path'

type Env = Record<string, string | undefined>

/** Where Electron keeps Agentloom's data, for the MCP server that runs without Electron. */
export function userDataDir(platform: NodeJS.Platform, env: Env, home = homedir()): string {
  if (env['AGENTLOOM_USER_DATA']) return env['AGENTLOOM_USER_DATA']
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', 'Agentloom')
  if (platform === 'win32')
    return join(env['APPDATA'] ?? join(home, 'AppData', 'Roaming'), 'Agentloom')
  return join(env['XDG_CONFIG_HOME'] ?? join(home, '.config'), 'Agentloom')
}

/** Claude Desktop's MCP settings file. */
export function claudeDesktopConfigPath(
  platform: NodeJS.Platform,
  env: Env,
  home = homedir()
): string {
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
  }
  if (platform === 'win32') {
    return join(
      env['APPDATA'] ?? join(home, 'AppData', 'Roaming'),
      'Claude',
      'claude_desktop_config.json'
    )
  }
  return join(
    env['XDG_CONFIG_HOME'] ?? join(home, '.config'),
    'Claude',
    'claude_desktop_config.json'
  )
}
