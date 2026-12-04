<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, shallowRef, watch } from 'vue'

import { IS_TAURI } from '@open-pencil/core/constants'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { ONBOARDING_SERVER_PRESETS } from '@/app/ai/models/settings/onboarding/connections'
import type { OnboardingAccess } from '@/app/ai/models/settings/onboarding/plan'
import {
  useAIConnect,
  type AIConnectPhase,
  type AIConnectRow,
  type AIConnectSession,
  type AIConnectSection,
  type AIConnectState
} from '@/app/forevector/ai/connect'
import { openSettingsDialog } from '@/app/settings/dialog'
import { openExternalLink } from '@/app/shell/ui'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { DESKTOP_DOWNLOAD_URL } from '@/constants'
import connectTheme from '@/theme/forevector/ai/connect'
import onboardingTheme, { onboardingAlert } from '@/theme/forevector/onboarding'

/**
 * Forevector: connecting AI, shared by the first run's AI step, Settings > AI and the agent chat
 * with nothing connected (scratchpad/plans/onboarding-exports.md § AI). Aura's first-run Agents
 * step (`ConnectAgentScreen.tsx`) in its rows (`.ui-cloud-agent-connections`): each says where it
 * stands and connects when chosen. A key or a server swaps the rows for its own form, whose
 * heading the host draws through `#header`, as the page's h1 is the host's.
 *
 * - `page` / `settings`: the rows in labelled sections, as the boards "AI, choose" to "AI, failed".
 * - `chat`: no labels; the agents found, then "Use an API key", then "More options in Settings".
 * - `only` narrows the sections, as Settings > AI's "API keys" and "Local server" tabs do.
 * - `session` shares the host's `useAIConnect()`, as Settings > AI does with its agent tabs.
 */
const {
  variant = 'page',
  only,
  session
} = defineProps<{
  variant?: 'page' | 'settings' | 'chat'
  only?: AIConnectSection[]
  /** The page's own connecting session, so the page and these rows see the same attempt. */
  session?: AIConnectSession
}>()
const emit = defineEmits<{
  state: [state: AIConnectState]
  connected: [access: OnboardingAccess, name: string]
}>()
defineSlots<{
  header?(props: { phase: AIConnectPhase; title: string; description: string }): unknown
}>()

const t = useMessages('ai/connect')
const common = useMessages('common')
const ui = tv(onboardingTheme)()
const own = tv(connectTheme)()

const connect = session ?? useAIConnect()
const { setup, phase, current, rows, busy, state, connectedNow, failure, fix, showMore, saving } =
  connect
/** In the chat, "Use an API key" opens the key rows in place of itself. */
const chatKeys = shallowRef(false)

watch(state, (value) => emit('state', value), { immediate: true })
watch(connectedNow, (access) => {
  if (access) emit('connected', access, state.value.connectedName ?? '')
})

const SECTIONS: AIConnectSection[] = ['computer', 'agents', 'keys', 'network']

function shown(row: AIConnectRow): boolean {
  if (only && !only.includes(row.section)) return false
  return showMore.value || !row.more || row.state === 'connected'
}

const sections = computed(() =>
  SECTIONS.filter((section) => !only || only.includes(section))
    .map((section) => ({
      section,
      label: sectionLabel(section),
      rows: rows.value.filter((row) => row.section === section && shown(row)),
      more:
        section === 'keys' &&
        !showMore.value &&
        rows.value.some((row) => row.section === 'keys' && row.more && row.state !== 'connected')
    }))
    .filter((entry) => entry.rows.length > 0)
)

/** The chat's short list: what is on this computer and found, then one row for keys. */
const chatRows = computed(() =>
  rows.value.filter(
    (row) =>
      (row.section === 'computer' || row.section === 'agents') &&
      row.state !== 'missing' &&
      row.state !== 'checking'
  )
)
const chatKeyRows = computed(() =>
  rows.value.filter((row) => row.section === 'keys' && (!row.more || row.state === 'connected'))
)

function sectionLabel(section: AIConnectSection): string {
  if (section === 'computer') return t.value.sectionComputer
  if (section === 'agents') return t.value.sectionAgents
  if (section === 'keys') return t.value.sectionKeys
  return t.value.sectionNetwork
}

function label(row: AIConnectRow): string {
  if (row.kind === 'server') return connect.desktop ? t.value.serverLocal : t.value.serverCompany
  if (row.kind === 'desktop') return t.value.desktopAgents
  if (row.kind === 'pair') return t.value.pairAgent
  return row.name
}

function note(row: AIConnectRow): string {
  const m = t.value
  switch (row.note) {
    case 'signed-in':
      return m.noteSignedIn
    case 'connect':
      return m.noteConnect
    case 'sign-in':
      return m.noteSignIn
    case 'waiting':
      return m.noteWaiting
    case 'connected':
      return m.noteConnected
    case 'not-installed':
      return m.noteNotInstalled
    case 'needs-reinstall':
      return m.noteNeedsReinstall
    case 'didnt-finish':
      return m.noteDidntFinish
    case 'add-key':
      return m.noteAddKey
    case 'looking':
      return m.noteLooking
    case 'server':
      return connect.desktop ? m.serverLocalNote : m.serverCompanyNote
    case 'desktop':
      return m.desktopAgentsNote
    case 'pair':
      return m.pairAgentNote
  }
}

/** A row waits while another connects; one connected or still being looked for keeps still. */
function blocked(row: AIConnectRow): boolean {
  return busy.value && row.state !== 'connecting'
}
function disabled(row: AIConnectRow): boolean {
  return (
    blocked(row) ||
    row.state === 'connected' ||
    row.state === 'checking' ||
    row.state === 'connecting'
  )
}

/** Runs in the click, so a sign-in page may open. */
function choose(row: AIConnectRow): void {
  if (row.kind === 'desktop') {
    void openExternalLink(DESKTOP_DOWNLOAD_URL)
    return
  }
  if (row.kind === 'pair') {
    openSettingsDialog('mcp')
    return
  }
  connect.choose(row)
}

const currentName = computed(() =>
  current.value ? (rows.value.find((row) => row.access === current.value)?.name ?? '') : ''
)

const heading = computed(() => {
  if (phase.value === 'server') {
    return {
      title: connect.desktop ? t.value.serverLocal : t.value.serverCompany,
      description: t.value.serverDescription
    }
  }
  const name = currentName.value
  return {
    title: t.value.keyTitle({ name }),
    description: t.value.keyDescription({ name })
  }
})

const form = computed(() => (current.value ? setup.connection(current.value) : null))

/** Why the key or server did not check out, in words. */
const checkError = computed(() => {
  const access = current.value
  const value = failure.value
  if (!access || !value || value.access !== access) return null
  if (value.kind === 'save') return t.value.saveFailed
  if (phase.value === 'server') return t.value.serverFailed
  const reason = setup.connection(access).reason
  const name = currentName.value
  if (reason === 'auth' || reason === 'missing-api-key') return t.value.keyFailedAuth({ name })
  if (reason === 'network' || reason === 'browser-network') {
    return t.value.keyFailedNetwork({ name })
  }
  return t.value.keyFailed
})

/** A sign-in or a save that went wrong while on the rows. */
const rowsError = computed(() => {
  const value = failure.value
  if (!value || phase.value === 'key' || phase.value === 'server') return null
  const name = rows.value.find((row) => row.access === value.access)?.name ?? ''
  return value.kind === 'sign-in' ? t.value.signInFailed({ name }) : t.value.saveFailed
})

const canSubmit = computed(() => {
  const state = form.value
  if (!state || saving.value) return false
  if (phase.value === 'server') return Boolean(state.customBaseURL.trim())
  return Boolean(state.apiKey.trim()) || setup.hasSavedKey(current.value ?? 'anthropic')
})

function update(patch: { apiKey?: string; customBaseURL?: string; customModelID?: string }) {
  if (current.value) setup.updateConnection(current.value, patch)
}

function submit(event?: Event): void {
  event?.preventDefault()
  if (canSubmit.value) void connect.submit()
}

defineExpose({ cancel: connect.cancel, back: connect.back, refresh: connect.refresh })
</script>

<template>
  <!-- A key or a server: one form in place of the rows. -->
  <form
    v-if="phase === 'key' || phase === 'server'"
    :class="ui.form()"
    data-test-id="ai-connect-form"
    :data-phase="phase"
    @submit="submit"
  >
    <slot name="header" :phase="phase" v-bind="heading" />
    <template v-if="phase === 'key'">
      <div :class="ui.field()">
        <label for="ai-connect-key" :class="ui.label()">{{ t.keyLabel }}</label>
        <AppInput
          id="ai-connect-key"
          type="password"
          size="md"
          autocomplete="off"
          autofocus
          :model-value="form?.apiKey ?? ''"
          :disabled="saving"
          data-test-id="ai-connect-key"
          @update:model-value="update({ apiKey: String($event) })"
        />
        <!-- Only the desktop app keeps keys in the system keychain. -->
        <small v-if="IS_TAURI" :class="ui.small()">{{ t.keyNote }}</small>
      </div>
    </template>
    <template v-else>
      <div :class="ui.field()">
        <label for="ai-connect-address" :class="ui.label()">{{ t.serverAddress }}</label>
        <AppInput
          id="ai-connect-address"
          type="url"
          size="md"
          autofocus
          placeholder="http://localhost:11434/v1"
          :model-value="form?.customBaseURL ?? ''"
          :disabled="saving"
          data-test-id="ai-connect-address"
          @update:model-value="update({ customBaseURL: String($event) })"
        />
        <div v-if="connect.desktop" :class="own.presets()">
          <AppButton
            v-for="preset in ONBOARDING_SERVER_PRESETS"
            :key="preset.id"
            variant="ghost"
            size="xs"
            :class="own.more()"
            @click="update({ customBaseURL: preset.baseURL })"
          >
            {{ preset.name }}
          </AppButton>
        </div>
      </div>
      <div :class="ui.field()">
        <label for="ai-connect-model" :class="ui.label()">{{ t.serverModel }}</label>
        <AppInput
          id="ai-connect-model"
          size="md"
          :placeholder="t.serverModelPlaceholder"
          :model-value="form?.customModelID ?? ''"
          :disabled="saving"
          @update:model-value="update({ customModelID: String($event) })"
        />
      </div>
      <div :class="ui.field()">
        <label for="ai-connect-server-key" :class="ui.label()">{{ t.serverKey }}</label>
        <AppInput
          id="ai-connect-server-key"
          type="password"
          size="md"
          autocomplete="off"
          :model-value="form?.apiKey ?? ''"
          :disabled="saving"
          @update:model-value="update({ apiKey: String($event) })"
        />
      </div>
    </template>
    <p v-if="checkError" :class="own.error()" role="alert">{{ checkError }}</p>
    <div :class="ui.inline()">
      <AppButton
        type="submit"
        color="primary"
        variant="solid"
        :loading="saving"
        :disabled="!canSubmit"
        data-test-id="ai-connect-submit"
      >
        {{ saving ? t.checking : common.connect }}
      </AppButton>
      <AppButton variant="ghost" :disabled="saving" @click="connect.back()">
        {{ common.back }}
      </AppButton>
    </div>
  </form>

  <!-- The rows: in the chat, short and unlabelled. -->
  <div v-else-if="variant === 'chat'" :class="own.chat()" data-test-id="ai-connect">
    <div :class="ui.rows()">
      <template v-for="row in chatKeys ? chatKeyRows : chatRows" :key="row.id">
        <button
          type="button"
          :class="ui.row()"
          :disabled="disabled(row)"
          :data-blocked="blocked(row) || undefined"
          :data-state="row.state"
          v-test-id="`ai-connect-${row.id}`"
          @click="choose(row)"
        >
          <span :class="ui.rowInner()">
            <span :class="ui.rowIcon()" aria-hidden="true">
              <icon-lucide-key-round v-if="row.kind === 'key'" />
              <icon-lucide-terminal v-else />
            </span>
            <span :class="ui.rowLabel({ class: 'flex-auto' })">{{ label(row) }}</span>
            <small :class="own.chatNote()">
              <icon-lucide-loader-circle
                v-if="row.state === 'connecting'"
                class="size-2.5 shrink-0 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              {{ note(row) }}
            </small>
            <icon-lucide-check v-if="row.end === 'check'" :class="own.rowCheck()" />
            <icon-lucide-arrow-up-right v-else-if="row.end === 'external'" :class="ui.rowEnd()" />
            <icon-lucide-triangle-alert v-else-if="row.end === 'alert'" :class="ui.rowEnd()" />
            <icon-lucide-arrow-right
              v-else-if="row.end === 'go'"
              :class="ui.rowEnd()"
              data-direction="reading"
            />
          </span>
        </button>
      </template>
      <button
        v-if="!chatKeys"
        type="button"
        :class="ui.row()"
        :disabled="busy"
        :data-blocked="busy || undefined"
        data-test-id="ai-connect-use-key"
        @click="chatKeys = true"
      >
        <span :class="ui.rowInner()">
          <span :class="ui.rowIcon()" aria-hidden="true"><icon-lucide-key-round /></span>
          <span :class="ui.rowLabel()">{{ t.useKey }}</span>
          <icon-lucide-arrow-right :class="ui.rowEnd()" data-direction="reading" />
        </span>
      </button>
    </div>
    <div v-if="phase === 'connecting' && state.connectingName" :class="ui.inline()">
      <small :class="ui.small()">{{ t.waitingFor({ name: state.connectingName }) }}</small>
      <AppButton variant="ghost" size="xs" @click="connect.cancel()">{{ common.cancel }}</AppButton>
    </div>
    <div v-if="fix" :class="own.missing()" data-test-id="ai-connect-missing">
      <p :class="own.missingText()">
        {{
          fix.broken
            ? t.missingBroken({ name: fix.name })
            : t.missingNotInstalled({ name: fix.name })
        }}
      </p>
      <div v-if="fix.command" :class="own.command()">
        <code :class="own.code()">{{ fix.command }}</code>
        <AppCopyButton
          :value="fix.command"
          :label="common.copy"
          :copied-label="common.copied"
          variant="soft"
          size="sm"
        />
      </div>
    </div>
    <AppAlert v-if="rowsError" tone="error" :heading="rowsError" :ui="onboardingAlert" />
    <button
      type="button"
      :class="own.settingsLink()"
      data-test-id="provider-setup-open-settings"
      @click="openSettingsDialog('ai')"
    >
      {{ t.moreOptions }}
      <icon-lucide-arrow-up-right aria-hidden="true" />
    </button>
  </div>

  <!-- The rows in labelled sections: the first run and Settings > AI. -->
  <div v-else :class="own.root()" data-test-id="ai-connect">
    <section
      v-for="entry in sections"
      :key="entry.section"
      :class="ui.section()"
      :aria-label="entry.label"
    >
      <div v-if="!only || only.length > 1" :class="ui.sectionHead()">
        <small :class="ui.small()">{{ entry.label }}</small>
        <AppButton
          v-if="entry.more"
          variant="ghost"
          size="xs"
          :class="own.more()"
          data-test-id="ai-connect-more"
          @click="showMore = true"
        >
          {{ t.moreProviders }}
        </AppButton>
      </div>
      <div :class="ui.rows()">
        <button
          v-for="row in entry.rows"
          :key="row.id"
          type="button"
          :class="ui.row()"
          :disabled="disabled(row)"
          :data-blocked="blocked(row) || undefined"
          :data-state="row.state"
          v-test-id="`ai-connect-${row.id}`"
          @click="choose(row)"
        >
          <span :class="ui.rowInner()">
            <span :class="ui.rowIcon()" aria-hidden="true">
              <icon-lucide-key-round v-if="row.kind === 'key'" />
              <icon-lucide-server v-else-if="row.kind === 'server'" />
              <icon-lucide-terminal v-else />
            </span>
            <span :class="ui.rowLabel()">{{ label(row) }}</span>
            <small :class="ui.rowNote()">
              <icon-lucide-loader-circle
                v-if="row.state === 'connecting'"
                class="size-2.5 shrink-0 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              {{ note(row) }}
            </small>
            <icon-lucide-check v-if="row.end === 'check'" :class="own.rowCheck()" />
            <icon-lucide-arrow-up-right v-else-if="row.end === 'external'" :class="ui.rowEnd()" />
            <icon-lucide-triangle-alert v-else-if="row.end === 'alert'" :class="ui.rowEnd()" />
            <icon-lucide-arrow-right
              v-else-if="row.end === 'go'"
              :class="ui.rowEnd()"
              data-direction="reading"
            />
          </span>
        </button>
      </div>
      <AppButton
        v-if="entry.more && only && only.length === 1"
        variant="ghost"
        size="xs"
        :class="['self-start', own.more()]"
        @click="showMore = true"
      >
        {{ t.moreProviders }}
      </AppButton>
    </section>
    <div v-if="phase === 'connecting' && state.connectingName" :class="ui.inline()">
      <small :class="ui.small()">{{ t.waitingFor({ name: state.connectingName }) }}</small>
      <AppButton variant="ghost" size="xs" @click="connect.cancel()">{{ common.cancel }}</AppButton>
    </div>
    <div v-if="fix" :class="own.missing()" data-test-id="ai-connect-missing">
      <p :class="own.missingText()">
        {{
          fix.broken
            ? t.missingBroken({ name: fix.name })
            : t.missingNotInstalled({ name: fix.name })
        }}
      </p>
      <div v-if="fix.command" :class="own.command()">
        <code :class="own.code()">{{ fix.command }}</code>
        <AppCopyButton
          :value="fix.command"
          :label="common.copy"
          :copied-label="common.copied"
          variant="soft"
          size="sm"
        />
      </div>
      <p :class="own.note()">{{ t.missingNote({ name: fix.name }) }}</p>
    </div>
    <AppAlert v-if="rowsError" tone="error" :heading="rowsError" :ui="onboardingAlert" />
  </div>
</template>
