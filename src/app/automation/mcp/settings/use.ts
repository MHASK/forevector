import { open } from '@tauri-apps/plugin-dialog'
import { useEventListener, useIntervalFn } from '@vueuse/core'
import { onMounted } from 'vue'

import { mcpRootDirectory } from '@/app/automation/mcp/preferences'
import { pollMCPRuntime, refreshMCPRuntime, restartMCPRuntime } from '@/app/automation/mcp/runtime'
import { isTauri } from '@/app/tauri/env'

/** Forevector: how often an open MCP page checks the server, so its status follows the editor. */
const STATUS_REFRESH_MS = 3000

export function useMCPSettings() {
  onMounted(() => {
    void refreshMCPRuntime()
  })
  // Forevector: whether an editor is registered changes without the page; keep the status true.
  useIntervalFn(() => void pollMCPRuntime(), STATUS_REFRESH_MS)
  useEventListener('focus', () => void pollMCPRuntime())

  function restart(): void {
    void restartMCPRuntime()
  }

  async function chooseRootDirectory(): Promise<void> {
    if (!isTauri()) return

    const directory = await open({ directory: true, multiple: false })
    if (typeof directory === 'string') mcpRootDirectory.value = directory
  }

  return { restart, chooseRootDirectory }
}
