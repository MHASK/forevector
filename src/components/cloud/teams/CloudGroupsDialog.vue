<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { AccessPerson, UserGroups } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import AccountAvatar from '@/components/presence/AccountAvatar.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppConfirmationDialog from '@/components/ui/dialog/AppConfirmationDialog.vue'
import AppDialogBody from '@/components/ui/dialog/AppDialogBody.vue'
import AppDialogFooter from '@/components/ui/dialog/AppDialogFooter.vue'
import AppDialogHeader from '@/components/ui/dialog/AppDialogHeader.vue'
import AppDialogRoot from '@/components/ui/dialog/AppDialogRoot.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { useHeldContent } from '@/components/ui/overlay/held'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import { cloudTeams } from './ui'

/**
 * Forevector: a workspace's groups, which give many people a role at once on teams, projects, and
 * files. Everyone sees who is in them; its administrators make, rename, fill, and delete them.
 */
const {
  groups = null,
  people = [],
  loading = false,
  busy = false,
  error = null
} = defineProps<{
  groups?: UserGroups | null
  /** Everyone in the workspace, whom a group may take in. */
  people?: AccessPerson[]
  loading?: boolean
  busy?: boolean
  error?: string | null
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{
  create: [name: string]
  rename: [groupId: string, name: string]
  delete: [groupId: string]
  addMember: [groupId: string, userId: string]
  removeMember: [groupId: string, userId: string]
}>()

const ui = cloudTeams()
const t = useMessages('cloud/teams')
const cloud = useMessages('cloud/editor')
const common = useMessages('common')
const selectedId = ref<string | null>(null)
const newName = ref('')
const rename = ref('')
const candidate = ref('')

const all = computed(() => groups?.groups ?? [])
const canManage = computed(() => groups?.canManage ?? false)
const selected = computed(
  () => all.value.find((group) => group.id === selectedId.value) ?? all.value[0] ?? null
)
watch(open, (isOpen) => {
  if (!isOpen) return
  selectedId.value = null
  newName.value = ''
  candidate.value = ''
})
watch(
  selected,
  (group) => {
    rename.value = group?.name ?? ''
  },
  { immediate: true }
)
const candidates = computed(() => {
  const inGroup = new Set(selected.value?.members.map((member) => member.userId))
  return people
    .filter((person) => !inGroup.has(person.userId))
    .map((person) => ({ value: person.userId, label: person.name || person.email }))
})

function create() {
  const name = newName.value.trim()
  if (!name) return
  emit('create', name)
  newName.value = ''
}
function add() {
  if (!selected.value || !candidate.value) return
  emit('addMember', selected.value.id, candidate.value)
  candidate.value = ''
}

const confirming = ref<{ id: string; name: string } | null>(null)
const confirmingShown = useHeldContent(confirming)
function confirmDelete() {
  const pending = confirming.value
  confirming.value = null
  if (pending) emit('delete', pending.id)
}
</script>

<template>
  <AppDialogRoot v-model:open="open" size="lg">
    <AppDialogHeader :heading="t.groupsHeading" :description="t.groupsDescription" />
    <AppDialogBody>
      <div :class="ui.stack()">
        <AppAlert v-if="error" tone="error" :heading="error" />
        <p v-if="loading" :class="ui.note()" role="status">{{ t.loading }}</p>
        <div v-else :class="ui.columns()">
          <div :class="ui.section()">
            <form v-if="canManage" :class="ui.inline()" novalidate @submit.prevent="create">
              <AppInput
                v-model="newName"
                maxlength="100"
                density="compact"
                :aria-label="t.newGroup"
                :placeholder="t.newGroup"
                :disabled="busy"
                :ui="{ root: 'flex-1' }"
              />
              <IconButton :label="t.createGroup" :disabled="busy || !newName.trim()" type="submit">
                <icon-lucide-plus class="size-3.5" />
              </IconButton>
            </form>
            <p v-if="all.length === 0" :class="ui.note()">{{ t.noGroups }}</p>
            <button
              v-for="group in all"
              :key="group.id"
              type="button"
              :class="ui.groupButton()"
              :data-active="group.id === selected?.id"
              @click="selectedId = group.id"
            >
              <icon-lucide-users-round class="size-3.5 shrink-0" />
              <span class="min-w-0 flex-1 truncate">{{ group.name }}</span>
              <span class="text-2xs tabular-nums">{{ group.members.length }}</span>
            </button>
          </div>

          <div v-if="selected" :class="ui.section()">
            <form
              v-if="canManage"
              :class="ui.inline()"
              novalidate
              @submit.prevent="rename.trim() && emit('rename', selected.id, rename.trim())"
            >
              <AppInput
                v-model="rename"
                maxlength="100"
                :aria-label="t.groupName"
                :disabled="busy"
                :ui="{ root: 'flex-1' }"
              />
              <AppButton
                v-if="rename.trim() && rename.trim() !== selected.name"
                type="submit"
                variant="outline"
                :disabled="busy"
              >
                {{ common.save }}
              </AppButton>
              <IconButton
                :label="t.deleteGroup"
                :disabled="busy"
                @click="confirming = { id: selected.id, name: selected.name }"
              >
                <icon-lucide-trash-2 class="size-3.5" />
              </IconButton>
            </form>
            <h3 v-else :class="ui.sectionTitle()">{{ selected.name }}</h3>

            <form v-if="canManage" :class="ui.inline()" novalidate @submit.prevent="add">
              <AppSelect
                v-model="candidate"
                :label="t.addToGroup"
                :placeholder="t.addToGroup"
                :options="candidates"
                size="sm"
                :disabled="busy"
                :ui="{ trigger: ui.picker() }"
              />
              <AppButton type="submit" variant="outline" :disabled="busy || !candidate">
                {{ t.add }}
              </AppButton>
            </form>

            <p v-if="selected.members.length === 0" :class="ui.note()">{{ t.noGroupMembers }}</p>
            <ul v-else :class="ui.list()">
              <li v-for="member in selected.members" :key="member.userId" :class="ui.row2()">
                <AccountAvatar :id="member.userId" :name="member.name" :image="member.image" />
                <span :class="ui.person()">
                  <span :class="ui.personName()">{{ member.name }}</span>
                  <span :class="ui.personDetail()">{{ member.email }}</span>
                </span>
                <IconButton
                  v-if="canManage"
                  :label="t.removeFromGroup({ name: member.name })"
                  :disabled="busy"
                  @click="emit('removeMember', selected.id, member.userId)"
                >
                  <icon-lucide-x class="size-3.5" />
                </IconButton>
              </li>
            </ul>
            <p :class="ui.note()">{{ cloud.shareMemberCount(selected.members.length) }}</p>
          </div>
          <AppPlaceholder
            v-else
            size="compact"
            :fill="false"
            :label="t.noGroups"
            :description="t.groupsDescription"
          >
            <template #icon><icon-lucide-users-round class="size-5" /></template>
          </AppPlaceholder>
        </div>
      </div>
    </AppDialogBody>
    <AppDialogFooter>
      <AppButton color="primary" variant="solid" @click="open = false">{{ common.done }}</AppButton>
    </AppDialogFooter>
  </AppDialogRoot>
  <AppConfirmationDialog
    :open="confirming !== null"
    tone="danger"
    :heading="t.deleteHeading({ name: confirmingShown?.name ?? '' })"
    :description="t.deleteGroupDescription"
    :confirm-label="t.deleteGroup"
    @update:open="(isOpen) => !isOpen && (confirming = null)"
    @confirm="confirmDelete"
  />
</template>
