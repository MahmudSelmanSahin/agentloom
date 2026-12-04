import { join } from 'node:path'
import { app, BrowserWindow, session } from 'electron'
import { AgentsRepository } from './agents'
import { createKeychainCipher, createTestCipher } from './cipher'
import { ChatService } from './chat'
import { ClaudeAccount } from './claude'
import { openDatabase } from './db/client'
import { registerIpcHandlers } from './ipc'
import { OllamaAccount } from './ollama'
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
  // Deny every permission request (camera, notifications, …) until a feature needs one.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) =>
    callback(false)
  )

  const database = openDatabase(join(app.getPath('userData'), 'agentloom.db'))
  const settings = new SettingsStore(database.db)
  // E2E tests use fake keys and may run on CI machines without a keychain.
  const cipher =
    process.env['AGENTLOOM_FAKE_PROVIDER'] === '1' ? createTestCipher() : createKeychainCipher()
  const claude = new ClaudeAccount(settings, cipher)
  const agents = new AgentsRepository(database.db)
  const workspaces = new WorkspaceAccess(agents)
  const ollama = new OllamaAccount(settings)
  const chat = new ChatService(claude, ollama, workspaces)
  registerIpcHandlers({ agents, settings, claude, ollama, chat, workspaces })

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
