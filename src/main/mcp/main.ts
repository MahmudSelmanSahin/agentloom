/**
 * Entry point of `out/main/mcp.js`: an MCP server on stdin/stdout for Claude
 * Desktop, Claude Code and other MCP clients. It runs in plain Node mode
 * (ELECTRON_RUN_AS_NODE=1), so it must not import Electron. Nothing may be
 * written to stdout except protocol messages.
 */
import { join } from 'node:path'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import packageJson from '../../../package.json'
import { AgentsRepository } from '../agents'
import { openDatabase } from '../db/client'
import { createMcpServer } from './server'
import { userDataDir } from './paths'

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

async function main(): Promise<void> {
  // Keep stdout for the protocol.
  console.log = console.error
  const dataDir = argValue('--user-data') ?? userDataDir(process.platform, process.env)
  const database = openDatabase(join(dataDir, 'agentloom.db'))
  const server = await createMcpServer({
    agents: new AgentsRepository(database.db),
    version: packageJson.version
  })
  const close = () => {
    void server.close()
    database.close()
  }
  process.stdin.on('close', close)
  process.on('SIGTERM', () => {
    close()
    process.exit(0)
  })
  await server.connect(new StdioServerTransport())
}

main().catch((error: unknown) => {
  console.error('Agentloom MCP server failed to start:', error)
  process.exit(1)
})
