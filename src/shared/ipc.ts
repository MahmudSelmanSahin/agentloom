import { z } from 'zod'
import { effortSchema, type Agent, type AgentInput } from './agents'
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
  'unknown'
])
export type ErrorCode = z.infer<typeof errorCodeSchema>

export const keyTestResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), models: z.array(modelInfoSchema) }),
  z.object({ ok: z.literal(false), code: errorCodeSchema })
])
export type KeyTestResult = z.infer<typeof keyTestResultSchema>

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

export const chatStartSchema = z.object({
  chatId: chatIdSchema,
  agent: z.object({
    systemPrompt: z.string().max(8000),
    model: z.string().min(1),
    effort: effortSchema
  }),
  messages: z.array(chatMessageSchema).min(1).max(200)
})
export type ChatStart = z.infer<typeof chatStartSchema>

export const chatEventSchema = z.discriminatedUnion('type', [
  z.object({ chatId: chatIdSchema, type: z.literal('text'), text: z.string() }),
  z.object({
    chatId: chatIdSchema,
    type: z.literal('done'),
    stopReason: z.string().nullable(),
    model: z.string(),
    usage: usageSchema,
    durationMs: z.number()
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
  claudeStatus: 'claude:status',
  claudeSetKey: 'claude:set-key',
  claudeTestKey: 'claude:test-key',
  claudeClearKey: 'claude:clear-key',
  claudeModels: 'claude:models',
  preferencesGet: 'preferences:get',
  preferencesSet: 'preferences:set',
  chatStart: 'chat:start',
  chatCancel: 'chat:cancel',
  chatEvent: 'chat:event'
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
  }

  claude: {
    status(): Promise<ClaudeStatus>
    /** Checks a key without saving it. Omit the key to check the saved one. */
    testKey(key?: string): Promise<KeyTestResult>
    setKey(key: string): Promise<ClaudeStatus>
    clearKey(): Promise<ClaudeStatus>
    models(): Promise<ModelInfo[]>
  }

  preferences: {
    get(): Promise<Preferences>
    set(patch: Partial<Preferences>): Promise<Preferences>
  }

  chat: {
    start(request: ChatStart): Promise<void>
    cancel(chatId: string): Promise<void>
    /** Subscribes to streamed chat events. Returns an unsubscribe function. */
    onEvent(listener: (event: ChatEvent) => void): () => void
  }
}
