import { z } from 'zod'
import { agentInputSchema, type Agent, type AgentInput } from './agents'
import type { Flow, FlowInput, FlowPatch } from './flows'
import { modelInfoSchema, usageSchema, type ModelInfo } from './models'

/**
 * Every channel between the renderer and the main process is declared here.
 * Inputs and outputs are validated with Zod on both sides of the bridge.
 */
export const appInfoSchema = z.object({
  name: z.string(),
  version: z.string(),
  platform: z.enum(['darwin', 'win32', 'linux'])
})
export type AppInfo = z.infer<typeof appInfoSchema>

export const themeSourceSchema = z.enum(['system', 'light', 'dark'])
export type ThemeSource = z.infer<typeof themeSourceSchema>

/** What the renderer may know about the API key: never the key itself. */
export const claudeStatusSchema = z.object({
  configured: z.boolean(),
  hint: z.string().nullable(),
  encryptionAvailable: z.boolean()
})
export type ClaudeStatus = z.infer<typeof claudeStatusSchema>

export const apiKeySchema = z.string().trim().min(20).max(300)

export const errorCodeSchema = z.enum([
  'invalid_key',
  'rate_limited',
  'overloaded',
  'network',
  'not_configured',
  'encryption_unavailable',
  'workspace_not_allowed',
  'workspace_missing',
  'ollama_unreachable',
  'model_not_found',
  'model_no_tools',
  'config_invalid',
  'unknown'
])
export type ErrorCode = z.infer<typeof errorCodeSchema>

export const keyTestResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), models: z.array(modelInfoSchema) }),
  z.object({ ok: z.literal(false), code: errorCodeSchema })
])
export type KeyTestResult = z.infer<typeof keyTestResultSchema>

/** Address of the Ollama server. Only http(s) URLs are accepted. */
export const OLLAMA_DEFAULT_URL = 'http://localhost:11434'
export const ollamaUrlSchema = z
  .string()
  .trim()
  .max(300)
  .refine((value) => {
    try {
      const url = new URL(value)
      return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username
    } catch {
      return false
    }
  }, 'invalid_url')

/** True when the URL points at this computer. */
export function isLocalUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
  } catch {
    return false
  }
}

/** How Agentloom is connected to Claude through its MCP server. */
export const connectionsStatusSchema = z.object({
  desktop: z.object({
    configPath: z.string(),
    /** `outdated`: added, but by another copy of the app (moved or reinstalled). */
    state: z.enum(['missing', 'added', 'outdated'])
  }),
  claudeCodeCommand: z.string(),
  clientConfig: z.string()
})
export type ConnectionsStatus = z.infer<typeof connectionsStatusSchema>

export const exportTargetSchema = z.enum(['workspace', 'user'])
export type ExportTarget = z.infer<typeof exportTargetSchema>

export const exportRequestSchema = z.object({
  id: z.string().min(1).max(40),
  target: exportTargetSchema,
  overwrite: z.boolean()
})

export const exportResultSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('written'), path: z.string() }),
  z.object({ status: z.literal('exists'), path: z.string(), ours: z.boolean() }),
  z.object({ status: z.literal('no_workspace') })
])
export type ExportResult = z.infer<typeof exportResultSchema>

export const preferencesSchema = z.object({
  defaultModel: z.string(),
  onboardingDone: z.boolean()
})
export type Preferences = z.infer<typeof preferencesSchema>

export const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(100_000)
})
export type ChatMessage = z.infer<typeof chatMessageSchema>

export const chatIdSchema = z.string().min(1).max(40)

/** The agent settings a chat runs with (saved or not). */
export const chatAgentSchema = agentInputSchema.pick({
  name: true,
  systemPrompt: true,
  provider: true,
  model: true,
  effort: true,
  maxSteps: true,
  maxCostUsd: true,
  tools: true,
  workspacePath: true,
  confirmWrites: true
})
export type ChatAgent = z.infer<typeof chatAgentSchema>

export const chatStartSchema = z.object({
  chatId: chatIdSchema,
  agent: chatAgentSchema,
  messages: z.array(chatMessageSchema).min(1).max(200)
})
export type ChatStart = z.infer<typeof chatStartSchema>

/** Tool names as the model sees them. */
export const toolNameSchema = z.enum([
  'web_search',
  'web_fetch',
  'list_files',
  'read_file',
  'write_file'
])
export type ToolName = z.infer<typeof toolNameSchema>

export const sourceSchema = z.object({ url: z.string(), title: z.string() })
export type Source = z.infer<typeof sourceSchema>

/** Why a run ended: the model's own stop reason, or a limit we enforced. */
export const stopReasonSchema = z.string().nullable()

export const approvalSchema = z.object({
  chatId: chatIdSchema,
  callId: z.string().min(1).max(100),
  approved: z.boolean()
})
export type Approval = z.infer<typeof approvalSchema>

export const chatEventSchema = z.discriminatedUnion('type', [
  z.object({ chatId: chatIdSchema, type: z.literal('text'), text: z.string() }),
  z.object({
    chatId: chatIdSchema,
    type: z.literal('done'),
    stopReason: stopReasonSchema,
    model: z.string(),
    usage: usageSchema,
    durationMs: z.number(),
    steps: z.number(),
    webSearches: z.number(),
    costUsd: z.number().nullable(),
    sources: z.array(sourceSchema)
  }),
  z.object({
    chatId: chatIdSchema,
    type: z.literal('tool_call'),
    callId: z.string(),
    tool: toolNameSchema,
    /** Short description of the input, e.g. the query, URL or path. */
    detail: z.string()
  }),
  z.object({
    chatId: chatIdSchema,
    type: z.literal('tool_result'),
    callId: z.string(),
    ok: z.boolean(),
    /** Short description of the outcome, e.g. "5 results" or an error. */
    detail: z.string()
  }),
  z.object({
    chatId: chatIdSchema,
    type: z.literal('approval'),
    callId: z.string(),
    path: z.string(),
    preview: z.string(),
    lines: z.number()
  }),
  z.object({ chatId: chatIdSchema, type: z.literal('error'), code: errorCodeSchema }),
  z.object({ chatId: chatIdSchema, type: z.literal('cancelled') })
])
export type ChatEvent = z.infer<typeof chatEventSchema>

export const IpcChannel = {
  appGetInfo: 'app:get-info',
  themeSet: 'theme:set',
  agentsList: 'agents:list',
  agentsGet: 'agents:get',
  agentsCreate: 'agents:create',
  agentsUpdate: 'agents:update',
  agentsDuplicate: 'agents:duplicate',
  agentsDelete: 'agents:delete',
  agentsExportClaudeCode: 'agents:export-claude-code',
  flowsList: 'flows:list',
  flowsGet: 'flows:get',
  flowsCreate: 'flows:create',
  flowsUpdate: 'flows:update',
  flowsDuplicate: 'flows:duplicate',
  flowsDelete: 'flows:delete',
  connectionsStatus: 'connections:status',
  connectionsDesktopAdd: 'connections:desktop-add',
  connectionsDesktopRemove: 'connections:desktop-remove',
  claudeStatus: 'claude:status',
  claudeSetKey: 'claude:set-key',
  claudeTestKey: 'claude:test-key',
  claudeClearKey: 'claude:clear-key',
  claudeModels: 'claude:models',
  ollamaGetUrl: 'ollama:get-url',
  ollamaSetUrl: 'ollama:set-url',
  ollamaTest: 'ollama:test',
  ollamaModels: 'ollama:models',
  preferencesGet: 'preferences:get',
  preferencesSet: 'preferences:set',
  chatStart: 'chat:start',
  chatCancel: 'chat:cancel',
  chatApprove: 'chat:approve',
  chatEvent: 'chat:event',
  dialogPickFolder: 'dialog:pick-folder'
} as const

export interface AgentloomApi {
  getAppInfo(): Promise<AppInfo>
  setThemeSource(source: ThemeSource): Promise<void>

  agents: {
    list(): Promise<Agent[]>
    get(id: string): Promise<Agent | null>
    create(input: AgentInput): Promise<Agent>
    update(id: string, input: AgentInput): Promise<Agent>
    /** `suffix` is appended to the copy's name, e.g. "(copy)". */
    duplicate(id: string, suffix: string): Promise<Agent>
    remove(id: string): Promise<void>
    /** Saves the agent as a Claude Code subagent file. */
    exportToClaudeCode(id: string, target: ExportTarget, overwrite: boolean): Promise<ExportResult>
  }

  flows: {
    list(): Promise<Flow[]>
    get(id: string): Promise<Flow | null>
    create(input: FlowInput): Promise<Flow>
    /** Changes only the given fields. */
    update(id: string, patch: FlowPatch): Promise<Flow>
    duplicate(id: string, suffix: string): Promise<Flow>
    remove(id: string): Promise<void>
  }

  connections: {
    status(): Promise<ConnectionsStatus>
    /** Adds Agentloom to Claude Desktop's MCP servers (backs the file up first). */
    addToDesktop(): Promise<ConnectionsStatus>
    removeFromDesktop(): Promise<ConnectionsStatus>
  }

  claude: {
    status(): Promise<ClaudeStatus>
    /** Checks a key without saving it. Omit the key to check the saved one. */
    testKey(key?: string): Promise<KeyTestResult>
    setKey(key: string): Promise<ClaudeStatus>
    clearKey(): Promise<ClaudeStatus>
    models(): Promise<ModelInfo[]>
  }

  ollama: {
    url(): Promise<string>
    setUrl(url: string): Promise<string>
    /** Checks a server without saving it. Omit the URL to check the saved one. */
    test(url?: string): Promise<KeyTestResult>
    /** Models installed in Ollama, or an empty list when it can't be reached. */
    models(): Promise<ModelInfo[]>
  }

  preferences: {
    get(): Promise<Preferences>
    set(patch: Partial<Preferences>): Promise<Preferences>
  }

  dialog: {
    /** Opens the system folder picker. Resolves to null when cancelled. */
    pickFolder(): Promise<string | null>
  }

  chat: {
    start(request: ChatStart): Promise<void>
    cancel(chatId: string): Promise<void>
    /** Answers a pending write approval. */
    approve(approval: Approval): Promise<void>
    /** Subscribes to streamed chat events. Returns an unsubscribe function. */
    onEvent(listener: (event: ChatEvent) => void): () => void
  }
}
