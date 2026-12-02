<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type {
  AccessRole,
  InviteLink,
  TeamSummary,
  WorkspaceAuditEvent,
  WorkspaceRole,
  WorkspaceSignIn
} from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import type { AuditFilter } from '@/app/cloud/teams/admin'
import { useDateFormat } from '@/app/i18n/date'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDialogBody from '@/components/ui/dialog/AppDialogBody.vue'
import AppDialogFooter from '@/components/ui/dialog/AppDialogFooter.vue'
import AppDialogHeader from '@/components/ui/dialog/AppDialogHeader.vue'
import AppDialogRoot from '@/components/ui/dialog/AppDialogRoot.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'
import AppFormField from '@/components/ui/input/AppFormField.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { AppTabsContent, AppTabsList, AppTabsRoot, AppTabsTrigger } from '@/components/ui/tabs'

import CloudAuditLog from './CloudAuditLog.vue'
import { cloudTeams } from './ui'

/**
 * Forevector: a workspace's settings for its administrators, in tabs. Sign-in lists the email
 * domains whose people join on their own and the role they get; Invite links makes and revokes
 * links that join the workspace or a team; Audit log reads what changed.
 */
const WORKSPACE = 'workspace'
const LINK_DAYS = [1, 7, 30, 90] as const

const {
  workspaceName,
  signIn = null,
  links = [],
  created = null,
  teams = [],
  audit = [],
  auditFilter = {},
  auditHasMore = false,
  auditLoading = false,
  loading = false,
  busy = false,
  error = null
} = defineProps<{
  workspaceName: string
  signIn?: WorkspaceSignIn | null
  links?: InviteLink[]
  /** The link just made, whose address is shown this once. */
  created?: { id: string; url: string } | null
  /** The teams a link may join. */
  teams?: TeamSummary[]
  audit?: WorkspaceAuditEvent[]
  auditFilter?: AuditFilter
  auditHasMore?: boolean
  auditLoading?: boolean
  loading?: boolean
  busy?: boolean
  error?: string | null
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{
  addDomain: [domain: string]
  removeDomain: [domain: string]
  joinRole: [role: WorkspaceRole]
  createLink: [input: { teamId: string | null; role: AccessRole; expiresInDays: number }]
  revokeLink: [linkId: string]
  filterAudit: [filter: AuditFilter]
  moreAudit: []
}>()

const ui = cloudTeams()
const t = useMessages('cloud/teams')
const cloud = useMessages('cloud/editor')
const common = useMessages('common')
const dates = useDateFormat()
const tab = ref('sign-in')
const domain = ref('')
const linkScope = ref<string>(WORKSPACE)
const linkRole = ref<AccessRole>('viewer')
const linkDays = ref<number>(7)
watch(open, (isOpen) => {
  if (!isOpen) return
  tab.value = 'sign-in'
  domain.value = ''
  linkScope.value = WORKSPACE
  linkRole.value = 'viewer'
  linkDays.value = 7
})

const roleOptions = computed(() => [
  { value: 'viewer' as const, label: cloud.value.roleViewer },
  { value: 'editor' as const, label: cloud.value.roleEditor },
  { value: 'admin' as const, label: cloud.value.roleAdmin }
])
const roleLabels = computed<Record<AccessRole, string>>(
  () =>
    Object.fromEntries(roleOptions.value.map((option) => [option.value, option.label])) as Record<
      AccessRole,
      string
    >
)
const joinRole = computed({
  get: (): WorkspaceRole => signIn?.domainJoinRole ?? 'viewer',
  set: (next: WorkspaceRole) => emit('joinRole', next)
})
const scopeOptions = computed(() => [
  { value: WORKSPACE, label: t.value.linkWorkspaceOnly },
  ...teams.map((team) => ({ value: team.id, label: t.value.linkTeam({ team: team.name }) }))
])
const dayOptions = computed(() =>
  LINK_DAYS.map((days) => ({ value: days, label: t.value.linkDays(days) }))
)

function addDomain() {
  const next = domain.value.trim().toLowerCase()
  if (!next) return
  emit('addDomain', next)
  domain.value = ''
}
function createLink() {
  emit('createLink', {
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
  <AppDialogRoot v-model:open="open" size="lg">
    <AppDialogHeader
      :heading="t.adminHeading({ workspace: workspaceName })"
      :description="t.adminDescription"
    />
    <AppDialogBody>
      <div :class="ui.stack()">
        <AppAlert v-if="error" tone="error" :heading="error" />
        <AppTabsRoot v-model="tab">
          <AppTabsList :label="t.adminSections">
            <AppTabsTrigger value="sign-in">{{ t.signInTab }}</AppTabsTrigger>
            <AppTabsTrigger value="links">{{ t.inviteLinksTab }}</AppTabsTrigger>
            <AppTabsTrigger value="audit">{{ t.auditTab }}</AppTabsTrigger>
          </AppTabsList>

          <AppTabsContent value="sign-in" :class="[ui.stack(), 'pt-4']">
            <p v-if="loading" :class="ui.note()" role="status">{{ t.loading }}</p>
            <template v-else-if="signIn">
              <AppAlert
                v-if="signIn.providers.length === 0"
                tone="info"
                :heading="t.domainsNoProviderHeading"
                :description="t.domainsNoProvider"
              />
              <section :class="ui.section()">
                <h3 :class="ui.sectionTitle()">{{ t.domainsHeading }}</h3>
                <p :class="ui.note()">{{ t.domainsDescription }}</p>
                <form :class="ui.inline()" novalidate @submit.prevent="addDomain">
                  <AppInput
                    v-model="domain"
                    autocomplete="off"
                    :aria-label="t.domainLabel"
                    placeholder="example.com"
                    :disabled="busy"
                    :ui="{ root: 'flex-1' }"
                  />
                  <AppButton type="submit" variant="outline" :disabled="busy || !domain.trim()">
                    {{ t.addDomain }}
                  </AppButton>
                </form>
                <p v-if="signIn.domains.length === 0" :class="ui.note()">{{ t.noDomains }}</p>
                <ul v-else :class="ui.list()">
                  <li v-for="entry in signIn.domains" :key="entry.domain" :class="ui.row2()">
                    <span :class="ui.groupIcon()"><icon-lucide-at-sign class="size-3.5" /></span>
                    <span :class="ui.person()">
                      <span :class="ui.personName()">{{ entry.domain }}</span>
                      <span :class="ui.personDetail()">
                        {{ t.domainAdded({ date: dates.format(entry.addedAt, 'day') }) }}
                      </span>
                    </span>
                    <IconButton
                      :label="t.removeDomain({ domain: entry.domain })"
                      :disabled="busy"
                      @click="emit('removeDomain', entry.domain)"
                    >
                      <icon-lucide-x class="size-3.5" />
                    </IconButton>
                  </li>
                </ul>
              </section>
              <AppFormField
                :label="t.domainJoinRole"
                :label-for="false"
                :hint="t.domainJoinRoleHint"
              >
                <AppSelect
                  v-model="joinRole"
                  :label="t.domainJoinRole"
                  :options="roleOptions"
                  size="md"
                  :disabled="busy"
                />
              </AppFormField>
            </template>
          </AppTabsContent>

          <AppTabsContent value="links" :class="[ui.stack(), 'pt-4']">
            <section :class="ui.section()">
              <p :class="ui.note()">{{ t.inviteLinksDescription }}</p>
              <form :class="ui.inline()" novalidate @submit.prevent="createLink">
                <AppSelect
                  v-model="linkScope"
                  :label="t.linkJoins"
                  :options="scopeOptions"
                  size="sm"
                  :ui="{ trigger: ui.picker() }"
                />
                <AppSelect
                  v-model="linkRole"
                  :label="t.linkRole"
                  :options="roleOptions"
                  size="sm"
                  :ui="{ trigger: ui.roleSelect() }"
                />
                <AppSelect
                  v-model="linkDays"
                  :label="t.linkExpiresAfter"
                  :options="dayOptions"
                  size="sm"
                  :ui="{ trigger: ui.roleSelect() }"
                />
                <AppButton type="submit" variant="outline" :disabled="busy">
                  {{ t.createLink }}
                </AppButton>
              </form>
              <div v-if="created" class="flex flex-col gap-1.5">
                <p :class="ui.note()">{{ t.linkCreatedNote }}</p>
                <AppCopyButton
                  class="self-start"
                  :value="created.url"
                  :label="t.copyLink"
                  :copied-label="common.copied"
                  size="sm"
                  variant="outline"
                >
                  <template #icon><icon-lucide-link aria-hidden="true" /></template>
                </AppCopyButton>
              </div>
            </section>
            <ul v-if="links.length" :class="ui.list()">
              <li v-for="link in links" :key="link.id" :class="ui.row2()">
                <span :class="ui.groupIcon()"><icon-lucide-link class="size-3.5" /></span>
                <span :class="ui.person()">
                  <span :class="ui.personName()">
                    {{ link.teamName ? t.linkTeam({ team: link.teamName }) : t.linkWorkspaceOnly }}
                  </span>
                  <span :class="ui.personDetail()">{{ linkDetail(link) }}</span>
                </span>
                <AppButton
                  size="xs"
                  variant="link"
                  :disabled="busy"
                  @click="emit('revokeLink', link.id)"
                >
                  {{ t.revokeLink }}
                </AppButton>
              </li>
            </ul>
            <AppPlaceholder
              v-else-if="!loading"
              size="compact"
              :fill="false"
              :label="t.noLinks"
              :description="t.inviteLinksDescription"
            >
              <template #icon><icon-lucide-link class="size-5" /></template>
            </AppPlaceholder>
          </AppTabsContent>

          <AppTabsContent value="audit" :class="[ui.stack(), 'pt-4']">
            <CloudAuditLog
              :events="audit"
              :filter="auditFilter"
              :has-more="auditHasMore"
              :loading="auditLoading || loading"
              @filter="(next) => emit('filterAudit', next)"
              @more="emit('moreAudit')"
            />
          </AppTabsContent>
        </AppTabsRoot>
      </div>
    </AppDialogBody>
    <AppDialogFooter>
      <AppButton color="primary" variant="solid" @click="open = false">{{ common.done }}</AppButton>
    </AppDialogFooter>
  </AppDialogRoot>
</template>
