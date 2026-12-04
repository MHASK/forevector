<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref, shallowRef, useTemplateRef, onUnmounted } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { modelProviderName } from '@/app/ai/models/provider-name'
import type { OnboardingAccess } from '@/app/ai/models/settings/onboarding/plan'
import {
  useModelConnectionStates,
  type ModelConnectionState
} from '@/app/ai/models/settings/status'
import { useModelSettings } from '@/app/ai/models/settings/use'
import { useAIConnect, type AIConnectRow } from '@/app/forevector/ai/connect'
import { replayAISetup } from '@/app/forevector/ai/settings'
import {
  AGENT_MODES,
  deviceAgentMode,
  setDeviceAgentMode,
  type AgentMode
} from '@/app/forevector/versions/agents/mode'
import AIConnect from '@/components/forevector/ai/AIConnect.vue'
import TerminalAgentsSection from '@/components/forevector/settings/ai/TerminalAgentsSection.vue'
import SettingsAdvanced from '@/components/forevector/settings/SettingsAdvanced.vue'
import SettingsPage from '@/components/settings/layout/SettingsPage.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import ProfileEditor from '@/components/settings/models/ProfileEditor.vue'
import RoleAssignments from '@/components/settings/models/RoleAssignments.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppActionRow from '@/components/ui/list/AppActionRow.vue'
import PanelDrillIn from '@/components/ui/panel/PanelDrillIn.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'
import connectTheme from '@/theme/forevector/ai/connect'
import { settingsActionRowUI } from '@/theme/forevector/settings-action-row'
import settingsAITheme from '@/theme/forevector/settings-ai'
import { settingsSelectUI } from '@/theme/settings/controls'

/**
 * Forevector: Settings > AI, laid out as Aura's Settings > Agents (`settings/AgentsTab.tsx`): one
 * tab per coding agent on this computer, then "API keys" and "Local server". An agent's tab opens on
 * its Authentication (`AgentAuthSection`): the method cards where the same company offers a plan and
 * a key, the sign-in line with Refresh, and the sign-in button or key field under it; then whether
 * new chats ask it first. Under the tabs, how agents edit; in Advanced, Look again, Replay setup and
 * the models by hand that this page used to be.
 */
const t = useMessages('ai/connect')
const ai = useMessages('ai')
const work = useMessages('work/agent')
const common = useMessages('common')
const collaboration = useMessages('collaboration')
const ui = tv(settingsAITheme)()
const own = tv(connectTheme)()

const connect = useAIConnect()
const { rows, busy, looking, phase, failure, saving } = connect

/** The company's API key an agent's tab offers beside the agent's own sign-in. */
const AGENT_KEYS: Partial<Record<OnboardingAccess, OnboardingAccess>> = {
  'acp:claude-code': 'anthropic',
  'acp:codex': 'openai',
  'acp:gemini-cli': 'google'
}

type Method = 'subscription' | 'key'

const agents = computed(() => rows.value.filter((row) => row.kind === 'agent'))
const tabs = computed(() => [
  ...agents.value.map((row) => ({ id: row.id, label: row.name, kind: 'agent' as const })),
  ...(connect.desktop
    ? []
    : [{ id: 'agents', label: t.value.sectionAgents, kind: 'agents' as const }]),
  { id: 'keys', label: t.value.tabKeys, kind: 'keys' as const },
  { id: 'server', label: t.value.tabServer, kind: 'server' as const }
])
const chosenTab = shallowRef<string | null>(null)
const tab = computed({
  get: () =>
    chosenTab.value && tabs.value.some((entry) => entry.id === chosenTab.value)
      ? chosenTab.value
      : (tabs.value[0]?.id ?? 'keys'),
  set: (value: string) => {
    chosenTab.value = value
  }
})

/** The method card each agent's tab has pressed, once the person pressed one. */
const chosenMethods = ref<Partial<Record<string, Method>>>({})
function keyRow(row: AIConnectRow): AIConnectRow | null {
  const key = row.access ? AGENT_KEYS[row.access] : undefined
  return key ? (rows.value.find((candidate) => candidate.access === key) ?? null) : null
}
function method(row: AIConnectRow): Method {
  const chosen = chosenMethods.value[row.id]
  if (chosen) return chosen
  const key = keyRow(row)
  return key?.state === 'connected' && row.state !== 'connected' ? 'key' : 'subscription'
}
function chooseMethod(row: AIConnectRow, value: Method): void {
  chosenMethods.value = { ...chosenMethods.value, [row.id]: value }
}

/** What the agent's own CLI says about its account, as Aura's sign-in line. */
function statusLine(row: AIConnectRow): string {
  const access = row.access
  if (!access) return ''
  if (row.state === 'connecting') return t.value.statusWaiting
  if (row.state === 'checking') return t.value.lookingForAgents
  if (row.state === 'missing') return t.value.statusNotInstalled({ name: row.name })
  if (row.state === 'broken') return t.value.missingBroken({ name: row.name })
  if (row.state === 'failed') return t.value.signInFailed({ name: row.name })
  const account = connect.agentView(access)?.account
  if (account?.state === 'signed-in') {
    const who = account.detail ?? account.label
    return who ? t.value.statusSignedInAs({ account: who }) : t.value.statusSignedIn
  }
  if (account?.state === 'signed-out') return t.value.statusSignedOut
  if (row.state === 'connected') return t.value.statusSignedIn
  return t.value.statusNoLogin({ name: row.name })
}

/** The button under the sign-in line: sign in through the agent's login, or connect it as it is. */
function actionLabel(row: AIConnectRow): string {
  const account = row.access ? connect.agentView(row.access)?.account : null
  return account?.canSignIn ? t.value.signInBrowser : common.value.connect
}

/** The key typed in an agent's tab; cleared once saved. */
const keys = ref<Partial<Record<string, string>>>({})
async function saveKey(row: AIConnectRow): Promise<void> {
  const key = keyRow(row)
  const value = keys.value[row.id]?.trim()
  if (!key?.access || !value) return
  if (await connect.connectKey(key.access, value)) keys.value = { ...keys.value, [row.id]: '' }
}
function keyError(row: AIConnectRow): string | null {
  const key = keyRow(row)
  const value = failure.value
  if (!key?.access || !value || value.access !== key.access) return null
  if (value.kind === 'save') return t.value.saveFailed
  const reason = connect.setup.connection(key.access).reason
  const name = key.name
  if (reason === 'auth' || reason === 'missing-api-key') return t.value.keyFailedAuth({ name })
  if (reason === 'network' || reason === 'browser-network')
    return t.value.keyFailedNetwork({ name })
  return t.value.keyFailed
}
/** The install or repair command a missing or broken agent's box shows. */
function fixCommand(row: AIConnectRow): string | null {
  return row.access ? connect.fixFor(row.access).command : null
}

/** The connected access the tab's pressed method stands for, for "Ask this agent first". */
function askRow(row: AIConnectRow): (AIConnectRow & { access: OnboardingAccess }) | null {
  const chosen = method(row) === 'key' ? keyRow(row) : row
  const access = chosen?.access
  return chosen?.state === 'connected' && access ? { ...chosen, access } : null
}

const mode = computed<AgentMode>({
  get: () => deviceAgentMode(),
  set: (value) => setDeviceAgentMode(value)
})
const MODE_LABELS = { live: 'modeLive', suggest: 'modeSuggest', copy: 'modeCopy' } as const
const modeOptions = computed(() =>
  AGENT_MODES.map((value) => ({ value, label: work.value[MODE_LABELS[value]] }))
)

// The models by hand: the list, its editor in place of the page, and which model does what.
const editing = defineModel<boolean>('editing', { default: false })
const editingProfileId = ref<string>()
const editor = useTemplateRef('editor')
function focusEditor(event: Event): void {
  if (!editor.value) return
  event.preventDefault()
  editor.value.focus()
}
onUnmounted(() => {
  editing.value = false
})
function addModel(): void {
  editingProfileId.value = undefined
  editing.value = true
}
function editModel(profileId: string): void {
  editingProfileId.value = profileId
  editing.value = true
}
function closeEditor(): void {
  editing.value = false
  void refreshStatuses()
  void refreshAgents()
}
const { profiles, statusByConnection, refreshStatuses } = useModelSettings()
const { connectionState, refresh: refreshAgents } = useModelConnectionStates(statusByConnection)
function statusLabel(state: ModelConnectionState): string {
  switch (state) {
    case 'connected':
      return collaboration.value.connected
    case 'needs-credential':
      return ai.value.modelNeedsCredential
    case 'unavailable':
      return common.value.unavailable
    case 'checking':
      return ai.value.modelConnectionChecking
    case 'not-installed':
      return ai.value.modelNotInstalled
    case 'installed':
      return ai.value.modelInstalled
    case 'signed-out':
      return ai.value.modelSignedOut
    case 'tools-unreachable':
      return ai.value.modelToolsUnreachable
    case 'agent':
      return ai.value.modelAgentConnection
  }
}

function keyName(row: AIConnectRow): string {
  const key = keyRow(row)
  return key?.access ? modelProviderName(key.access) : ''
}
</script>

<template>
  <PanelDrillIn :open="editing" @open-auto-focus="focusEditor">
    <template #detail>
      <ProfileEditor
        ref="editor"
        :key="editingProfileId ?? 'new'"
        :profile-id="editingProfileId"
        @done="closeEditor"
        @deleted="closeEditor"
      />
    </template>

    <SettingsPage>
      <SettingsSection intro>
        <template #title>{{ t.tabsLabel }}</template>
        <template #description>{{ t.pageIntro }}</template>
      </SettingsSection>

      <TabsRoot v-model="tab" :class="ui.tabs()" data-test-id="settings-ai-tabs">
        <TabsList :aria-label="t.tabsLabel" :class="ui.list()">
          <TabsTrigger
            v-for="entry in tabs"
            :key="entry.id"
            :value="entry.id"
            :class="ui.trigger()"
            v-test-id="`settings-ai-tab-${entry.id}`"
          >
            <icon-lucide-key-round v-if="entry.kind === 'keys'" aria-hidden="true" />
            <icon-lucide-server v-else-if="entry.kind === 'server'" aria-hidden="true" />
            <icon-lucide-terminal v-else aria-hidden="true" />
            {{ entry.label }}
          </TabsTrigger>
        </TabsList>

        <!-- One coding agent: how it signs in, then whether new chats ask it first. -->
        <TabsContent v-for="row in agents" :key="row.id" :value="row.id">
          <section :class="ui.auth()">
            <h2 :class="ui.authTitle()">{{ t.authentication }}</h2>
            <div
              v-if="keyRow(row)"
              :class="ui.methods()"
              role="group"
              :aria-label="t.methodGroup({ name: row.name })"
            >
              <button
                type="button"
                :class="ui.method()"
                :aria-pressed="method(row) === 'subscription'"
                data-test-id="settings-ai-method-subscription"
                @click="chooseMethod(row, 'subscription')"
              >
                <icon-lucide-check
                  v-if="method(row) === 'subscription'"
                  data-check
                  :class="ui.methodCheck()"
                  aria-hidden="true"
                />
                <icon-lucide-terminal aria-hidden="true" />
                <span>{{ t.methodSubscription }}</span>
              </button>
              <button
                type="button"
                :class="ui.method()"
                :aria-pressed="method(row) === 'key'"
                data-test-id="settings-ai-method-key"
                @click="chooseMethod(row, 'key')"
              >
                <icon-lucide-check
                  v-if="method(row) === 'key'"
                  data-check
                  :class="ui.methodCheck()"
                  aria-hidden="true"
                />
                <icon-lucide-key-round aria-hidden="true" />
                <span>{{ t.methodKey }}</span>
              </button>
            </div>

            <!-- The agent's own sign-in. -->
            <template v-if="method(row) === 'subscription'">
              <div :class="ui.status()" data-test-id="settings-ai-status">
                <span :class="ui.statusText()">{{ statusLine(row) }}</span>
                <AppButton
                  v-if="connect.desktop"
                  variant="outline"
                  size="sm"
                  :disabled="busy || looking"
                  @click="connect.refresh()"
                >
                  <icon-lucide-loader-circle
                    v-if="looking"
                    class="size-3 shrink-0 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  <icon-lucide-refresh-cw v-else class="size-3" aria-hidden="true" />
                  {{ common.refresh }}
                </AppButton>
              </div>
              <div
                v-if="row.state === 'missing' || row.state === 'broken'"
                :class="own.missing()"
                data-test-id="settings-ai-missing"
              >
                <template v-if="fixCommand(row)">
                  <div :class="own.command()">
                    <code :class="own.code()">{{ fixCommand(row) }}</code>
                    <AppCopyButton
                      :value="fixCommand(row) ?? ''"
                      :label="common.copy"
                      :copied-label="common.copied"
                      variant="soft"
                      size="sm"
                    />
                  </div>
                </template>
                <p :class="own.note()">{{ t.missingNote({ name: row.name }) }}</p>
              </div>
              <AppButton
                v-else-if="row.state !== 'connected' && row.state !== 'checking'"
                variant="outline"
                size="sm"
                :disabled="busy && row.state !== 'connecting'"
                data-test-id="settings-ai-connect"
                @click="row.state === 'connecting' ? connect.cancel() : connect.choose(row)"
              >
                <template v-if="row.state === 'connecting'">
                  <icon-lucide-loader-circle
                    class="size-3 shrink-0 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  {{ common.cancel }}
                </template>
                <template v-else>
                  <icon-lucide-play class="size-3" aria-hidden="true" />
                  {{ actionLabel(row) }}
                </template>
              </AppButton>
            </template>

            <!-- The same company's API key, which Tomadora runs itself. -->
            <template v-else>
              <div v-if="keyRow(row)?.state === 'connected'" :class="ui.status()">
                <span :class="ui.statusText()">{{ t.noteConnected }}</span>
              </div>
              <div v-else :class="ui.keyField()">
                <div :class="ui.keyRow()">
                  <AppInput
                    type="password"
                    autocomplete="off"
                    size="sm"
                    :aria-label="t.keyTitle({ name: keyName(row) })"
                    :placeholder="t.keyTitle({ name: keyName(row) })"
                    :model-value="keys[row.id] ?? ''"
                    :disabled="saving"
                    data-test-id="settings-ai-key"
                    @update:model-value="keys = { ...keys, [row.id]: String($event) }"
                    @keydown.enter="saveKey(row)"
                  />
                  <AppButton
                    variant="outline"
                    size="sm"
                    :disabled="saving || !keys[row.id]?.trim()"
                    data-test-id="settings-ai-key-save"
                    @click="saveKey(row)"
                  >
                    <icon-lucide-loader-circle
                      v-if="saving"
                      class="size-3 shrink-0 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    {{ saving ? t.checking : common.save }}
                  </AppButton>
                </div>
                <p v-if="keyError(row)" :class="ui.error()" role="alert">{{ keyError(row) }}</p>
                <p v-else :class="ui.keyNote()">{{ t.keyNote }}</p>
              </div>
            </template>
          </section>

          <template v-for="ask in [askRow(row)]" :key="ask?.id ?? 'none'">
            <SettingsRow
              v-if="ask"
              as="label"
              :label="t.askFirst"
              :description="t.askFirstDescription({ name: ask.name })"
            >
              <AppSwitch
                :model-value="connect.asksFirst(ask.access)"
                :label="t.askFirst"
                data-test-id="settings-ai-ask-first"
                @update:model-value="connect.setAsksFirst(ask.access, $event)"
              />
            </SettingsRow>
          </template>
        </TabsContent>

        <!-- In a browser: the desktop app's agents and pairing one with this tab. -->
        <TabsContent v-if="!connect.desktop" value="agents" :class="ui.panel()">
          <AIConnect variant="settings" :only="['agents']" :session="connect" />
        </TabsContent>

        <TabsContent v-for="entry in ['keys', 'server'] as const" :key="entry" :value="entry">
          <div :class="ui.panel()">
            <AIConnect
              variant="settings"
              :only="entry === 'keys' ? ['keys'] : ['network']"
              :session="connect"
            >
              <template #header="{ title, description }">
                <header :class="ui.formHead()">
                  <h2 :class="ui.formTitle()">{{ title }}</h2>
                  <p :class="ui.formDescription()">{{ description }}</p>
                </header>
              </template>
            </AIConnect>
          </div>
        </TabsContent>
      </TabsRoot>

      <!-- Device-wide, so it sits under the tabs, as Aura's page-wide parts do. -->
      <SettingsRow :label="t.howItEdits" :description="t.howItEditsDescription">
        <AppSelect
          v-model="mode"
          :label="t.howItEdits"
          :options="modeOptions"
          :ui="settingsSelectUI"
          data-test-id="settings-ai-mode"
        />
      </SettingsRow>

      <!-- Forevector: the command that adds Tomadora to a terminal agent, on the desktop. -->
      <TerminalAgentsSection v-if="connect.desktop" />

      <SettingsAdvanced>
        <SettingsRow
          v-if="connect.desktop"
          :label="t.lookAgain"
          :description="t.lookAgainDescription"
        >
          <AppButton
            variant="outline"
            size="sm"
            :disabled="looking || phase === 'connecting'"
            data-test-id="settings-ai-look-again"
            @click="connect.refresh()"
          >
            <icon-lucide-loader-circle
              v-if="looking"
              class="size-3 shrink-0 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            <icon-lucide-refresh-cw v-else class="size-3" aria-hidden="true" />
            {{ t.lookAgain }}
          </AppButton>
        </SettingsRow>
        <SettingsRow :label="t.onboarding" :description="t.onboardingDescription">
          <AppButton
            variant="outline"
            size="sm"
            data-test-id="settings-ai-replay"
            @click="replayAISetup()"
          >
            {{ t.replaySetup }}
          </AppButton>
        </SettingsRow>

        <SettingsSection>
          <template #title>{{ t.advancedModels }}</template>
          <template #description>{{ ai.modelsDescription }}</template>
          <template #actions>
            <AppButton
              variant="outline"
              size="sm"
              data-test-id="settings-add-model"
              @click="addModel"
            >
              <icon-lucide-plus class="size-3" aria-hidden="true" />
              {{ ai.addModel }}
            </AppButton>
          </template>
          <slot name="campaign" />
          <div class="flex flex-col" data-test-id="settings-model-list">
            <AppActionRow
              v-for="profile in profiles"
              :key="profile.id"
              :data-model-id="profile.id"
              :ui="settingsActionRowUI"
              @click="editModel(profile.id)"
            >
              {{ profile.name }}
              <template #description>
                {{ profile.providerName
                }}<span v-if="profile.modelName"> · {{ profile.modelName }}</span>
              </template>
              <template #trailing>
                <span
                  class="flex items-center gap-1"
                  data-test-id="settings-model-status"
                  :data-state="connectionState(profile.connectionId, profile.providerID)"
                >
                  {{ statusLabel(connectionState(profile.connectionId, profile.providerID)) }}
                </span>
                <icon-lucide-chevron-right
                  data-direction="reading"
                  class="size-3.5 shrink-0 text-muted"
                />
              </template>
            </AppActionRow>
          </div>
        </SettingsSection>
        <SettingsSection>
          <template #title>{{ ai.modelAssignments }}</template>
          <template #description>{{ ai.modelAssignmentsDescription }}</template>
          <RoleAssignments />
        </SettingsSection>
        <slot />
      </SettingsAdvanced>
    </SettingsPage>
  </PanelDrillIn>
</template>
