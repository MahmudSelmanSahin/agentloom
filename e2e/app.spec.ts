import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'

// Runs against the production build: `pnpm build` first.
// Each test gets an empty data folder and the offline fake provider.
let app: ElectronApplication
let userData: string

test.beforeEach(async () => {
  userData = mkdtempSync(join(tmpdir(), 'agentloom-e2e-'))
  app = await electron.launch({
    args: ['.', '--lang=en-US'],
    env: { ...process.env, AGENTLOOM_FAKE_PROVIDER: '1', AGENTLOOM_USER_DATA: userData }
  })
})

test.afterEach(async () => {
  await app.close()
  rmSync(userData, { recursive: true, force: true })
})

test('first launch can skip onboarding and browse pages', async () => {
  const page = await app.firstWindow()

  await expect(page.getByRole('heading', { name: 'Welcome to Agentloom' })).toBeVisible()
  await page.getByRole('button', { name: 'Skip for now' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Agents' })).toBeVisible()
  await expect(page.getByText('Claude not connected')).toBeVisible()
  const nav = page.getByRole('navigation', { name: 'Main' })
  for (const label of ['Agents', 'Flows', 'Runs', 'Triggers']) {
    await expect(nav.getByRole('link', { name: label })).toBeVisible()
  }

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()

  // The renderer has no Node access; only the typed bridge is exposed.
  const exposed = await page.evaluate(() => ({
    require: typeof (globalThis as { require?: unknown }).require,
    bridge: typeof (globalThis as { agentloom?: { getAppInfo?: unknown } }).agentloom?.getAppInfo
  }))
  expect(exposed).toEqual({ require: 'undefined', bridge: 'function' })
})

test('connect Claude, create an agent, chat with it, then delete it', async () => {
  const page = await app.firstWindow()

  // A rejected key shows an error and is not saved.
  await page.getByLabel('Anthropic API key').fill('not-a-valid-key-1234567890')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('alert')).toContainText('rejected')

  await page.getByLabel('Anthropic API key').fill('sk-ant-test-key-1234567890')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Claude connected')).toBeVisible()

  // The key never reaches the renderer.
  const status = await page.evaluate(() =>
    (
      globalThis as unknown as { agentloom: { claude: { status(): Promise<unknown> } } }
    ).agentloom.claude.status()
  )
  expect(JSON.stringify(status)).not.toContain('sk-ant-test')

  await page.getByRole('link', { name: 'New agent' }).first().click()
  await page.getByLabel('Name').fill('Researcher')
  await page.getByLabel('Role').fill('Finds sources')
  await page.getByLabel('System prompt').fill('Research {{task}} carefully.')

  await page.getByPlaceholder('Ask the agent to try a task…').fill('open-source releases')
  await page.keyboard.press('Enter')
  const reply = page.getByTestId('assistant-turn').last()
  await expect(reply).toContainText('Fake reply from claude-sonnet-5-5: open-source releases')
  await expect(reply).toContainText('tokens')

  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('· Saved')).toBeVisible()

  // Saved agents survive a reload.
  await page.reload()
  await page.getByRole('link', { name: 'Agents' }).first().click()
  await expect(page.getByRole('link', { name: 'Researcher' })).toBeVisible()
  await expect(page.getByText('Finds sources')).toBeVisible()

  await page.getByRole('button', { name: 'Agent actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('heading', { name: 'No agents yet' })).toBeVisible()
})
