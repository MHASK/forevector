<script setup lang="ts">
import { matchesKeyboardEvent, type HotkeyChord } from '@tanstack/hotkeys'
import { tryOnScopeDispose } from '@vueuse/core'
import { AlertDialogCancel, DialogTitle } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, shallowRef, useTemplateRef, watch, type Component, type StyleValue } from 'vue'
import IconCircleUser from '~icons/lucide/circle-user'
import IconCpu from '~icons/lucide/cpu'
import IconShield from '~icons/lucide/shield'
import IconSlidersHorizontal from '~icons/lucide/sliders-horizontal'

import { formatShortcutKeys } from '@open-pencil/vue/editor/commands'
import { useViewportKind } from '@open-pencil/vue/editor/viewport-kind'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { CLOUD_INCLUDED } from '@/app/cloud/integration'
import { homeCloudServer } from '@/app/cloud/servers/store'
import { cloudConnection } from '@/app/cloud/sessions/connection'
import { nativeSizePx } from '@/app/forevector/interface-scale/native-size'
import {
  provideSettingsLayoutTheme,
  provideSettingsPageTitle
} from '@/app/forevector/settings/layout'
import { matchesSettingsSearch } from '@/app/forevector/settings/search'
import {
  registerSettingsNavigation,
  settingsDialogOpen,
  settingsDialogSection,
  type SettingsSection
} from '@/app/settings/dialog'
import { provideSettingsNavigation } from '@/app/settings/navigation/use'
import { titleBar, windowButtonsShown } from '@/app/shell/title-bar'
import CampaignNoteHost from '@/components/campaigns/CampaignNoteHost.vue'
import { CloudSettingsSection } from '@/components/cloud/integration'
import AISettingsPage from '@/components/forevector/settings/ai/AISettingsPage.vue'
import AccountAvatar from '@/components/presence/AccountAvatar.vue'
import ChatSettingsSection from '@/components/settings/chat/ChatSettingsSection.vue'
import DiagnosticsSettingsPanel from '@/components/settings/diagnostics/DiagnosticsSettingsPanel.vue'
import EditorSettingsPanel from '@/components/settings/editor/EditorSettingsPanel.vue'
import FontSettingsPanel from '@/components/settings/fonts/FontSettingsPanel.vue'
import GeneralSettingsPanel from '@/components/settings/general/GeneralSettingsPanel.vue'
import { provideSettingsSectionHeading } from '@/components/settings/layout/heading'
import SettingsBreadcrumb from '@/components/settings/layout/SettingsBreadcrumb.vue'
import SettingsPage from '@/components/settings/layout/SettingsPage.vue'
import MCPWorkspacePanel from '@/components/settings/mcp/MCPWorkspacePanel.vue'
import MediaSettingsPanel from '@/components/settings/media/MediaSettingsPanel.vue'
import NotificationSettingsSection from '@/components/settings/notifications/NotificationSettingsSection.vue'
import PrivacySettingsPanel from '@/components/settings/privacy/PrivacySettingsPanel.vue'
import PromptsSettingsPanel from '@/components/settings/prompts/PromptsSettingsPanel.vue'
import SkillsSettingsPanel from '@/components/settings/skills/SkillsSettingsPanel.vue'
import StorageSettingsPanel from '@/components/settings/storage/StorageSettingsPanel.vue'
import ToolAccessSettingsPanel from '@/components/settings/tool-access/ToolAccessSettingsPanel.vue'
import UsageSettingsPanel from '@/components/settings/usage/UsageSettingsPanel.vue'
import WindowControls from '@/components/shell/WindowControls.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import {
  AppAlertDialogRoot,
  AppDialogFooter,
  AppDialogHeader,
  AppDialogRoot
} from '@/components/ui/dialog'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { AppTabsContent, AppTabsList, AppTabsRoot, AppTabsTrigger } from '@/components/ui/tabs'
import settingsAuraTheme from '@/theme/forevector/settings-aura'
import settingsWindowTheme from '@/theme/forevector/settings-window'

/**
 * Forevector: Settings as a page over the whole window, laid out as Aura's settings
 * (`settings-layout.tsx`): down the side, Back, the account, a search that narrows the list to the
 * pages it matches, and four pages in named groups with their rarer ones under them; beside it a
 * toolbar over the open page, titled, its rows laid out as Aura's. The pages themselves, and
 * leaving an unsaved editor, are the settings dialog's (`SettingsDialog.vue`), which this replaces.
 */
const { isMobile } = useViewportKind()
const settings = useMessages('settings')
const common = useMessages('common')
const ui = tv(settingsWindowTheme)()
provideSettingsLayoutTheme(settingsAuraTheme)
// The open page's title is the window's `h1`, so its sections are `h2`, as Aura's.
provideSettingsSectionHeading('h2')
const navigation = provideSettingsNavigation()
tryOnScopeDispose(registerSettingsNavigation(navigation.request))
const { editing, confirming, crumb } = navigation

/** A page the sidebar lists. */
interface SectionItem {
  value: SettingsSection
  label: string
  /** Words for what the page holds, comma-separated, that the search also matches. */
  keywords: string
}

/** A page with its own line and icon in the sidebar, and the rarer pages hanging under it. */
interface SectionEntry extends SectionItem {
  icon: Component
  /** Rarer pages, drawn under this one while it or one of them is open, as Aura's sub-pages. */
  children?: SectionItem[]
}

interface SectionGroup {
  label: string
  entries: SectionEntry[]
}

/**
 * Four pages in two groups, as Aura keeps its list short and named: what most people change sits
 * in General, Account and AI, what the app shares in Privacy, and the rest hangs under the page it
 * belongs to.
 */
const groups = computed<SectionGroup[]>(() => {
  const s = settings.value
  const account: SectionEntry[] = CLOUD_INCLUDED
    ? [{ value: 'cloud', label: s.account, icon: IconCircleUser, keywords: s.keywordsCloud }]
    : []
  return [
    {
      label: s.groupApp,
      entries: [
        {
          value: 'general',
          label: s.general,
          icon: IconSlidersHorizontal,
          keywords: s.keywordsGeneral,
          children: [
            { value: 'editor', label: s.editor, keywords: s.keywordsEditor },
            { value: 'notifications', label: s.notifications, keywords: s.keywordsNotifications },
            { value: 'fonts', label: s.fonts, keywords: s.keywordsFonts },
            { value: 'storage', label: s.storage, keywords: s.keywordsStorage }
          ]
        },
        ...account,
        {
          value: 'ai',
          label: s.groupAI,
          icon: IconCpu,
          keywords: s.keywordsAI,
          children: [
            { value: 'tools', label: s.toolAccess, keywords: s.keywordsTools },
            { value: 'skills', label: s.skills, keywords: s.keywordsSkills },
            { value: 'prompts', label: s.prompts, keywords: s.keywordsPrompts },
            { value: 'services', label: s.integrations, keywords: s.keywordsServices },
            { value: 'mcp', label: s.mcp, keywords: s.keywordsMCP },
            { value: 'usage', label: s.usage, keywords: s.keywordsUsage }
          ]
        }
      ]
    },
    {
      label: s.groupDataAndPrivacy,
      entries: [
        {
          value: 'privacy',
          label: s.privacy,
          icon: IconShield,
          keywords: s.keywordsPrivacy,
          children: [
            { value: 'diagnostics', label: s.diagnostics, keywords: s.keywordsDiagnostics }
          ]
        }
      ]
    }
  ]
})
const entries = computed(() => groups.value.flatMap((group) => group.entries))
const sections = computed(() =>
  entries.value.flatMap((entry) => [entry, ...(entry.children ?? [])])
)

const query = shallowRef('')
// AppInput is generic, so its instance type can't be named; this is what it exposes.
const searchInput = useTemplateRef<{ focus: () => void; select: () => void }>('searchInput')
/** The pages the search leaves in the sidebar, in its order. */
const shownSections = computed(
  () =>
    new Set(
      sections.value
        .filter((section) => matchesSettingsSearch(query.value, [section.label, section.keywords]))
        .map((section) => section.value)
    )
)
const nothingFound = computed(() => shownSections.value.size === 0)

function onSectionChange(section: string | number): void {
  const match = sections.value.find((item) => item.value === section)
  if (!match || match.value === settingsDialogSection.value) return
  navigation.request(() => {
    settingsDialogSection.value = match.value
  })
}

// A search that hides the open page opens the first page it matches, so the column never shows a
// page the sidebar no longer lists; an open editor stays until the person leaves it.
watch(shownSections, (shown) => {
  const first = [...shown][0]
  if (first && !shown.has(settingsDialogSection.value) && !editing.value) {
    settingsDialogSection.value = first
  }
})

/** The page an editor was opened from, picked again in the sidebar, leads back to its list. */
function onTriggerClick(section: string): void {
  if (section === settingsDialogSection.value && editing.value) navigation.back()
}

function onOpenChange(open: boolean): void {
  if (open) settingsDialogOpen.value = true
  else
    navigation.request(
      () => {
        settingsDialogOpen.value = false
        query.value = ''
      },
      { closesWindow: true }
    )
}

// Opening puts the cursor in the search, so typing finds a setting at once.
function onOpenAutoFocus(event: Event): void {
  if (!searchInput.value) return
  event.preventDefault()
  searchInput.value.focus()
}

// Escape first clears a search, then closes, as Aura's does.
function onEscape(event: KeyboardEvent): void {
  if (!query.value) return
  event.preventDefault()
  query.value = ''
}

/** ⌘F (Ctrl+F) goes to the search, as in Aura; inside Settings it finds nothing else. */
const SEARCH_SHORTCUT: HotkeyChord = 'Mod+F'
const shortcutKey = formatShortcutKeys(SEARCH_SHORTCUT).join(' ')

function onKeydown(event: KeyboardEvent): void {
  if (!matchesKeyboardEvent(event, SEARCH_SHORTCUT)) return
  event.preventDefault()
  event.stopPropagation()
  searchInput.value?.focus()
  searchInput.value?.select()
}

const activeSection = computed(() =>
  sections.value.find((section) => section.value === settingsDialogSection.value)
)
const selectGroups = computed(() =>
  entries.value.map((entry) => ({
    label: entry.label,
    options: [entry, ...(entry.children ?? [])].map(({ value, label }) => ({ value, label }))
  }))
)

/** An entry's rarer pages show while it or one of them is open, or while a search finds them. */
function childrenShown(entry: SectionEntry): boolean {
  const children = entry.children ?? []
  if (query.value) return children.some((child) => shownSections.value.has(child.value))
  const open = settingsDialogSection.value
  return entry.value === open || children.some((child) => child.value === open)
}

/** A search keeps an entry over the rarer pages it finds, so they read in their place. */
function entryShown(entry: SectionEntry): boolean {
  return shownSections.value.has(entry.value) || (query.value !== '' && childrenShown(entry))
}

/** A group is named only while the search leaves one of its pages. */
function groupShown(group: SectionGroup): boolean {
  return group.entries.some(entryShown)
}

/**
 * The sidebar's top and the toolbar are the window's title bar on the desktop: they move the
 * window, leave the macOS traffic lights their corner in a row as tall as the tab bar's (Back sits
 * at the sidebar's end, clear of them), and the toolbar keeps Windows' own buttons.
 */
const draggable = computed(() => titleBar.value !== 'system')
const barStyle = computed<StyleValue | undefined>(() =>
  titleBar.value === 'traffic-lights' && windowButtonsShown.value
    ? { height: nativeSizePx(38), minHeight: '38px' }
    : undefined
)
const windowControls = computed(
  () => titleBar.value === 'window-controls' && windowButtonsShown.value
)

/** Who is signed in to the team server, shown at the top of the sidebar as in Aura. */
const account = computed(() => {
  const server = homeCloudServer.value
  return server ? cloudConnection(server.id).account : null
})
// The open page draws its own title, as in Aura; an editor under the breadcrumb draws none.
provideSettingsPageTitle(
  computed(() => (crumb.value ? null : (activeSection.value?.label ?? settings.value.title)))
)
</script>

<template>
  <AppDialogRoot
    :open="settingsDialogOpen"
    :ui="{ overlay: ui.overlay(), content: ui.content() }"
    :aria-describedby="undefined"
    data-test-id="app-settings-dialog"
    @update:open="onOpenChange"
    @escape-key-down="onEscape"
    @keydown="onKeydown"
    @open-auto-focus="onOpenAutoFocus"
  >
    <AppTabsRoot
      :model-value="settingsDialogSection"
      :orientation="isMobile ? 'horizontal' : 'vertical'"
      :ui="{ root: ui.layout() }"
      @update:model-value="onSectionChange"
    >
      <aside v-if="!isMobile" :class="ui.sidebar()">
        <div
          :class="ui.sidebarHeader()"
          :style="barStyle"
          :data-tauri-drag-region="draggable || undefined"
        >
          <AppButton
            variant="ghost"
            size="sm"
            :class="ui.back()"
            data-test-id="app-settings-done"
            @click="onOpenChange(false)"
          >
            <template #leading>
              <icon-lucide-arrow-left :class="ui.backIcon()" data-direction="reading" />
            </template>
            {{ common.back }}
          </AppButton>
        </div>

        <div v-if="account" :class="ui.account()">
          <AccountAvatar :id="account.id" :name="account.name" :image="account.image" />
          <span :class="ui.accountName()">{{ account.name }}</span>
        </div>

        <div :class="ui.search()">
          <AppInput
            ref="searchInput"
            v-model="query"
            type="search"
            :class="ui.searchField()"
            :ui="{ input: ui.searchInput(), trailing: ui.searchEnd() }"
            :placeholder="settings.searchSettings"
            :aria-label="settings.searchSettings"
            data-test-id="settings-search"
          >
            <template #leading><icon-lucide-search :class="ui.searchIcon()" /></template>
            <template #trailing>
              <button
                v-if="query"
                type="button"
                :class="ui.searchClear()"
                :aria-label="common.clear"
                @click="query = ''"
              >
                <icon-lucide-x class="size-3.5" aria-hidden="true" />
              </button>
              <kbd v-else :class="ui.searchKey()" aria-hidden="true">{{ shortcutKey }}</kbd>
            </template>
          </AppInput>
        </div>

        <AppTabsList :label="settings.title" :ui="{ list: ui.nav() }">
          <!-- Each group is named for the eye only, as AppTabsHeading does: a tab list holds tabs. -->
          <div
            v-for="group in groups"
            v-show="groupShown(group)"
            :key="group.label"
            :class="ui.group()"
          >
            <div :class="ui.groupLabel()" aria-hidden="true">{{ group.label }}</div>
            <template v-for="entry in group.entries" :key="entry.value">
              <AppTabsTrigger
                v-show="entryShown(entry)"
                :value="entry.value"
                :ui="{ trigger: ui.navItem(), icon: ui.navIcon(), label: ui.navLabel() }"
                v-test-id="`settings-section-${entry.value}`"
                @click="onTriggerClick(entry.value)"
              >
                <template #leading><component :is="entry.icon" /></template>
                {{ entry.label }}
              </AppTabsTrigger>
              <div v-if="entry.children" v-show="childrenShown(entry)" :class="ui.sub()">
                <AppTabsTrigger
                  v-for="child in entry.children"
                  v-show="shownSections.has(child.value)"
                  :key="child.value"
                  :value="child.value"
                  :ui="{ trigger: ui.subItem(), label: ui.navLabel() }"
                  v-test-id="`settings-section-${child.value}`"
                  @click="onTriggerClick(child.value)"
                >
                  {{ child.label }}
                </AppTabsTrigger>
              </div>
            </template>
          </div>
          <p v-if="nothingFound" :class="ui.empty()" role="status">{{ common.noResults }}</p>
        </AppTabsList>
      </aside>

      <div :class="ui.main()">
        <header
          :class="ui.toolbar()"
          :style="barStyle"
          :data-tauri-drag-region="draggable || undefined"
        >
          <DialogTitle :class="ui.toolbarStart()">
            <!-- An open editor turns the toolbar into the way back to the list it came from. -->
            <SettingsBreadcrumb
              v-if="crumb"
              :steps="[settings.title, crumb.parent]"
              :current="crumb.title"
              @back="navigation.back()"
            />
            <span v-else class="sr-only">{{ settings.title }}</span>
          </DialogTitle>
          <AppButton
            v-if="isMobile"
            variant="ghost"
            size="sm"
            data-test-id="app-settings-done"
            @click="onOpenChange(false)"
          >
            {{ common.close }}
          </AppButton>
          <WindowControls v-if="windowControls" />
        </header>

        <div :class="ui.scroll()">
          <div :class="ui.column()">
            <div v-if="isMobile" :class="ui.phone()">
              <AppSelect
                :model-value="settingsDialogSection"
                :groups="selectGroups"
                :label="settings.title"
                :ui="{ trigger: 'w-full' }"
                @update:model-value="onSectionChange"
              />
            </div>
            <AppTabsContent value="general" as-child>
              <SettingsPage><GeneralSettingsPanel /></SettingsPage>
            </AppTabsContent>
            <AppTabsContent value="editor" as-child>
              <EditorSettingsPanel />
            </AppTabsContent>
            <AppTabsContent value="fonts" as-child>
              <FontSettingsPanel />
            </AppTabsContent>
            <AppTabsContent value="storage" as-child>
              <StorageSettingsPanel />
            </AppTabsContent>
            <AppTabsContent value="notifications" as-child>
              <SettingsPage><NotificationSettingsSection /></SettingsPage>
            </AppTabsContent>
            <AppTabsContent v-if="CLOUD_INCLUDED" value="cloud" as-child>
              <CloudSettingsSection />
            </AppTabsContent>
            <AppTabsContent value="ai" as-child>
              <section
                class="flex min-h-0 min-w-0 flex-1 flex-col"
                data-test-id="settings-ai-panel"
              >
                <!-- Forevector: Settings > AI as Aura's Agents page; the models list is in its Advanced. -->
                <AISettingsPage>
                  <template #campaign><CampaignNoteHost placement="settings-models" /></template>
                  <ChatSettingsSection />
                </AISettingsPage>
              </section>
            </AppTabsContent>
            <AppTabsContent value="tools" as-child>
              <ToolAccessSettingsPanel target="ai" />
            </AppTabsContent>
            <AppTabsContent value="skills" as-child>
              <SkillsSettingsPanel />
            </AppTabsContent>
            <AppTabsContent value="prompts" as-child>
              <PromptsSettingsPanel />
            </AppTabsContent>
            <AppTabsContent value="services" as-child>
              <MediaSettingsPanel>
                <template #campaign
                  ><CampaignNoteHost placement="settings-integrations"
                /></template>
              </MediaSettingsPanel>
            </AppTabsContent>
            <AppTabsContent value="mcp" as-child>
              <MCPWorkspacePanel />
            </AppTabsContent>
            <AppTabsContent value="usage" as-child>
              <SettingsPage>
                <UsageSettingsPanel>
                  <template #campaign><CampaignNoteHost placement="settings-usage" /></template>
                </UsageSettingsPanel>
              </SettingsPage>
            </AppTabsContent>
            <AppTabsContent value="privacy" as-child>
              <SettingsPage><PrivacySettingsPanel /></SettingsPage>
            </AppTabsContent>
            <AppTabsContent value="diagnostics" as-child>
              <SettingsPage><DiagnosticsSettingsPanel /></SettingsPage>
            </AppTabsContent>
          </div>
        </div>
      </div>
    </AppTabsRoot>
  </AppDialogRoot>

  <AppAlertDialogRoot :open="confirming" @update:open="!$event && navigation.keepEditing()">
    <AppDialogHeader
      :heading="settings.discardChanges"
      :description="settings.discardChangesDescription"
      :show-close="false"
    />
    <AppDialogFooter>
      <AlertDialogCancel as-child
        ><AppButton>{{ settings.keepEditing }}</AppButton></AlertDialogCancel
      >
      <AppButton color="error" variant="solid" @click="navigation.discard">{{
        settings.discard
      }}</AppButton>
    </AppDialogFooter>
  </AppAlertDialogRoot>
</template>
