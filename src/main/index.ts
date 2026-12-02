import { app, BrowserWindow, session } from 'electron'
import { registerIpcHandlers } from './ipc'
import { createMainWindow } from './window'

app.setName('Agentloom')

// Only one copy of the app runs at a time.
if (!app.requestSingleInstanceLock()) {
  app.quit()
}

void app.whenReady().then(() => {
  // Deny every permission request (camera, notifications, …) until a feature needs one.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) =>
    callback(false)
  )

  registerIpcHandlers()
  let win = createMainWindow()

  app.on('second-instance', () => {
    if (win.isMinimized()) win.restore()
    win.focus()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) win = createMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
