import { homedir } from 'node:os'
import { join } from 'node:path'
import { app, BrowserWindow, session } from 'electron'
import { AgentsRepository } from './agents'
import { createKeychainCipher, createTestCipher } from './cipher'
import { ChatService } from './chat'
import { ClaudeAccount } from './claude'
import { Connections } from './connections'
import { openDatabase } from './db/client'
import { FlowsRepository } from './flows'
import { registerIpcHandlers } from './ipc'
import { OllamaAccount } from './ollama'
import { mcpLaunch } from './mcp/config'
import { claudeDesktopConfigPath } from './mcp/paths'
import { SettingsStore } from './settings'
import { WorkspaceAccess } from './workspaces'
import { createMainWindow } from './window'

app.setName('Agentloom')

// Tests point the app at a throwaway data folder.
const userDataDir = process.env['AGENTLOOM_USER_DATA']
if (userDataDir) app.setPath('userData', userDataDir)

// Only one copy of the app runs at a time.
if (!app.requestSingleInstanceLock()) {
  app.quit()
}

void app.whenReady().then(() => {
  // Deny every permission request (camera, notifications, …) except writing text to the
  // clipboard, which the Copy buttons need. Reading the clipboard stays denied.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) =>
    callback(permission === 'clipboard-sanitized-write')
  )

  const database = openDatabase(join(app.getPath('userData'), 'agentloom.db'))
  const settings = new SettingsStore(database.db)
  // E2E tests use fake keys and may run on CI machines without a keychain.
  const cipher =
    process.env['AGENTLOOM_FAKE_PROVIDER'] === '1' ? createTestCipher() : createKeychainCipher()
  const claude = new ClaudeAccount(settings, cipher)
  const agents = new AgentsRepository(database.db)
  const flows = new FlowsRepository(database.db)
  const workspaces = new WorkspaceAccess(agents)
  const ollama = new OllamaAccount(settings)
  const chat = new ChatService(claude, ollama, workspaces)
  // Tests point Claude Desktop's settings file and the home folder at temp folders.
  const testHome =
    process.env['AGENTLOOM_FAKE_PROVIDER'] === '1' ? process.env['AGENTLOOM_TEST_HOME'] : undefined
  const home = testHome || homedir()
  const connections = new Connections(
    mcpLaunch(process.execPath, join(__dirname, 'mcp.js'), app.getPath('userData')),
    // APPDATA and XDG_CONFIG_HOME would lead out of the test home.
    claudeDesktopConfigPath(process.platform, testHome ? {} : process.env, home)
  )
  registerIpcHandlers({
    agents,
    flows,
    settings,
    claude,
    ollama,
    chat,
    workspaces,
    connections,
    home
  })

  let win = createMainWindow()

  app.on('second-instance', () => {
    if (win.isMinimized()) win.restore()
    win.focus()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) win = createMainWindow()
  })

  app.on('will-quit', () => {
    chat.cancelAll()
    database.close()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
