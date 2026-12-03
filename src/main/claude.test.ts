import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ChatEvent } from '@shared/ipc'
import { ChatService } from './chat'
import { ClaudeAccount, type SecretCipher } from './claude'
import { openDatabase, type Database } from './db/client'
import { FakeProvider } from './providers/fake'
import type { ChatRequest, Provider } from './providers/types'
import { SettingsStore } from './settings'

const KEY = 'sk-ant-api03-secret-value-4f2a'

/** Reversible stand-in for safeStorage so tests can see what gets stored. */
function fakeCipher(available = true): SecretCipher {
  return {
    isAvailable: async () => available,
    encrypt: async (plain) => Buffer.from(`enc:${[...plain].reverse().join('')}`),
    decrypt: async (data) => ({
      plain: [...data.toString().slice(4)].reverse().join(''),
      shouldReEncrypt: false
    })
  }
}

let database: Database
let settings: SettingsStore

beforeEach(() => {
  database = openDatabase(':memory:')
  settings = new SettingsStore(database.db)
})
afterEach(() => database.close())

describe('ClaudeAccount', () => {
  it('stores the key encrypted and only exposes its last 4 characters', async () => {
    const account = new ClaudeAccount(settings, fakeCipher(), (key) => new FakeProvider(key))
    expect(await account.status()).toEqual({
      configured: false,
      hint: null,
      encryptionAvailable: true
    })

    const status = await account.setKey(KEY)
    expect(status).toEqual({ configured: true, hint: '4f2a', encryptionAvailable: true })
    expect(JSON.stringify(status)).not.toContain('secret')

    const stored = await settings.get<string>('anthropic.apiKey')
    expect(stored).toBeDefined()
    expect(stored).not.toContain('secret')
    expect(Buffer.from(stored!, 'base64').toString()).not.toContain(KEY)
  })

  it('creates providers with the saved key', async () => {
    const seen: string[] = []
    const account = new ClaudeAccount(settings, fakeCipher(), (key) => {
      seen.push(key)
      return new FakeProvider(key)
    })
    await expect(account.provider()).rejects.toMatchObject({ code: 'not_configured' })
    await account.setKey(KEY)
    await account.provider()
    expect(seen).toEqual([KEY])
  })

  it('re-encrypts the key when the keychain asks for it', async () => {
    const cipher = fakeCipher()
    const account = new ClaudeAccount(settings, cipher, (key) => new FakeProvider(key))
    await account.setKey(KEY)
    await settings.set('anthropic.apiKey', Buffer.from('enc:old').toString('base64'))
    cipher.decrypt = async () => ({ plain: KEY, shouldReEncrypt: true })
    await account.provider()
    const stored = await settings.get<string>('anthropic.apiKey')
    expect(Buffer.from(stored!, 'base64').toString()).toBe(`enc:${[...KEY].reverse().join('')}`)
  })

  it('refuses to store a key without system encryption', async () => {
    const account = new ClaudeAccount(settings, fakeCipher(false))
    await expect(account.setKey(KEY)).rejects.toMatchObject({ code: 'encryption_unavailable' })
    expect(await settings.get('anthropic.apiKey')).toBeUndefined()
  })

  it('forgets the key when cleared', async () => {
    const account = new ClaudeAccount(settings, fakeCipher())
    await account.setKey(KEY)
    expect(await account.clearKey()).toMatchObject({ configured: false, hint: null })
  })
})

describe('ChatService', () => {
  const agent = {
    systemPrompt: 'Do this: {{task}}',
    model: 'claude-sonnet-5-5',
    effort: 'low' as const
  }

  async function accountWith(provider: Provider) {
    const account = new ClaudeAccount(settings, fakeCipher(), () => provider)
    await account.setKey(KEY)
    return account
  }

  it('streams text and finishes with usage', async () => {
    const chat = new ChatService(await accountWith(new FakeProvider(KEY)))
    const events: ChatEvent[] = []
    await chat.start({ chatId: 'c1', agent, messages: [{ role: 'user', content: 'hello' }] }, (e) =>
      events.push(e)
    )
    const text = events.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join('')
    expect(text).toBe('Fake reply from claude-sonnet-5-5: hello')
    expect(events.at(-1)).toMatchObject({ type: 'done', stopReason: 'end_turn', chatId: 'c1' })
  })

  it('fills {{task}} with the first user message', async () => {
    let request: ChatRequest | undefined
    const provider: Provider = {
      listModels: async () => [],
      streamChat: async (req) => {
        request = req
        return {
          model: req.model,
          stopReason: 'end_turn',
          usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }
        }
      }
    }
    const chat = new ChatService(await accountWith(provider))
    await chat.start(
      { chatId: 'c1', agent, messages: [{ role: 'user', content: 'summarize X' }] },
      () => {}
    )
    expect(request?.system).toBe('Do this: summarize X')
    expect(request?.effort).toBe('low')
  })

  it('reports a cancelled chat', async () => {
    const chat = new ChatService(await accountWith(new FakeProvider(KEY)))
    const events: ChatEvent[] = []
    const done = chat.start(
      { chatId: 'c1', agent, messages: [{ role: 'user', content: 'a long question here' }] },
      (e) => events.push(e)
    )
    chat.cancel('c1')
    await done
    expect(events.at(-1)).toEqual({ chatId: 'c1', type: 'cancelled' })
  })

  it('reports errors as codes without details', async () => {
    const chat = new ChatService(new ClaudeAccount(settings, fakeCipher()))
    const events: ChatEvent[] = []
    await chat.start({ chatId: 'c1', agent, messages: [{ role: 'user', content: 'x' }] }, (e) =>
      events.push(e)
    )
    expect(events).toEqual([{ chatId: 'c1', type: 'error', code: 'not_configured' }])
  })
})
