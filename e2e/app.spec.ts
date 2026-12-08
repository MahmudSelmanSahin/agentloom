import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'

// Runs against the production build: `pnpm build` first.
// Each test gets an empty data folder and the offline fake provider.
let app: ElectronApplication
let userData: string
let folder: string
let home: string

function launch(): Promise<ElectronApplication> {
  return electron.launch({
    args: ['.', '--lang=en-US'],
    env: {
      ...process.env,
      AGENTLOOM_FAKE_PROVIDER: '1',
      AGENTLOOM_USER_DATA: userData,
      AGENTLOOM_TEST_FOLDER: folder,
      AGENTLOOM_TEST_HOME: home
    }
  })
}

test.beforeEach(async () => {
  userData = mkdtempSync(join(tmpdir(), 'agentloom-e2e-'))
  // Stands in for the folder the user would pick in the system dialog.
  folder = mkdtempSync(join(tmpdir(), 'agentloom-e2e-folder-'))
  // Stands in for the home folder, so tests never touch the real Claude settings.
  home = mkdtempSync(join(tmpdir(), 'agentloom-e2e-home-'))
  app = await launch()
})

test.afterEach(async () => {
  await app.close()
  rmSync(userData, { recursive: true, force: true })
  rmSync(folder, { recursive: true, force: true })
  rmSync(home, { recursive: true, force: true })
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

test('file tools read and, after approval, write inside the working folder', async () => {
  writeFileSync(join(folder, 'notes.md'), 'hello from notes')
  const page = await app.firstWindow()
  await page.getByLabel('Anthropic API key').fill('sk-ant-test-key-1234567890')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('link', { name: 'New agent' }).first().click()
  await page.getByLabel('Name').fill('Filer')

  // File tools can't be saved without a folder.
  await page.getByRole('switch', { name: 'Read files' }).click()
  await page.getByRole('switch', { name: 'Write files' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Choose a working folder for the file tools.')).toBeVisible()
  await page.getByRole('button', { name: 'Choose…' }).click()
  await expect(page.getByTestId('workspace-path')).toContainText('agentloom-e2e-folder-')
  await expect(page.getByRole('switch', { name: 'Ask before writing' })).toBeChecked()

  const input = page.getByPlaceholder('Ask the agent to try a task…')
  await input.fill('read notes.md')
  await page.keyboard.press('Enter')
  const readTurn = page.getByTestId('assistant-turn').last()
  await expect(readTurn.getByTestId('tool-call')).toContainText('Read file')
  await expect(readTurn.getByTestId('tool-call')).toContainText('1 line')
  await expect(readTurn).toContainText('Tool said: hello from notes')

  await input.fill('write out/summary.md saved by the agent')
  await page.keyboard.press('Enter')
  const writeTurn = page.getByTestId('assistant-turn').last()
  await expect(writeTurn.getByTestId('tool-call')).toContainText('waiting for approval')
  await expect(writeTurn).toContainText('out/summary.md')
  await writeTurn.getByRole('button', { name: 'Approve' }).click()
  await expect(writeTurn.getByTestId('tool-call')).toContainText('created')
  await expect(writeTurn).toContainText('Tool said: Created out/summary.md')
  expect(readFileSync(join(folder, 'out', 'summary.md'), 'utf8')).toBe('saved by the agent')

  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('· Saved')).toBeVisible()
  await page.getByRole('link', { name: 'Agents' }).first().click()
  const tools = page.getByRole('list', { name: 'Tools' })
  await expect(tools).toContainText('Read files')
  await expect(tools).toContainText('Write files')
})

test('local models work without an API key', async () => {
  const page = await app.firstWindow()
  await expect(page.getByText('No API key? You can run local models with Ollama.')).toBeVisible()
  await page.getByRole('button', { name: 'Skip for now' }).click()

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByLabel('Server address')).toHaveValue('http://localhost:11434')
  await expect(page.getByText('Connected · 2 models found')).toBeVisible()

  // Without a Claude key a new agent starts on the first local model.
  await page.getByRole('link', { name: 'Agents' }).first().click()
  await page.getByRole('link', { name: 'New agent' }).first().click()
  await page.getByLabel('Name').fill('Local helper')
  await expect(page.getByLabel('Model')).toHaveValue('ollama:llama3.2')
  await expect(page.getByRole('switch', { name: 'Web search' })).toBeDisabled()
  await expect(page.getByRole('switch', { name: 'Read URL' })).toBeDisabled()
  await expect(page.getByLabel('Max cost per run')).toHaveCount(0)

  await page.getByPlaceholder('Ask the agent to try a task…').fill('hello')
  await page.keyboard.press('Enter')
  const reply = page.getByTestId('assistant-turn').last()
  await expect(reply).toContainText('Fake reply from llama3.2: hello')
  await expect(reply).toContainText('free')

  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('· Saved')).toBeVisible()
  await page.getByRole('link', { name: 'Agents' }).first().click()
  await expect(page.getByRole('list', { name: 'Tools' })).toContainText('Local')
})

test('Claude can use agents: desktop setup, export, schedule and the MCP server', async () => {
  writeFileSync(join(folder, 'notes.md'), 'hello from notes')
  const page = await app.firstWindow()
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await page.getByRole('link', { name: 'New agent' }).first().click()
  await page.getByLabel('Name').fill('News Digest')
  await page.getByLabel('System prompt').fill('Summarize {{task}}.')
  await page.getByRole('switch', { name: 'Read files' }).click()
  await page.getByRole('button', { name: 'Choose…' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('· Saved')).toBeVisible()
  await page.getByRole('link', { name: 'Agents' }).first().click()

  await page.getByRole('button', { name: 'Agent actions' }).click()
  await page.getByRole('menuitem', { name: 'Export to Claude Code' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Export' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const exported = join(folder, '.claude', 'agents', 'news-digest.md')
  expect(readFileSync(exported, 'utf8')).toContain('tools: Read, Glob, Grep')

  await page.getByRole('button', { name: 'Agent actions' }).click()
  await page.getByRole('menuitem', { name: 'Schedule in Claude' }).click()
  await page.getByLabel('What should it do each time?').fill('the news')
  await expect(page.getByTestId('schedule-prompt')).toContainText('"news-digest"')
  await page.getByRole('button', { name: 'Copy prompt' }).click()
  await expect(page.getByText('Prompt copied')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByTestId('desktop-state')).toContainText('Not added yet')
  await page.getByRole('button', { name: 'Add to Claude Desktop' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add' }).click()
  await expect(page.getByTestId('desktop-state')).toContainText('Added')

  // Start the server exactly as Claude Desktop would, from the file just written.
  const configPath = await page.locator('[title$="claude_desktop_config.json"]').innerText()
  expect(configPath.startsWith(home)).toBe(true)
  expect(existsSync(configPath)).toBe(true)
  const config = JSON.parse(readFileSync(configPath, 'utf8')) as {
    mcpServers: { agentloom: { command: string; args: string[]; env: Record<string, string> } }
  }
  const client = new Client({ name: 'e2e', version: '1' })
  await client.connect(new StdioClientTransport(config.mcpServers.agentloom))
  try {
    const list = await client.callTool({ name: 'list_agents', arguments: {} })
    expect(JSON.stringify(list.content)).toContain('news-digest')
    const file = await client.callTool({
      name: 'agent_read_file',
      arguments: { agent: 'news-digest', path: 'notes.md' }
    })
    expect(JSON.stringify(file.content)).toContain('hello from notes')
  } finally {
    await client.close()
  }
})

test('build a flow, reopen the app, then delete one of its agents', async () => {
  let page = await app.firstWindow()
  await page.getByRole('button', { name: 'Skip for now' }).click()
  for (const name of ['Researcher', 'Writer', 'Editor']) {
    await page.getByRole('link', { name: 'Agents' }).first().click()
    await page.getByRole('link', { name: 'New agent' }).first().click()
    await page.getByLabel('Name').fill(name)
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('· Saved')).toBeVisible()
  }

  await page.getByRole('link', { name: 'Flows' }).click()
  await expect(page.getByRole('heading', { name: 'No flows yet' })).toBeVisible()
  await page.getByRole('button', { name: 'New flow' }).click()
  await page.getByRole('button', { name: 'Untitled flow' }).click()
  await page.getByLabel('Name').fill('News digest')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: 'News digest' })).toBeVisible()

  const canvas = page.getByTestId('flow-canvas')
  const node = (name: string) => canvas.locator('.react-flow__node').filter({ hasText: name })
  const edges = canvas.locator('.react-flow__edge')
  const status = page.getByRole('status')
  const tidy = () => page.getByRole('button', { name: 'Tidy up' }).click()
  const add = async (name: string) => {
    await page.getByRole('button', { name: 'Agent', exact: true }).click()
    await page.getByRole('combobox', { name: 'Search agents…' }).fill(name)
    await page.keyboard.press('Enter')
    await expect(node(name)).toBeVisible()
  }
  /** Drags from a node's right port to a point of the window. */
  const drag = async (name: string, to: { x: number; y: number }) => {
    await page.waitForTimeout(300) // the view may still be moving
    const port = (await node(name)
      .locator('.react-flow__handle[data-handleid=next]')
      .boundingBox())!
    await page.mouse.move(port.x + port.width / 2, port.y + port.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x - 5, to.y - 5, { steps: 5 })
    await page.mouse.move(to.x, to.y)
    await page.mouse.up()
  }
  const center = async (name: string) => {
    const box = (await node(name).boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }

  // The first agent is connected to Start by itself.
  await add('Researcher')
  await expect(edges).toHaveCount(1)

  // Connect with the mouse, then without it. The second connection makes it parallel.
  await add('Writer')
  await tidy()
  await page.waitForTimeout(300)
  await drag('Researcher', await center('Writer'))
  await expect(edges).toHaveCount(2)
  await add('Editor')
  await expect(page.getByRole('button', { name: '1 problem' })).toBeVisible()
  await node('Researcher').click()
  await page.getByRole('button', { name: 'Add connection' }).click()
  await page.getByRole('menuitem', { name: 'Editor' }).click()
  await expect(edges).toHaveCount(3)
  await expect(page.getByRole('button', { name: /problem/ })).toHaveCount(0)

  // A connection back would be a loop.
  await page.getByRole('button', { name: 'Close panel' }).click()
  await tidy()
  await page.waitForTimeout(300)
  await drag('Writer', await center('Researcher'))
  await expect(page.getByText('This would make a loop.')).toBeVisible()
  await expect(edges).toHaveCount(3)

  // Change the type and fill in when to choose each agent.
  await node('Researcher').getByRole('button', { name: 'Parallel' }).click()
  await page.getByRole('radio', { name: /^Router/ }).click()
  await expect(page.getByRole('button', { name: '2 problems' })).toBeVisible()
  const panel = page.getByRole('complementary', { name: 'Connection' })
  await panel.getByRole('textbox', { name: 'Writer' }).fill('It needs a new text')
  await panel.getByRole('textbox', { name: 'Editor' }).fill('It has a draft')
  await expect(page.getByRole('button', { name: /problem/ })).toHaveCount(0)

  // Undo, redo and delete.
  await page.getByRole('button', { name: 'Close panel' }).click()
  await node('Editor').click()
  await page.keyboard.press('Delete')
  await expect(node('Editor')).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(node('Editor')).toBeVisible()
  await expect(edges).toHaveCount(3)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(node('Editor')).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+z')

  // Dropping a connection on empty canvas offers the agents.
  const area = (await canvas.boundingBox())!
  await page.waitForTimeout(300)
  await drag('Editor', { x: area.x + area.width - 60, y: area.y + area.height - 60 })
  await page.getByRole('option', { name: 'Writer' }).click()
  await expect(node('Writer (2)')).toBeVisible()
  await expect(edges).toHaveCount(4)
  await expect(status).toContainText('Saved · 4 agents')

  // Everything is still there after a restart.
  await app.close()
  app = await launch()
  page = await app.firstWindow()
  await page.getByRole('link', { name: 'News digest' }).click()
  await expect(page.locator('.react-flow__edge')).toHaveCount(4)
  await expect(page.getByText('It needs a new text')).toBeVisible()

  // Deleting an agent names the flow; the flow keeps a place for it.
  await page.getByRole('link', { name: 'Agents' }).first().click()
  await page
    .getByRole('article')
    .filter({ hasText: 'Editor' })
    .getByRole('button', { name: 'Agent actions' })
    .click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(page.getByRole('dialog')).toContainText('Used in “News digest”')
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('link', { name: 'News digest' }).click()
  await page.getByRole('button', { name: '1 problem' }).click()
  await page.getByRole('button', { name: /^Agent not found/ }).click()
  await page.getByRole('button', { name: 'Replace…' }).click()
  await page.getByRole('option', { name: 'Researcher' }).click()
  await expect(page.getByRole('button', { name: /problem/ })).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('Saved · 4 agents')
})
