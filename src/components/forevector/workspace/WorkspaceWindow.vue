<!--
  Forevector: a workspace's people and settings as a page of its own, laid out as the Settings
  window: the sidebar with Back, the workspace, and its pages, then the open page. Members, Groups
  and Workspace settings in Home's workspace menu open it on their page; the settings' tabs are
  pages of their own under Administration, for the workspace's administrators.
-->
<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, shallowRef, watch, type Component, type StyleValue } from 'vue'
import IconHistory from '~icons/lucide/history'
import IconLink from '~icons/lucide/link'
import IconLogIn from '~icons/lucide/log-in'
import IconSlidersHorizontal from '~icons/lucide/sliders-horizontal'
import IconUsers from '~icons/lucide/users'
import IconUsersRound from '~icons/lucide/users-round'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { cloudConnection } from '@/app/cloud/sessions/connection'
import { admin, openWorkspaceAdmin } from '@/app/cloud/teams/admin'
import { workspaceBrowser } from '@/app/cloud/teams/browser'
import type { WorkspaceRef } from '@/app/cloud/teams/client'
import { groups, openGroups } from '@/app/cloud/teams/members'
import { membersOpen, membersPlace, openWorkspaceMembers } from '@/app/cloud/workspaces/manage'
import { nativeSizePx } from '@/app/forevector/interface-scale/native-size'
import {
  provideSettingsLayoutTheme,
  provideSettingsPageTitle
} from '@/app/forevector/settings/layout'
import { titleBar, windowButtonsShown } from '@/app/shell/title-bar'
import { provideSettingsSectionHeading } from '@/components/settings/layout/heading'
import SettingsPage from '@/components/settings/layout/SettingsPage.vue'
import WindowControls from '@/components/shell/WindowControls.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogRoot from '@/components/ui/dialog/AppDialogRoot.vue'
import { useHeldContent } from '@/components/ui/overlay/held'
import { AppTabsContent, AppTabsList, AppTabsRoot, AppTabsTrigger } from '@/components/ui/tabs'
import settingsAuraTheme from '@/theme/forevector/settings-aura'
import settingsWindowTheme from '@/theme/forevector/settings-window'

import WorkspaceAdminPage from './WorkspaceAdminPage.vue'
import WorkspaceGeneralPage from './WorkspaceGeneralPage.vue'
import WorkspaceGroupsPage from './WorkspaceGroupsPage.vue'
import WorkspaceMembersPage from './WorkspaceMembersPage.vue'

type WorkspacePage = 'members' | 'groups' | 'general' | 'sign-in' | 'links' | 'audit'
const ADMIN_PAGES = ['sign-in', 'links', 'audit'] as const
const ADMIN_PAGE_SET: ReadonlySet<WorkspacePage> = new Set(ADMIN_PAGES)

interface PageEntry {
  value: WorkspacePage
  label: string
  icon: Component
}

const ui = tv(settingsWindowTheme)()
provideSettingsLayoutTheme(settingsAuraTheme)
provideSettingsSectionHeading('h2')
const t = useMessages('cloud/setup')
const teams = useMessages('cloud/teams')
const cloud = useMessages('cloud/editor')
const common = useMessages('common')

const page = shallowRef<WorkspacePage>('members')
const place = shallowRef<WorkspaceRef | null>(null)
const open = computed(() => membersOpen.value || groups.open.value || admin.open.value)

watch(membersOpen, (isOpen) => {
  if (!isOpen || !membersPlace.value) return
  place.value = membersPlace.value
  if (page.value !== 'members' && page.value !== 'general') page.value = 'members'
})
watch(groups.open, (isOpen) => {
  if (!isOpen || !groups.target.value) return
  place.value = groups.target.value
  page.value = 'groups'
})
watch(admin.open, (isOpen) => {
  if (!isOpen || !admin.target.value) return
  place.value = admin.target.value
  if (!ADMIN_PAGE_SET.has(page.value)) page.value = 'sign-in'
})

const liveWorkspace = computed(() => {
  const at = place.value
  if (!at) return null
  return (
    cloudConnection(at.serverId).workspaces.find((entry) => entry.id === at.workspaceId) ?? null
  )
})
const shown = computed(() => open.value && liveWorkspace.value !== null)
const workspace = useHeldContent(liveWorkspace, shown)
const browser = computed(() => {
  const at = place.value
  return at ? workspaceBrowser(at.serverId, at.workspaceId) : null
})
const isAdmin = computed(() => workspace.value?.role === 'admin')
const canManage = computed(() => browser.value?.canManageWorkspace ?? isAdmin.value)
const initial = computed(
  () => Array.from(workspace.value?.name.trim() ?? '')[0]?.toLocaleUpperCase() ?? ''
)

const pageGroups = computed<{ label: string; entries: PageEntry[] }[]>(() => {
  const people: PageEntry[] = [
    { value: 'members', label: cloud.value.homeMembers, icon: IconUsers },
    { value: 'groups', label: teams.value.groupsHeading, icon: IconUsersRound }
  ]
  const settings: PageEntry[] = [
    { value: 'general', label: t.value.general, icon: IconSlidersHorizontal },
    ...(canManage.value
      ? [
          { value: 'sign-in' as const, label: teams.value.signInTab, icon: IconLogIn },
          { value: 'links' as const, label: teams.value.inviteLinksTab, icon: IconLink },
          { value: 'audit' as const, label: teams.value.auditTab, icon: IconHistory }
        ]
      : [])
  ]
  return [
    { label: t.value.workspaceGroup, entries: people },
    { label: canManage.value ? t.value.adminGroup : cloud.value.settingsTab, entries: settings }
  ]
})
const entries = computed(() => pageGroups.value.flatMap((group) => group.entries))
provideSettingsPageTitle(
  computed(() => entries.value.find((entry) => entry.value === page.value)?.label ?? null)
)

function show(next: string | number): void {
  const at = place.value
  const match = entries.value.find((entry) => entry.value === next)
  if (!at || !match) return
  page.value = match.value
  if (match.value === 'members' || match.value === 'general') {
    if (!membersOpen.value) void openWorkspaceMembers(at.serverId, at.workspaceId)
  } else if (match.value === 'groups') {
    if (!groups.open.value) openGroups(at)
  } else if (!admin.open.value) openWorkspaceAdmin(at)
}

function close(): void {
  membersOpen.value = false
  groups.open.value = false
  admin.open.value = false
}

watch(liveWorkspace, (current) => {
  if (!current && open.value) close()
})

const draggable = computed(() => titleBar.value !== 'system')
const barStyle = computed<StyleValue | undefined>(() =>
  titleBar.value === 'traffic-lights' && windowButtonsShown.value
    ? { height: nativeSizePx(38), minHeight: '38px' }
    : undefined
)
const windowControls = computed(
  () => titleBar.value === 'window-controls' && windowButtonsShown.value
)
</script>

<template>
  <AppDialogRoot
    :open="shown"
    :ui="{ overlay: ui.overlay(), content: ui.content() }"
    :aria-describedby="undefined"
    data-test-id="workspace-window"
    @update:open="(isOpen) => !isOpen && close()"
  >
    <AppTabsRoot
      :model-value="page"
      orientation="vertical"
      :ui="{ root: ui.layout() }"
      @update:model-value="show"
    >
      <aside :class="ui.sidebar()">
        <div
          :class="ui.sidebarHeader()"
          :style="barStyle"
          :data-tauri-drag-region="draggable || undefined"
        >
          <AppButton
            variant="ghost"
            size="sm"
            :class="ui.back()"
            data-test-id="workspace-window-back"
            @click="close"
          >
            <template #leading>
              <icon-lucide-arrow-left :class="ui.backIcon()" data-direction="reading" />
            </template>
            {{ common.back }}
          </AppButton>
        </div>

        <div v-if="workspace" :class="ui.account()">
          <span
            class="inline-grid size-5 shrink-0 place-items-center rounded-md bg-card text-[0.625rem] leading-none text-surface"
            aria-hidden="true"
            >{{ initial }}</span
          >
          <span :class="ui.accountName()">{{ workspace.name }}</span>
        </div>

        <AppTabsList :label="t.workspacePages" :ui="{ list: ui.nav() }">
          <div v-for="group in pageGroups" :key="group.label" :class="ui.group()">
            <div :class="ui.groupLabel()" aria-hidden="true">{{ group.label }}</div>
            <AppTabsTrigger
              v-for="entry in group.entries"
              :key="entry.value"
              :value="entry.value"
              :ui="{ trigger: ui.navItem(), icon: ui.navIcon(), label: ui.navLabel() }"
              v-test-id="`workspace-page-${entry.value}`"
            >
              <template #leading><component :is="entry.icon" /></template>
              {{ entry.label }}
            </AppTabsTrigger>
          </div>
        </AppTabsList>
      </aside>

      <div :class="ui.main()">
        <header
          :class="ui.toolbar()"
          :style="barStyle"
          :data-tauri-drag-region="draggable || undefined"
        >
          <DialogTitle :class="ui.toolbarStart()">
            <span class="sr-only">{{ workspace?.name }}</span>
          </DialogTitle>
          <WindowControls v-if="windowControls" />
        </header>

        <div :class="ui.scroll()">
          <div :class="ui.column()">
            <AppTabsContent value="members" as-child>
              <SettingsPage><WorkspaceMembersPage /></SettingsPage>
            </AppTabsContent>
            <AppTabsContent value="groups" as-child>
              <SettingsPage><WorkspaceGroupsPage /></SettingsPage>
            </AppTabsContent>
            <AppTabsContent value="general" as-child>
              <SettingsPage><WorkspaceGeneralPage /></SettingsPage>
            </AppTabsContent>
            <AppTabsContent v-for="entry in ADMIN_PAGES" :key="entry" :value="entry" as-child>
              <SettingsPage>
                <WorkspaceAdminPage :page="entry" />
              </SettingsPage>
            </AppTabsContent>
          </div>
        </div>
      </div>
    </AppTabsRoot>
  </AppDialogRoot>
</template>
