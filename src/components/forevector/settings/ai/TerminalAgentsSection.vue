<script setup lang="ts">
import { useIntervalFn } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, onMounted, shallowRef } from 'vue'

import { ACP_AGENTS, type ACPAgentID } from '@onnich/core/constants'
import { errorMessage } from '@onnich/std/errors'
import { useMessages } from '@onnich/vue/i18n'

import { mcpRuntime, pollMCPRuntime, restartMCPRuntime } from '@/app/automation/mcp/runtime'
import {
  CLAUDE_DESKTOP_NAME,
  claudeCodeOldEntries,
  connectPlan,
  openCursorInstall,
  previewConnect,
  replaceInClaudeCode,
  writeConnect,
  type ClaudeCodeRunState,
  type ConfigTarget,
  type ConfigWritten,
  type ConnectPreview,
  type ServerEntry
} from '@/app/forevector/automation/agent-connect'
import { editorLink, reconnectEditor } from '@/app/forevector/automation/editor-link'
import {
  claudeCodeRemoveCommand,
  launcherArgs,
  launcherPort,
  readMCPLauncher,
  terminalAgentSetup,
  type MCPLauncher
} from '@/app/forevector/automation/terminal-agents'
import { canRunHostProcesses } from '@/app/tauri/capabilities'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyField from '@/components/ui/input/AppCopyField.vue'
import theme from '@/theme/forevector/settings-terminal-agents'

import TerminalAgentsConnectDialog from './TerminalAgentsConnectDialog.vue'
import TerminalAgentsCursorDialog from './TerminalAgentsCursorDialog.vue'
import TerminalAgentsRunDialog from './TerminalAgentsRunDialog.vue'

/**
 * "Connect a terminal agent" in Settings > AI: whether agents reach this window, and
 * the command that adds Onnich to Claude Code, to Codex, and to any other MCP client, each run
 * once. The commands start the launcher of the app itself, so they hold no token and outlast
 * restarts. On the desktop, one-click connect does it for the person: it writes the settings of
 * Claude Desktop and Codex after a preview of the exact change, opens the install link of Cursor,
 * and runs the command of Claude Code when asked. The section is for the desktop app only: a
 * browser pairs its tab with a terminal agent through the agents list above instead.
 */
const t = useMessages('ai/connect')
const automation = useMessages('automation')
const common = useMessages('common')
const ui = tv(theme)()

const launcher = shallowRef<MCPLauncher | null>(null)
onMounted(async () => {
  launcher.value = await readMCPLauncher()
  await pollMCPRuntime()
})
// Whether this window is registered changes without the page; keep the line true while it shows.
useIntervalFn(() => void pollMCPRuntime(), 3000)

const setup = computed(() =>
  launcher.value ? terminalAgentSetup(launcher.value.path, launcherPort()) : null
)
const entry = computed<ServerEntry | null>(() =>
  launcher.value ? { command: launcher.value.path, args: launcherArgs(launcherPort()) } : null
)
const agentName = (id: ACPAgentID) => ACP_AGENTS.find((agent) => agent.id === id)?.name ?? id

type Link = 'ready' | 'starting' | 'off' | 'taken' | 'not-connected'
const link = computed<Link>(() => {
  if (mcpRuntime.status === 'starting') return 'starting'
  if (mcpRuntime.status !== 'running') return 'off'
  if (editorLink.value === 'taken') return 'taken'
  return editorLink.value === 'registered' && mcpRuntime.editorConnected ? 'ready' : 'not-connected'
})
const linkText = computed(
  () =>
    ({
      ready: t.value.terminalReady,
      starting: automation.value.starting,
      off: t.value.terminalServerOff,
      taken: t.value.terminalTaken,
      'not-connected': t.value.terminalNotConnected
    })[link.value]
)

const working = shallowRef(false)
async function connectWindow(): Promise<void> {
  working.value = true
  try {
    // The server runs: this window registers again. Else the server starts, and the window with it.
    if (link.value === 'off' || !reconnectEditor()) await restartMCPRuntime()
    await pollMCPRuntime()
  } finally {
    working.value = false
  }
}

// Claude Desktop and Codex: their settings file, written after the preview. The desktop app
// sends only the change, with the secrets of other servers masked, never the file itself.
const fileTarget = shallowRef<ConfigTarget>('claude-desktop')
const filePreview = shallowRef<ConnectPreview | null>(null)
const approve = shallowRef(false)
const fileOpen = shallowRef(false)
const fileWorking = shallowRef(false)
const fileError = shallowRef<string | null>(null)
const readFailed = shallowRef<{ target: ConfigTarget; message: string } | null>(null)
const written = shallowRef<Partial<Record<ConfigTarget, ConfigWritten>>>({})
const fileName = computed(() =>
  fileTarget.value === 'codex' ? agentName('codex') : CLAUDE_DESKTOP_NAME
)
const plan = computed(() =>
  filePreview.value ? connectPlan(filePreview.value, approve.value) : null
)

/** Reads the change first, so the preview opens on what the file holds. */
async function previewFile(target: ConfigTarget): Promise<void> {
  readFailed.value = null
  try {
    const preview = await previewConnect(target, launcherPort())
    fileTarget.value = target
    filePreview.value = preview
    fileError.value = null
    // Codex already runs the tools without asking: the preview keeps that choice.
    approve.value = preview.outcome.kind === 'change' && preview.outcome.approvesAlready
    fileOpen.value = true
  } catch (error) {
    readFailed.value = { target, message: errorMessage(error) }
  }
}

async function writeFile(): Promise<void> {
  const change = plan.value
  if (change?.kind !== 'change' || change.unchanged) return
  fileWorking.value = true
  fileError.value = null
  try {
    const result = await writeConnect(change)
    written.value = { ...written.value, [change.target]: result }
    fileOpen.value = false
  } catch (error) {
    fileError.value = errorMessage(error)
  } finally {
    fileWorking.value = false
  }
}

function writtenLine(target: ConfigTarget, name: string): string | null {
  const result = written.value[target]
  if (!result) return null
  const done = t.value.connectDone({ name })
  return result.backup ? `${done} ${t.value.connectBackup({ path: result.backup })}` : done
}

// Cursor: its own install link, which it confirms itself.
const cursorOpen = shallowRef(false)
const cursorWorking = shallowRef(false)
const cursorError = shallowRef<string | null>(null)
const cursorOpened = shallowRef(false)
const cursorConfig = computed(() =>
  entry.value
    ? JSON.stringify({ command: entry.value.command, args: entry.value.args }, null, 2)
    : ''
)
function showCursor(): void {
  cursorError.value = null
  cursorOpen.value = true
}
async function openCursor(): Promise<void> {
  cursorWorking.value = true
  cursorError.value = null
  try {
    await openCursorInstall(launcherPort())
    cursorOpened.value = true
    cursorOpen.value = false
  } catch (error) {
    cursorError.value = errorMessage(error)
  } finally {
    cursorWorking.value = false
  }
}

// Claude Code: its own command, run once when the person asks.
const canRun = canRunHostProcesses()
const runOpen = shallowRef(false)
const runState = shallowRef<ClaudeCodeRunState>('idle')
const runOutput = shallowRef('')
const runError = shallowRef<string | null>(null)
const claudeCodeAdded = shallowRef(false)
const runRemovals = shallowRef<string[]>([])
const runCommands = computed(() =>
  setup.value ? [...runRemovals.value.map(claudeCodeRemoveCommand), setup.value.claudeCode] : []
)
async function showRun(): Promise<void> {
  runState.value = 'idle'
  runOutput.value = ''
  runError.value = null
  runRemovals.value = await claudeCodeOldEntries().catch(() => [])
  runOpen.value = true
}
async function run(): Promise<void> {
  runState.value = 'running'
  runOutput.value = ''
  runError.value = null
  try {
    const result = await replaceInClaudeCode(runRemovals.value, launcherPort())
    runOutput.value = result.output
    runState.value = result.code === 0 ? 'done' : 'failed'
    if (result.code === 0) claudeCodeAdded.value = true
  } catch (error) {
    runError.value = errorMessage(error)
    runState.value = 'failed'
  }
}
</script>

<template>
  <SettingsSection v-if="setup" data-test-id="settings-ai-terminal">
    <template #title>{{ t.terminalTitle }}</template>
    <template #description>{{ t.terminalDescription }}</template>

    <div :class="ui.status()" data-test-id="settings-ai-terminal-status" :data-state="link">
      <span :class="ui.statusText()" role="status">{{ linkText }}</span>
      <AppButton
        v-if="link === 'off' || link === 'taken' || link === 'not-connected'"
        variant="outline"
        size="sm"
        :disabled="working"
        data-test-id="settings-ai-terminal-connect"
        @click="connectWindow"
      >
        {{ link === 'off' ? t.terminalStart : t.terminalConnect }}
      </AppButton>
    </div>
    <p v-if="launcher?.temporary" :class="ui.warning()" role="note">{{ t.terminalTemporary }}</p>

    <div :class="ui.entry()" data-test-id="settings-ai-terminal-claude-code">
      <span :class="ui.name()">{{ agentName('claude-code') }}</span>
      <span :class="ui.note()">{{ t.terminalClaudeCode }}</span>
      <AppCopyField
        :class="ui.command()"
        :value="setup.claudeCode"
        :copy-label="common.copy"
        :copied-label="common.copied"
      />
      <div v-if="canRun" :class="ui.action()">
        <span>{{ t.connectRunNote }}</span>
        <AppButton
          variant="outline"
          size="sm"
          data-test-id="settings-ai-terminal-run"
          @click="showRun"
        >
          {{ t.connectRunForMe }}
        </AppButton>
      </div>
      <p v-if="claudeCodeAdded" :class="ui.done()" role="status">
        {{ t.connectRunDone({ name: agentName('claude-code') }) }}
      </p>
    </div>

    <div :class="ui.entry()" data-test-id="settings-ai-terminal-codex">
      <span :class="ui.name()">{{ agentName('codex') }}</span>
      <span :class="ui.note()">{{ t.terminalCodex }}</span>
      <AppCopyField
        :class="ui.command()"
        :value="setup.codex"
        :copy-label="common.copy"
        :copied-label="common.copied"
      />
      <span :class="ui.note()">{{ t.terminalCodexExec({ command: 'codex exec' }) }}</span>
      <AppCopyField
        :class="ui.command()"
        :value="setup.codexApprove"
        :copy-label="common.copy"
        :copied-label="common.copied"
      />
      <div :class="ui.action()">
        <span>{{ t.connectFileNote({ name: agentName('codex') }) }}</span>
        <AppButton
          variant="outline"
          size="sm"
          data-test-id="settings-ai-terminal-codex-connect"
          @click="previewFile('codex')"
        >
          {{ t.connectOpen }}
        </AppButton>
      </div>
      <p v-if="writtenLine('codex', agentName('codex'))" :class="ui.done()" role="status">
        {{ writtenLine('codex', agentName('codex')) }}
      </p>
      <p v-if="readFailed?.target === 'codex'" :class="ui.failed()" role="alert">
        {{ t.connectFailed }}. {{ readFailed.message }}
      </p>
    </div>

    <div :class="ui.entry()" data-test-id="settings-ai-terminal-claude-desktop">
      <div :class="ui.head()">
        <span :class="ui.name()">{{ CLAUDE_DESKTOP_NAME }}</span>
        <AppButton
          variant="outline"
          size="sm"
          data-test-id="settings-ai-terminal-claude-desktop-connect"
          @click="previewFile('claude-desktop')"
        >
          {{ t.connectOpen }}
        </AppButton>
      </div>
      <span :class="ui.note()">{{ t.connectDesktopNote({ name: CLAUDE_DESKTOP_NAME }) }}</span>
      <p v-if="writtenLine('claude-desktop', CLAUDE_DESKTOP_NAME)" :class="ui.done()" role="status">
        {{ writtenLine('claude-desktop', CLAUDE_DESKTOP_NAME) }}
      </p>
      <p v-if="readFailed?.target === 'claude-desktop'" :class="ui.failed()" role="alert">
        {{ t.connectFailed }}. {{ readFailed.message }}
      </p>
    </div>

    <div :class="ui.entry()" data-test-id="settings-ai-terminal-cursor">
      <div :class="ui.head()">
        <span :class="ui.name()">{{ agentName('cursor') }}</span>
        <AppButton
          variant="outline"
          size="sm"
          data-test-id="settings-ai-terminal-cursor-connect"
          @click="showCursor"
        >
          {{ t.connectOpen }}
        </AppButton>
      </div>
      <span :class="ui.note()">{{ t.connectCursorNote({ name: agentName('cursor') }) }}</span>
      <p v-if="cursorOpened" :class="ui.done()" role="status">
        {{ t.connectCursorOpened({ name: agentName('cursor') }) }}
      </p>
    </div>

    <div :class="ui.entry()" data-test-id="settings-ai-terminal-other">
      <span :class="ui.name()">{{ t.terminalOther }}</span>
      <span :class="ui.note()">{{ t.terminalOtherDescription }}</span>
      <AppCopyField
        :class="ui.command()"
        :ui="{ value: 'whitespace-pre-wrap' }"
        :value="setup.json"
        :copy-label="common.copy"
        :copied-label="common.copied"
      />
    </div>

    <TerminalAgentsConnectDialog
      v-model:open="fileOpen"
      v-model:approve="approve"
      :name="fileName"
      :plan="plan"
      :working="fileWorking"
      :error="fileError"
      @connect="writeFile"
    />
    <TerminalAgentsCursorDialog
      v-model:open="cursorOpen"
      :name="agentName('cursor')"
      :config="cursorConfig"
      :working="cursorWorking"
      :error="cursorError"
      @confirm="openCursor"
    />
    <TerminalAgentsRunDialog
      v-model:open="runOpen"
      :name="agentName('claude-code')"
      :commands="runCommands"
      :state="runState"
      :output="runOutput"
      :error="runError"
      @run="run"
    />
  </SettingsSection>
</template>
