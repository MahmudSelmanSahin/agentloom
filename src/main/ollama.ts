import { OLLAMA_DEFAULT_URL } from '@shared/ipc'
import type { ModelInfo } from '@shared/models'
import { FakeProvider } from './providers/fake'
import { OllamaProvider } from './providers/ollama'
import type { Provider } from './providers/types'
import type { SettingsStore } from './settings'

const URL_KEY = 'ollama.url'

/** Local models the fake provider reports in tests. */
export const fakeOllamaModels: ModelInfo[] = [
  { id: 'llama3.2', name: 'llama3.2' },
  { id: 'qwen3', name: 'qwen3' }
]

export type OllamaFactory = (url: string) => Provider

export const ollamaFactory: OllamaFactory = (url) =>
  process.env['AGENTLOOM_FAKE_PROVIDER'] === '1'
    ? new FakeProvider('sk-ant-local', fakeOllamaModels)
    : new OllamaProvider(url)

/** Where the Ollama server is. Nothing secret, so it is stored as plain JSON. */
export class OllamaAccount {
  constructor(
    private readonly settings: SettingsStore,
    private readonly createProvider: OllamaFactory = ollamaFactory
  ) {}

  async url(): Promise<string> {
    return (await this.settings.get<string>(URL_KEY)) ?? OLLAMA_DEFAULT_URL
  }

  async setUrl(url: string): Promise<string> {
    await this.settings.set(URL_KEY, url)
    return url
  }

  /** A provider for the given server, or for the saved one when none is given. */
  async provider(url?: string): Promise<Provider> {
    return this.createProvider(url ?? (await this.url()))
  }
}
