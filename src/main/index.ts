import { join } from 'node:path'
import { app, BrowserWindow, safeStorage, session } from 'electron'
import { AgentsRepository } from './agents'
import { ChatService } from './chat'
import { ClaudeAccount } from './claude'
import { openDatabase } from './db/client'
import { registerIpcHandlers } from './ipc'
import { SettingsStore } from './settings'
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
  const claude = new ClaudeAccount(settings, {
    isAvailable: keychainAvailable,
    encrypt: (plain) => safeStorage.encryptString(plain),
    decrypt: (encrypted) => safeStorage.decryptString(encrypted)
  })
  const chat = new ChatService(claude)
  registerIpcHandlers({ agents: new AgentsRepository(database.db), settings, claude, chat })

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

/**
 * On Linux without a secret service, safeStorage falls back to a fixed
 * password ("basic_text"), which is not real protection. Treat that as
 * unavailable, except in tests that run with fake keys.
 */
function keychainAvailable(): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false
  if (process.platform !== 'linux') return true
  return (
    safeStorage.getSelectedStorageBackend() !== 'basic_text' ||
    process.env['AGENTLOOM_FAKE_PROVIDER'] === '1'
  )
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
