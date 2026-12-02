import { app, ipcMain, nativeTheme } from 'electron'
import { IpcChannel, appInfoSchema, themeSourceSchema, type AppInfo } from '@shared/ipc'

export function registerIpcHandlers(): void {
  ipcMain.handle(IpcChannel.appGetInfo, (): AppInfo => {
    return appInfoSchema.parse({
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform
    })
  })

  ipcMain.handle(IpcChannel.themeSet, (_event, input: unknown): void => {
    nativeTheme.themeSource = themeSourceSchema.parse(input)
  })
}
