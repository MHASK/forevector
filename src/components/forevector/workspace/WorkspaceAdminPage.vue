<!--
  Forevector: one of the pages the workspace's administrators keep, as Workspace settings' tabs
  were: Sign-in, the email domains whose people join on their own and the role they get; Invite
  links, made and revoked; and the Audit log of what changed.
-->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { AccessRole, InviteLink, WorkspaceRole } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import {
  addDomain,
  admin,
  auditEvents,
  auditFilter,
  auditLoading,
  auditNext,
  createdLink,
  createInviteLink,
  filterAudit,
  inviteLinks,
  pageAudit,
  removeDomain,
  revokeInviteLink,
  setDomainJoinRole,
  signIn
} from '@/app/cloud/teams/admin'
import { workspaceBrowser } from '@/app/cloud/teams/browser'
import { teamFailureText } from '@/app/cloud/teams/client'
import { useDateFormat } from '@/app/i18n/date'
import CloudAuditLog from '@/components/cloud/teams/CloudAuditLog.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import { workspacePagesUI } from './ui'

const WORKSPACE = 'workspace'
const LINK_DAYS = [1, 7, 30, 90] as const

const { page } = defineProps<{ page: 'sign-in' | 'links' | 'audit' }>()

const ui = workspacePagesUI()
const t = useMessages('cloud/teams')
const setup = useMessages('cloud/setup')
const cloud = useMessages('cloud/editor')
const common = useMessages('common')
const dates = useDateFormat()
const domain = ref('')
const linkScope = ref<string>(WORKSPACE)
const linkRole = ref<AccessRole>('viewer')
const linkDays = ref<number>(7)
watch(
  () => admin.target.value,
  () => {
    domain.value = ''
    linkScope.value = WORKSPACE
    linkRole.value = 'viewer'
    linkDays.value = 7
  }
)

const busy = computed(() => admin.busy.value)
const loading = computed(() => admin.loading.value)
const error = computed(() =>
  admin.failure.value ? teamFailureText(t.value, admin.failure.value) : null
)
const teams = computed(() => {
  const target = admin.target.value
  return target ? (workspaceBrowser(target.serverId, target.workspaceId)?.teams ?? []) : []
})
const roleOptions = computed(() => [
  { value: 'viewer' as const, label: cloud.value.roleViewer },
  { value: 'editor' as const, label: cloud.value.roleEditor },
  { value: 'admin' as const, label: cloud.value.roleAdmin }
])
const roleLabels = computed<Record<AccessRole, string>>(() => ({
  viewer: cloud.value.roleViewer,
  editor: cloud.value.roleEditor,
  admin: cloud.value.roleAdmin
}))
const joinRole = computed({
  get: (): WorkspaceRole => signIn.value?.domainJoinRole ?? 'viewer',
  set: (next: WorkspaceRole) => void setDomainJoinRole(next)
})
const scopeOptions = computed(() => [
  { value: WORKSPACE, label: t.value.linkWorkspaceOnly },
  ...teams.value.map((team) => ({ value: team.id, label: t.value.linkTeam({ team: team.name }) }))
])
const dayOptions = computed(() =>
  LINK_DAYS.map((days) => ({ value: days, label: t.value.linkDays(days) }))
)
const intro = computed(() => {
  if (page === 'sign-in')
    return { title: t.value.signInTab, description: t.value.domainsDescription }
  if (page === 'links') {
    return { title: t.value.inviteLinksTab, description: t.value.inviteLinksDescription }
  }
  return { title: t.value.auditTab, description: setup.value.auditDescription }
})

function add(): void {
  const next = domain.value.trim().toLowerCase()
  if (!next) return
  void addDomain(next)
  domain.value = ''
}

function createLink(): void {
  void createInviteLink({
    teamId: linkScope.value === WORKSPACE ? null : linkScope.value,
    role: linkRole.value,
    expiresInDays: linkDays.value
  })
}

function linkDetail(link: InviteLink): string {
  return [
    roleLabels.value[link.role],
    t.value.linkExpiresOn({ date: dates.format(link.expiresAt, 'day') }),
    t.value.linkUses(link.useCount)
  ].join(' · ')
}
</script>

<template>
  <SettingsSection intro>
    <template #title>{{ intro.title }}</template>
    <template #description>{{ intro.description }}</template>
  </SettingsSection>

  <AppAlert v-if="error" tone="error" :heading="error" />

  <template v-if="page === 'sign-in'">
    <p v-if="loading" :class="ui.note()" role="status">{{ t.loading }}</p>
    <template v-else-if="signIn">
      <AppAlert
        v-if="signIn.providers.length === 0"
        tone="info"
        :heading="t.domainsNoProviderHeading"
        :description="t.domainsNoProvider"
      />
      <SettingsSection>
        <template #title>{{ t.domainsHeading }}</template>
        <div :class="ui.stack()">
          <form :class="ui.inline()" novalidate @submit.prevent="add">
            <AppInput
              v-model="domain"
              size="md"
              autocomplete="off"
              :class="ui.grow()"
              :aria-label="t.domainLabel"
              placeholder="example.com"
              :disabled="busy"
            />
            <AppButton type="submit" variant="outline" size="md" :disabled="busy || !domain.trim()">
              {{ t.addDomain }}
            </AppButton>
          </form>
          <p v-if="signIn.domains.length === 0" :class="ui.note()">{{ t.noDomains }}</p>
          <ul v-else :class="ui.list()">
            <li v-for="entry in signIn.domains" :key="entry.domain" :class="ui.row()">
              <span :class="ui.icon()" aria-hidden="true"><icon-lucide-at-sign /></span>
              <span :class="ui.person()">
                <span :class="ui.name()" dir="ltr">{{ entry.domain }}</span>
                <span :class="ui.detail()">
                  {{ t.domainAdded({ date: dates.format(entry.addedAt, 'day') }) }}
                </span>
              </span>
              <IconButton
                :label="t.removeDomain({ domain: entry.domain })"
                :disabled="busy"
                @click="removeDomain(entry.domain)"
              >
                <icon-lucide-x />
              </IconButton>
            </li>
          </ul>
        </div>
      </SettingsSection>
      <SettingsRow :label="t.domainJoinRole" :description="t.domainJoinRoleHint">
        <AppSelect
          v-model="joinRole"
          :label="t.domainJoinRole"
          :options="roleOptions"
          size="md"
          :disabled="busy"
          :ui="{ trigger: ui.roleSelect() }"
        />
      </SettingsRow>
    </template>
  </template>

  <template v-else-if="page === 'links'">
    <SettingsSection>
      <template #title>{{ t.createLink }}</template>
      <div :class="ui.stack()">
        <form :class="ui.inline()" novalidate @submit.prevent="createLink">
          <AppSelect
            v-model="linkScope"
            :label="t.linkJoins"
            :options="scopeOptions"
            size="md"
            :ui="{ trigger: ui.picker() }"
          />
          <AppSelect
            v-model="linkRole"
            :label="t.linkRole"
            :options="roleOptions"
            size="md"
            :ui="{ trigger: ui.roleSelect() }"
          />
          <AppSelect
            v-model="linkDays"
            :label="t.linkExpiresAfter"
            :options="dayOptions"
            size="md"
            :ui="{ trigger: ui.roleSelect() }"
          />
          <AppButton type="submit" variant="outline" size="md" :disabled="busy">
            {{ t.createLink }}
          </AppButton>
        </form>
        <div v-if="createdLink" :class="ui.sent()">
          <p :class="ui.note()">{{ t.linkCreatedNote }}</p>
          <AppCopyButton
            :value="createdLink.url"
            :label="t.copyLink"
            :copied-label="common.copied"
            size="sm"
            variant="outline"
          >
            <template #icon><icon-lucide-link aria-hidden="true" /></template>
          </AppCopyButton>
        </div>
      </div>
    </SettingsSection>
    <SettingsSection>
      <template #title>{{ t.inviteLinksTab }}</template>
      <template v-if="!inviteLinks.length && !loading" #description>{{ t.noLinks }}</template>
      <ul v-if="inviteLinks.length" :class="ui.list()">
        <li v-for="link in inviteLinks" :key="link.id" :class="ui.row()">
          <span :class="ui.icon()" aria-hidden="true"><icon-lucide-link /></span>
          <span :class="ui.person()">
            <span :class="ui.name()">
              {{ link.teamName ? t.linkTeam({ team: link.teamName }) : t.linkWorkspaceOnly }}
            </span>
            <span :class="ui.detail()">{{ linkDetail(link) }}</span>
          </span>
          <AppButton size="xs" variant="link" :disabled="busy" @click="revokeInviteLink(link.id)">
            {{ t.revokeLink }}
          </AppButton>
        </li>
      </ul>
    </SettingsSection>
  </template>

  <CloudAuditLog
    v-else
    :events="auditEvents"
    :filter="auditFilter"
    :has-more="auditNext !== null"
    :loading="auditLoading || loading"
    @filter="filterAudit"
    @more="pageAudit(true)"
  />
</template>
