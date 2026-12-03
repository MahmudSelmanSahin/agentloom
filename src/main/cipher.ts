import { safeStorage } from 'electron'
import type { SecretCipher } from './claude'

/**
 * Encrypts secrets with the OS keychain (Keychain, DPAPI, libsecret/kwallet).
 * On Linux without a secret service, Electron falls back to a fixed password
 * ("basic_text"), which is not real protection, so that counts as unavailable.
 */
export function createKeychainCipher(): SecretCipher {
  return {
    async isAvailable() {
      if (!(await safeStorage.isAsyncEncryptionAvailable())) return false
      return (
        process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'
      )
    },
    encrypt: (plain) => safeStorage.encryptStringAsync(plain),
    decrypt: async (encrypted) => {
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(encrypted)
      return { plain: result, shouldReEncrypt }
    }
  }
}

/**
 * Only for e2e tests with the fake provider (AGENTLOOM_FAKE_PROVIDER=1), on CI
 * machines that have no keychain. It merely encodes the value: never use it
 * for real keys.
 */
export function createTestCipher(): SecretCipher {
  return {
    isAvailable: async () => true,
    encrypt: async (plain) => Buffer.from(plain, 'utf8'),
    decrypt: async (data) => ({ plain: data.toString('utf8'), shouldReEncrypt: false })
  }
}
