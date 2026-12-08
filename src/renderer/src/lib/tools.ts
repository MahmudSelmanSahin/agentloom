import type { ToolId } from '@shared/agents'

/** Translation keys of the tools' short names. */
export const toolLabelKey: Record<ToolId, string> = {
  web_search: 'agents.toolWebSearch',
  web_fetch: 'agents.toolWebFetch',
  read_files: 'agents.toolReadFiles',
  write_files: 'agents.toolWriteFiles'
}
