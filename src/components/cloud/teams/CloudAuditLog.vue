<script setup lang="ts">
import { uniq } from 'es-toolkit'
import { computed } from 'vue'

import {
  WORKSPACE_AUDIT_ACTIONS,
  type WorkspaceAuditAction,
  type WorkspaceAuditEvent,
  type WorkspaceAuditTargetKind
} from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import type { AuditFilter } from '@/app/cloud/teams/admin'
import { useDateFormat } from '@/app/i18n/date'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import { cloudTeams } from './ui'

/**
 * Forevector: a workspace's audit log, newest first: who changed what, on which target, what it
 * was before and after, and when; filtered by kind of change or of target.
 */
const ANY = 'any'

const {
  events = [],
  filter = {},
  hasMore = false,
  loading = false
} = defineProps<{
  events?: WorkspaceAuditEvent[]
  filter?: AuditFilter
  hasMore?: boolean
  loading?: boolean
}>()
const emit = defineEmits<{ filter: [filter: AuditFilter]; more: [] }>()

const ui = cloudTeams()
const t = useMessages('cloud/teams')
const dates = useDateFormat()

const targetLabels = computed<Record<WorkspaceAuditTargetKind, string>>(() => ({
  workspace: t.value.targetWorkspace,
  member: t.value.targetMember,
  invitation: t.value.targetInvitation,
  team: t.value.targetTeam,
  project: t.value.targetProject,
  group: t.value.targetGroup,
  document: t.value.targetDocument,
  share_link: t.value.targetShareLink,
  domain: t.value.targetDomain,
  invite_link: t.value.targetInviteLink,
  library: t.value.targetLibrary
}))
const actionOptions = computed(() => [
  { value: ANY, label: t.value.auditAnyChange },
  ...WORKSPACE_AUDIT_ACTIONS.map((action) => ({ value: action, label: action }))
])
const targetOptions = computed(() => [
  { value: ANY, label: t.value.auditAnyTarget },
  ...Object.entries(targetLabels.value).map(([value, label]) => ({ value, label }))
])
const action = computed({
  get: () => filter.action ?? ANY,
  set: (next: string) =>
    emit('filter', {
      ...filter,
      action: next === ANY ? undefined : (next as WorkspaceAuditAction)
    })
})
const target = computed({
  get: () => filter.targetKind ?? ANY,
  set: (next: string) =>
    emit('filter', {
      ...filter,
      targetKind: next === ANY ? undefined : (next as WorkspaceAuditTargetKind)
    })
})

function shown(value: unknown): string {
  if (value === null || value === undefined) return '–'
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}
/** What the change replaced and with what, one field each: `role: viewer → editor`. */
function changes(event: WorkspaceAuditEvent): string[] {
  const before = event.before ?? {}
  const after = event.after ?? {}
  const fields = uniq([...Object.keys(before), ...Object.keys(after)])
  return fields.map((field) => {
    if (!event.before) return `${field}: ${shown(after[field])}`
    if (!event.after) return `${field}: ${shown(before[field])} → –`
    return `${field}: ${shown(before[field])} → ${shown(after[field])}`
  })
}
</script>

<template>
  <div :class="ui.section()">
    <div :class="ui.filters()">
      <AppSelect v-model="action" :label="t.auditChange" :options="actionOptions" size="sm" />
      <AppSelect v-model="target" :label="t.auditTarget" :options="targetOptions" size="sm" />
    </div>
    <ul v-if="events.length" :class="ui.audit()" data-test-id="cloud-workspace-audit">
      <li v-for="event in events" :key="event.id" :class="ui.auditRow()">
        <span class="flex items-center gap-2">
          <span :class="ui.auditAction()">{{ event.action }}</span>
          <span class="truncate text-2xs text-muted">
            {{ targetLabels[event.target.kind] }} · {{ event.target.name ?? event.target.id }}
          </span>
        </span>
        <span class="text-2xs text-muted">
          {{
            t.auditBy({
              actor: event.actor.name ?? t.auditSomeone,
              date: dates.format(event.createdAt, 'dateTime')
            })
          }}
        </span>
        <span v-for="change in changes(event)" :key="change" :class="ui.auditChange()">
          {{ change }}
        </span>
      </li>
    </ul>
    <AppPlaceholder
      v-else-if="!loading"
      size="compact"
      :fill="false"
      :label="t.auditEmpty"
      :description="t.auditEmptyDescription"
    >
      <template #icon><icon-lucide-scroll-text class="size-5" /></template>
    </AppPlaceholder>
    <p v-if="loading" :class="ui.note()" role="status">{{ t.loading }}</p>
    <AppButton
      v-if="hasMore && !loading"
      size="sm"
      variant="outline"
      class="self-start"
      @click="emit('more')"
    >
      {{ t.auditMore }}
    </AppButton>
  </div>
</template>
