import type { ClaudeStatus } from '@shared/ipc'
import { AnthropicProvider } from './providers/anthropic'
import { FakeProvider } from './providers/fake'
import { ProviderError, type Provider } from './providers/types'
import type { SettingsStore } from './settings'

/** Encrypts secrets at rest. In the app this is Electron's safeStorage. */
export interface SecretCipher {
  isAvailable(): boolean
  encrypt(plain: string): Buffer
  decrypt(encrypted: Buffer): string
}

const KEY = 'anthropic.apiKey'
const HINT = 'anthropic.apiKeyHint'

export type ProviderFactory = (apiKey: string) => Provider

export const providerFactory: ProviderFactory = (apiKey) =>
  process.env['AGENTLOOM_FAKE_PROVIDER'] === '1'
    ? new FakeProvider(apiKey)
    : new AnthropicProvider(apiKey)

/**
 * Owns the Anthropic API key. The key is encrypted before it is stored and
 * never leaves the main process; the renderer only sees its last 4 characters.
 */
export class ClaudeAccount {
  constructor(
    private readonly settings: SettingsStore,
    private readonly cipher: SecretCipher,
    private readonly createProvider: ProviderFactory = providerFactory
  ) {}

  async status(): Promise<ClaudeStatus> {
    const hint = (await this.settings.get<string>(HINT)) ?? null
    const stored = await this.settings.get<string>(KEY)
    return {
      configured: stored !== undefined,
      hint,
      encryptionAvailable: this.cipher.isAvailable()
    }
  }

  async setKey(apiKey: string): Promise<ClaudeStatus> {
    if (!this.cipher.isAvailable()) throw new ProviderError('encryption_unavailable')
    const encrypted = this.cipher.encrypt(apiKey).toString('base64')
    await this.settings.set(KEY, encrypted)
    await this.settings.set(HINT, apiKey.slice(-4))
    return this.status()
  }

  async clearKey(): Promise<ClaudeStatus> {
    await this.settings.delete(KEY)
    await this.settings.delete(HINT)
    return this.status()
  }

  private async savedKey(): Promise<string | null> {
    const stored = await this.settings.get<string>(KEY)
    if (stored === undefined || !this.cipher.isAvailable()) return null
    return this.cipher.decrypt(Buffer.from(stored, 'base64'))
  }

  /** A provider for the given key, or for the saved key when none is given. */
  async provider(apiKey?: string): Promise<Provider> {
    const key = apiKey ?? (await this.savedKey())
    if (!key) throw new ProviderError('not_configured')
    return this.createProvider(key)
  }
}
