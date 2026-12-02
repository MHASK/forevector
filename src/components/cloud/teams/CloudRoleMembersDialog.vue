<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { AccessPerson, AccessRole, TeamMembers } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import AccountAvatar from '@/components/presence/AccountAvatar.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogBody from '@/components/ui/dialog/AppDialogBody.vue'
import AppDialogFooter from '@/components/ui/dialog/AppDialogFooter.vue'
import AppDialogHeader from '@/components/ui/dialog/AppDialogHeader.vue'
import AppDialogRoot from '@/components/ui/dialog/AppDialogRoot.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import { cloudTeams } from './ui'

/**
 * Forevector: who holds a role in a team or a project, people and groups apart. Those who manage
 * it add people and groups at a role, change roles, take them away, and answer requests to join.
 */
const {
  heading,
  description,
  holders = null,
  people = [],
  groups = [],
  canManage = false,
  self = null,
  loading = false,
  busy = false,
  error = null
} = defineProps<{
  heading: string
  description: string
  /** The people and groups with a role, and who asked to join. */
  holders?: TeamMembers | null
  /** Everyone in the workspace, whom it may add. */
  people?: AccessPerson[]
  /** The workspace's groups, which it may add. */
  groups?: { id: string; name: string; memberCount: number }[]
  canManage?: boolean
  self?: string | null
  loading?: boolean
  busy?: boolean
  error?: string | null
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{
  setPerson: [userId: string, role: AccessRole]
  removePerson: [userId: string]
  setGroup: [groupId: string, role: AccessRole]
  removeGroup: [groupId: string]
  decline: [userId: string]
}>()

const ui = cloudTeams()
const t = useMessages('cloud/teams')
const cloud = useMessages('cloud/editor')
const common = useMessages('common')
const candidate = ref('')
const role = ref<AccessRole>('editor')
watch(open, (isOpen) => {
  if (!isOpen) return
  candidate.value = ''
  role.value = 'editor'
})

const roleOptions = computed(() => [
  { value: 'viewer' as const, label: cloud.value.roleViewer },
  { value: 'editor' as const, label: cloud.value.roleEditor },
  { value: 'admin' as const, label: cloud.value.roleAdmin }
])
const roleHints = computed<Record<AccessRole, string>>(() => ({
  viewer: t.value.roleViewerDescription,
  editor: t.value.roleEditorDescription,
  admin: t.value.roleAdminDescription
}))
const holderOptions = computed(() => [
  ...roleOptions.value,
  { value: 'remove' as const, label: t.value.remove }
])
const members = computed(() => holders?.members ?? [])
const groupHolders = computed(() => holders?.groups ?? [])
const requests = computed(() => (canManage ? (holders?.requests ?? []) : []))
const candidates = computed(() => {
  const held = new Set(members.value.map((member) => member.userId))
  const heldGroups = new Set(groupHolders.value.map((group) => group.groupId))
  return [
    {
      label: t.value.people,
      options: people
        .filter((person) => !held.has(person.userId))
        .map((person) => ({ value: `user:${person.userId}`, label: person.name || person.email }))
    },
    {
      label: t.value.groups,
      options: groups
        .filter((group) => !heldGroups.has(group.id))
        .map((group) => ({ value: `group:${group.id}`, label: group.name }))
    }
  ].filter((group) => group.options.length > 0)
})

function add() {
  const [kind, id] = candidate.value.split(':')
  if (!id) return
  if (kind === 'user') emit('setPerson', id, role.value)
  else emit('setGroup', id, role.value)
  candidate.value = ''
}
function changePerson(userId: string, next: AccessRole | 'remove') {
  if (next === 'remove') emit('removePerson', userId)
  else emit('setPerson', userId, next)
}
function changeGroup(groupId: string, next: AccessRole | 'remove') {
  if (next === 'remove') emit('removeGroup', groupId)
  else emit('setGroup', groupId, next)
}
</script>

<template>
  <AppDialogRoot v-model:open="open" size="md">
    <AppDialogHeader :heading="heading" :description="description" />
    <AppDialogBody>
      <div :class="ui.stack()">
        <AppAlert v-if="error" tone="error" :heading="error" />

        <form v-if="canManage" :class="ui.inline()" novalidate @submit.prevent="add">
          <AppSelect
            v-model="candidate"
            :label="t.addPeopleOrGroups"
            :placeholder="t.addPeopleOrGroups"
            :groups="candidates"
            size="sm"
            :disabled="busy || loading"
            :ui="{ trigger: ui.picker() }"
          />
          <AppSelect
            v-model="role"
            :label="t.roleLabel"
            :options="roleOptions"
            size="sm"
            :ui="{ trigger: ui.roleSelect(), item: ui.roleItem() }"
          >
            <template #option="{ option }">
              <span class="flex flex-col">
                <span>{{ option.label }}</span>
                <span class="text-2xs text-muted">{{ roleHints[option.value] }}</span>
              </span>
            </template>
          </AppSelect>
          <AppButton type="submit" variant="outline" :disabled="busy || !candidate">
            {{ t.add }}
          </AppButton>
        </form>

        <p v-if="loading" :class="ui.note()" role="status">{{ t.loading }}</p>

        <section v-if="requests.length" :class="ui.section()">
          <h3 :class="ui.sectionTitle()">{{ t.joinRequests }}</h3>
          <ul :class="ui.list()">
            <li v-for="request in requests" :key="request.userId" :class="ui.row2()">
              <AccountAvatar :id="request.userId" :name="request.name" :image="request.image" />
              <span :class="ui.person()">
                <span :class="ui.personName()">{{ request.name }}</span>
                <span :class="ui.personDetail()">{{ request.email }}</span>
              </span>
              <AppButton
                size="xs"
                variant="outline"
                :disabled="busy"
                @click="emit('setPerson', request.userId, 'viewer')"
              >
                {{ t.approveRequest }}
              </AppButton>
              <AppButton
                size="xs"
                variant="link"
                :disabled="busy"
                @click="emit('decline', request.userId)"
              >
                {{ t.declineRequest }}
              </AppButton>
            </li>
          </ul>
        </section>

        <section v-if="!loading" :class="ui.section()">
          <h3 :class="ui.sectionTitle()">{{ t.people }}</h3>
          <p v-if="members.length === 0" :class="ui.note()">{{ t.noPeople }}</p>
          <ul v-else :class="ui.list()">
            <li v-for="member in members" :key="member.userId" :class="ui.row2()">
              <AccountAvatar :id="member.userId" :name="member.name" :image="member.image" />
              <span :class="ui.person()">
                <span :class="ui.personName()">
                  {{ member.name }}
                  <span v-if="member.userId === self" class="ms-1 text-2xs text-muted">
                    {{ common.you }}
                  </span>
                </span>
                <span :class="ui.personDetail()">{{ member.email }}</span>
              </span>
              <AppSelect
                v-if="canManage"
                :model-value="member.role"
                :label="t.roleOf({ name: member.name })"
                :options="holderOptions"
                :disabled="busy"
                :ui="{ trigger: ui.roleSelect() }"
                @update:model-value="(next) => changePerson(member.userId, next)"
              />
              <span v-else class="shrink-0 text-2xs text-muted">
                {{ roleOptions.find((option) => option.value === member.role)?.label }}
              </span>
            </li>
          </ul>
        </section>

        <section v-if="!loading && (groupHolders.length || canManage)" :class="ui.section()">
          <h3 :class="ui.sectionTitle()">{{ t.groups }}</h3>
          <p v-if="groupHolders.length === 0" :class="ui.note()">{{ t.noGroupRoles }}</p>
          <ul v-else :class="ui.list()">
            <li v-for="group in groupHolders" :key="group.groupId" :class="ui.row2()">
              <span :class="ui.groupIcon()"><icon-lucide-users-round class="size-3.5" /></span>
              <span :class="ui.person()">
                <span :class="ui.personName()">{{ group.name }}</span>
                <span :class="ui.personDetail()">{{
                  cloud.shareMemberCount(group.memberCount)
                }}</span>
              </span>
              <AppSelect
                v-if="canManage"
                :model-value="group.role"
                :label="t.roleOf({ name: group.name })"
                :options="holderOptions"
                :disabled="busy"
                :ui="{ trigger: ui.roleSelect() }"
                @update:model-value="(next) => changeGroup(group.groupId, next)"
              />
              <span v-else class="shrink-0 text-2xs text-muted">
                {{ roleOptions.find((option) => option.value === group.role)?.label }}
              </span>
            </li>
          </ul>
        </section>
      </div>
    </AppDialogBody>
    <AppDialogFooter>
      <AppButton color="primary" variant="solid" @click="open = false">{{ common.done }}</AppButton>
    </AppDialogFooter>
  </AppDialogRoot>
</template>
