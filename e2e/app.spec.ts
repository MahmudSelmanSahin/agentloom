import { _electron as electron, expect, test } from '@playwright/test'

// Runs against the production build: `pnpm build` first.
test('app opens with the sidebar and switches pages', async () => {
  const app = await electron.launch({ args: ['.', '--lang=en-US'] })
  const page = await app.firstWindow()

  await expect(page.getByRole('heading', { level: 1, name: 'Agents' })).toBeVisible()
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

  await app.close()
})
