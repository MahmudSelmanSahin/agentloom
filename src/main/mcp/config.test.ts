import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Connections } from '../connections'
import {
  addToConfig,
  claudeCodeCommand,
  ConfigFileError,
  desktopState,
  mcpLaunch,
  removeFromConfig
} from './config'
import { claudeDesktopConfigPath, userDataDir } from './paths'

const launch = mcpLaunch('/Apps/Agentloom', '/Apps/out/main/mcp.js', '/data/Agentloom')

describe('client config', () => {
  it('adds the server and keeps everything else', () => {
    const before = JSON.stringify({
      theme: 'dark',
      mcpServers: { other: { command: 'npx', args: ['x'] } }
    })
    const after = JSON.parse(addToConfig(before, launch))
    expect(after.theme).toBe('dark')
    expect(after.mcpServers.other).toEqual({ command: 'npx', args: ['x'] })
    expect(after.mcpServers.agentloom).toEqual({
      command: '/Apps/Agentloom',
      args: ['/Apps/out/main/mcp.js', '--user-data', '/data/Agentloom'],
      env: { ELECTRON_RUN_AS_NODE: '1' }
    })
  })

  it('creates the file content when there is none', () => {
    expect(JSON.parse(addToConfig(null, launch)).mcpServers.agentloom).toBeDefined()
    expect(JSON.parse(addToConfig('  ', launch)).mcpServers.agentloom).toBeDefined()
  })

  it('refuses files that are not a JSON object', () => {
    for (const bad of ['{ nope', '[]', '{"mcpServers": []}']) {
      expect(() => addToConfig(bad, launch)).toThrow(ConfigFileError)
    }
  })

  it('removes only the Agentloom server', () => {
    const text = addToConfig(JSON.stringify({ mcpServers: { other: { command: 'x' } } }), launch)
    expect(JSON.parse(removeFromConfig(text)).mcpServers).toEqual({ other: { command: 'x' } })
  })

  it('tells whether the server is added for this copy of the app', () => {
    expect(desktopState(null, launch)).toBe('missing')
    expect(desktopState(addToConfig(null, launch), launch)).toBe('added')
    const moved = mcpLaunch('/Other/Agentloom', '/Other/mcp.js', '/data/Agentloom')
    expect(desktopState(addToConfig(null, moved), launch)).toBe('outdated')
    expect(desktopState('{ broken', launch)).toBe('missing')
  })

  it('builds a Claude Code command with the env option before the name', () => {
    expect(claudeCodeCommand(launch)).toBe(
      'claude mcp add --scope user --env ELECTRON_RUN_AS_NODE=1 --transport stdio agentloom -- "/Apps/Agentloom" "/Apps/out/main/mcp.js" --user-data "/data/Agentloom"'
    )
  })

  it('knows where Claude Desktop and Agentloom keep their files', () => {
    expect(claudeDesktopConfigPath('darwin', {}, '/Users/me')).toBe(
      '/Users/me/Library/Application Support/Claude/claude_desktop_config.json'
    )
    expect(
      claudeDesktopConfigPath('win32', { APPDATA: 'C:/Users/me/AppData/Roaming' }, 'C:/Users/me')
    ).toBe(path.join('C:/Users/me/AppData/Roaming', 'Claude', 'claude_desktop_config.json'))
    expect(userDataDir('linux', {}, '/home/me')).toBe('/home/me/.config/Agentloom')
    expect(userDataDir('darwin', { AGENTLOOM_USER_DATA: '/tmp/x' }, '/Users/me')).toBe('/tmp/x')
  })
})

describe('Connections', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'agentloom-conn-'))
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  it('backs up an existing file before changing it', async () => {
    const file = path.join(dir, 'Claude', 'claude_desktop_config.json')
    const connections = new Connections(launch, file, () => 42)
    expect((await connections.addToDesktop()).desktop.state).toBe('added')
    // No file existed, so there was nothing to back up.
    expect(await readdir(path.dirname(file))).toEqual(['claude_desktop_config.json'])

    expect((await connections.removeFromDesktop()).desktop.state).toBe('missing')
    expect(await readdir(path.dirname(file))).toContain(
      'claude_desktop_config.json.agentloom-backup-42'
    )
  })

  it('leaves a broken file untouched', async () => {
    const file = path.join(dir, 'claude_desktop_config.json')
    await writeFile(file, '{ broken')
    await expect(new Connections(launch, file).addToDesktop()).rejects.toThrow(ConfigFileError)
    expect(await readFile(file, 'utf8')).toBe('{ broken')
    expect(await readdir(dir)).toEqual(['claude_desktop_config.json'])
  })
})
