import { app, BrowserWindow, dialog, ipcMain, nativeTheme, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { agentIdSchema, agentInputSchema, agentUpdateSchema } from '@shared/agents'
import { flowIdSchema, flowInputSchema, flowUpdateSchema } from '@shared/flows'
import {
  IpcChannel,
  apiKeySchema,
  approvalSchema,
  appInfoSchema,
  chatIdSchema,
  chatStartSchema,
  exportRequestSchema,
  ollamaUrlSchema,
  preferencesSchema,
  themeSourceSchema,
  type AppInfo,
  type KeyTestResult,
  type Preferences
} from '@shared/ipc'
import { DEFAULT_MODEL, knownModels, type ModelInfo } from '@shared/models'
import type { AgentsRepository } from './agents'
import type { ChatService } from './chat'
import type { ClaudeAccount } from './claude'
import type { Connections } from './connections'
import { exportSubagent } from './mcp/export'
import { ConfigFileError } from './mcp/config'
import type { FlowsRepository } from './flows'
import type { OllamaAccount } from './ollama'
import { ProviderError } from './providers/types'
import type { SettingsStore } from './settings'
import type { WorkspaceAccess } from './workspaces'

export interface Services {
  agents: AgentsRepository
  flows: FlowsRepository
  settings: SettingsStore
  claude: ClaudeAccount
  ollama: OllamaAccount
  chat: ChatService
  connections: Connections
  /** Home folder for user-level Claude Code subagents (tests use a temp folder). */
  home: string
  workspaces: WorkspaceAccess
}

const PREFERENCES = 'preferences'

async function readPreferences(settings: SettingsStore): Promise<Preferences> {
  const saved = (await settings.get<Partial<Preferences>>(PREFERENCES)) ?? {}
  return preferencesSchema.parse({ defaultModel: DEFAULT_MODEL, onboardingDone: false, ...saved })
}

/** Registers a handler whose input is parsed with `schema` before use. */
function handle<S extends z.ZodType, R>(
  channel: string,
  schema: S,
  handler: (input: z.infer<S>, event: IpcMainInvokeEvent) => R
): void {
  ipcMain.handle(channel, (event, input: unknown) => handler(schema.parse(input), event))
}

export function registerIpcHandlers(services: Services): void {
  const { agents, flows, settings, claude, ollama, chat, workspaces, connections, home } = services

  const assertWorkspace = async (folder: string | null) => {
    if (!(await workspaces.isAllowed(folder))) throw new Error('workspace_not_allowed')
  }

  ipcMain.handle(IpcChannel.appGetInfo, (): AppInfo => {
    return appInfoSchema.parse({
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform
    })
  })

  handle(IpcChannel.themeSet, themeSourceSchema, (source) => {
    nativeTheme.themeSource = source
  })

  // Agents
  ipcMain.handle(IpcChannel.agentsList, () => agents.list())
  handle(IpcChannel.agentsGet, agentIdSchema, (id) => agents.get(id))
  handle(IpcChannel.agentsCreate, agentInputSchema, async (input) => {
    await assertWorkspace(input.workspacePath)
    return agents.create(input)
  })
  handle(IpcChannel.agentsUpdate, agentUpdateSchema, async ({ id, input }) => {
    await assertWorkspace(input.workspacePath)
    return agents.update(id, input)
  })
  handle(
    IpcChannel.agentsDuplicate,
    z.object({ id: agentIdSchema, suffix: z.string().max(20) }),
    ({ id, suffix }) => agents.duplicate(id, suffix)
  )
  handle(IpcChannel.agentsDelete, agentIdSchema, (id) => agents.remove(id))
  handle(
    IpcChannel.agentsExportClaudeCode,
    exportRequestSchema,
    async ({ id, target, overwrite }) => {
      const agent = await agents.get(id)
      if (!agent) throw new Error('not_found')
      return exportSubagent(agent, target, overwrite, home)
    }
  )

  // Flows
  ipcMain.handle(IpcChannel.flowsList, () => flows.list())
  handle(IpcChannel.flowsGet, flowIdSchema, (id) => flows.get(id))
  handle(IpcChannel.flowsCreate, flowInputSchema, (input) => flows.create(input))
  handle(IpcChannel.flowsUpdate, flowUpdateSchema, ({ id, patch }) => flows.update(id, patch))
  handle(
    IpcChannel.flowsDuplicate,
    z.object({ id: flowIdSchema, suffix: z.string().max(20) }),
    ({ id, suffix }) => flows.duplicate(id, suffix)
  )
  handle(IpcChannel.flowsDelete, flowIdSchema, (id) => flows.remove(id))

  // Connecting Agentloom's MCP server to Claude.
  const configError = (error: unknown) => {
    throw new Error(error instanceof ConfigFileError ? 'config_invalid' : 'unknown')
  }
  ipcMain.handle(IpcChannel.connectionsStatus, () => connections.status())
  ipcMain.handle(IpcChannel.connectionsDesktopAdd, () =>
    connections.addToDesktop().catch(configError)
  )
  ipcMain.handle(IpcChannel.connectionsDesktopRemove, () =>
    connections.removeFromDesktop().catch(configError)
  )

  // Claude account. The key goes in; only a status comes back out.
  ipcMain.handle(IpcChannel.claudeStatus, () => claude.status())
  handle(IpcChannel.claudeSetKey, apiKeySchema, (key) => claude.setKey(key))
  ipcMain.handle(IpcChannel.claudeClearKey, () => claude.clearKey())
  handle(IpcChannel.claudeTestKey, apiKeySchema.optional(), async (key): Promise<KeyTestResult> => {
    try {
      const provider = await claude.provider(key)
      return { ok: true, models: await provider.listModels() }
    } catch (error) {
      return { ok: false, code: error instanceof ProviderError ? error.code : 'unknown' }
    }
  })
  ipcMain.handle(IpcChannel.claudeModels, async (): Promise<ModelInfo[]> => {
    try {
      const models = await (await claude.provider()).listModels()
      return models.length > 0 ? models : knownModels
    } catch {
      return knownModels
    }
  })

  // Ollama: a local server, so only its address is stored.
  ipcMain.handle(IpcChannel.ollamaGetUrl, () => ollama.url())
  handle(IpcChannel.ollamaSetUrl, ollamaUrlSchema, (url) => ollama.setUrl(url))
  handle(IpcChannel.ollamaTest, ollamaUrlSchema.optional(), async (url): Promise<KeyTestResult> => {
    try {
      const provider = await ollama.provider(url)
      return { ok: true, models: await provider.listModels() }
    } catch (error) {
      return { ok: false, code: error instanceof ProviderError ? error.code : 'unknown' }
    }
  })
  ipcMain.handle(IpcChannel.ollamaModels, async (): Promise<ModelInfo[]> => {
    try {
      return await (await ollama.provider()).listModels()
    } catch {
      return []
    }
  })

  // Preferences
  ipcMain.handle(IpcChannel.preferencesGet, () => readPreferences(settings))
  handle(IpcChannel.preferencesSet, preferencesSchema.partial(), async (patch) => {
    const next = { ...(await readPreferences(settings)), ...patch }
    await settings.set(PREFERENCES, next)
    return next
  })

  // Test chat: the reply streams back on `chat:event`.
  handle(IpcChannel.chatStart, chatStartSchema, (request, event) => {
    const sender = event.sender
    void chat.start(request, (chatEvent) => {
      if (!sender.isDestroyed()) sender.send(IpcChannel.chatEvent, chatEvent)
    })
  })
  handle(IpcChannel.chatCancel, chatIdSchema, (chatId) => chat.cancel(chatId))
  handle(IpcChannel.chatApprove, approvalSchema, (approval) => chat.approve(approval))

  // Working folders can only come from the system dialog.
  ipcMain.handle(IpcChannel.dialogPickFolder, async (event): Promise<string | null> => {
    // E2E tests can't click through the system dialog; they name their folder instead.
    const testFolder = process.env['AGENTLOOM_TEST_FOLDER']
    if (process.env['AGENTLOOM_FAKE_PROVIDER'] === '1' && testFolder) {
      workspaces.grant(testFolder)
      return testFolder
    }
    const window = BrowserWindow.fromWebContents(event.sender)
    const options = {
      properties: ['openDirectory', 'createDirectory']
    } as Electron.OpenDialogOptions
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    const folder = result.canceled ? undefined : result.filePaths[0]
    if (!folder) return null
    workspaces.grant(folder)
    return folder
  })
}
