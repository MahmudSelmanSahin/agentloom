import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const shared = resolve('src/shared')

export default defineConfig({
  main: {
    resolve: { alias: { '@shared': shared } },
    build: {
      rollupOptions: {
        // `mcp` is the MCP server that Claude starts with ELECTRON_RUN_AS_NODE=1.
        input: { index: resolve('src/main/index.ts'), mcp: resolve('src/main/mcp/main.ts') }
      }
    }
  },
  preload: {
    resolve: { alias: { '@shared': shared } },
    // Sandboxed preload scripts cannot load node_modules, so bundle everything.
    build: { externalizeDeps: false }
  },
  renderer: {
    resolve: {
      alias: {
        '@': resolve('src/renderer/src'),
        '@shared': shared
      }
    },
    plugins: [react(), tailwindcss()]
  }
})
