import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannel, appInfoSchema, themeSourceSchema, type AgentloomApi } from '@shared/ipc'

const api: AgentloomApi = {
  async getAppInfo() {
    return appInfoSchema.parse(await ipcRenderer.invoke(IpcChannel.appGetInfo))
  },
  async setThemeSource(source) {
    await ipcRenderer.invoke(IpcChannel.themeSet, themeSourceSchema.parse(source))
  }
}

contextBridge.exposeInMainWorld('agentloom', api)
