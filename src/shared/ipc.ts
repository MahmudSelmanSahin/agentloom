import { z } from 'zod'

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

export const IpcChannel = {
  appGetInfo: 'app:get-info',
  themeSet: 'theme:set'
} as const

export interface AgentloomApi {
  getAppInfo(): Promise<AppInfo>
  setThemeSource(source: ThemeSource): Promise<void>
}
