import { contextBridge, ipcRenderer } from 'electron'
import { z } from 'zod'
import { agentInputSchema, agentSchema } from '@shared/agents'
import { flowInputSchema, flowPatchSchema, flowSchema } from '@shared/flows'
import {
  IpcChannel,
  appInfoSchema,
  approvalSchema,
  chatEventSchema,
  chatStartSchema,
  claudeStatusSchema,
  connectionsStatusSchema,
  exportRequestSchema,
  exportResultSchema,
  keyTestResultSchema,
  ollamaUrlSchema,
  preferencesSchema,
  themeSourceSchema,
  type AgentloomApi,
  type ChatEvent
} from '@shared/ipc'
import { modelInfoSchema } from '@shared/models'

const invoke = async <S extends z.ZodType>(
  schema: S,
  channel: string,
  input?: unknown
): Promise<z.infer<S>> => schema.parse(await ipcRenderer.invoke(channel, input))

const api: AgentloomApi = {
  getAppInfo: () => invoke(appInfoSchema, IpcChannel.appGetInfo),
  setThemeSource: async (source) => {
    await ipcRenderer.invoke(IpcChannel.themeSet, themeSourceSchema.parse(source))
  },

  agents: {
    list: () => invoke(z.array(agentSchema), IpcChannel.agentsList),
    get: (id) => invoke(agentSchema.nullable(), IpcChannel.agentsGet, id),
    create: (input) => invoke(agentSchema, IpcChannel.agentsCreate, agentInputSchema.parse(input)),
    update: (id, input) =>
      invoke(agentSchema, IpcChannel.agentsUpdate, { id, input: agentInputSchema.parse(input) }),
    duplicate: (id, suffix) => invoke(agentSchema, IpcChannel.agentsDuplicate, { id, suffix }),
    remove: async (id) => {
      await ipcRenderer.invoke(IpcChannel.agentsDelete, id)
    },
    exportToClaudeCode: (id, target, overwrite) =>
      invoke(
        exportResultSchema,
        IpcChannel.agentsExportClaudeCode,
        exportRequestSchema.parse({ id, target, overwrite })
      )
  },

  flows: {
    list: () => invoke(z.array(flowSchema), IpcChannel.flowsList),
    get: (id) => invoke(flowSchema.nullable(), IpcChannel.flowsGet, id),
    create: (input) => invoke(flowSchema, IpcChannel.flowsCreate, flowInputSchema.parse(input)),
    update: (id, patch) =>
      invoke(flowSchema, IpcChannel.flowsUpdate, { id, patch: flowPatchSchema.parse(patch) }),
    duplicate: (id, suffix) => invoke(flowSchema, IpcChannel.flowsDuplicate, { id, suffix }),
    remove: async (id) => {
      await ipcRenderer.invoke(IpcChannel.flowsDelete, id)
    }
  },

  connections: {
    status: () => invoke(connectionsStatusSchema, IpcChannel.connectionsStatus),
    addToDesktop: () => invoke(connectionsStatusSchema, IpcChannel.connectionsDesktopAdd),
    removeFromDesktop: () => invoke(connectionsStatusSchema, IpcChannel.connectionsDesktopRemove)
  },

  claude: {
    status: () => invoke(claudeStatusSchema, IpcChannel.claudeStatus),
    testKey: (key) => invoke(keyTestResultSchema, IpcChannel.claudeTestKey, key),
    setKey: (key) => invoke(claudeStatusSchema, IpcChannel.claudeSetKey, key),
    clearKey: () => invoke(claudeStatusSchema, IpcChannel.claudeClearKey),
    models: () => invoke(z.array(modelInfoSchema), IpcChannel.claudeModels)
  },

  ollama: {
    url: () => invoke(z.string(), IpcChannel.ollamaGetUrl),
    setUrl: (url) => invoke(z.string(), IpcChannel.ollamaSetUrl, ollamaUrlSchema.parse(url)),
    test: (url) =>
      invoke(
        keyTestResultSchema,
        IpcChannel.ollamaTest,
        url === undefined ? undefined : ollamaUrlSchema.parse(url)
      ),
    models: () => invoke(z.array(modelInfoSchema), IpcChannel.ollamaModels)
  },

  preferences: {
    get: () => invoke(preferencesSchema, IpcChannel.preferencesGet),
    set: (patch) => invoke(preferencesSchema, IpcChannel.preferencesSet, patch)
  },

  dialog: {
    pickFolder: () => invoke(z.string().nullable(), IpcChannel.dialogPickFolder)
  },

  chat: {
    start: async (request) => {
      await ipcRenderer.invoke(IpcChannel.chatStart, chatStartSchema.parse(request))
    },
    cancel: async (chatId) => {
      await ipcRenderer.invoke(IpcChannel.chatCancel, chatId)
    },
    approve: async (approval) => {
      await ipcRenderer.invoke(IpcChannel.chatApprove, approvalSchema.parse(approval))
    },
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: unknown) => {
        const parsed = chatEventSchema.safeParse(payload)
        if (parsed.success) listener(parsed.data as ChatEvent)
      }
      ipcRenderer.on(IpcChannel.chatEvent, handler)
      return () => ipcRenderer.removeListener(IpcChannel.chatEvent, handler)
    }
  }
}

contextBridge.exposeInMainWorld('agentloom', api)
