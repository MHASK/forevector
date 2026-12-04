<!--
  Forevector: the workspace's Groups page, which give many people a role at once on teams,
  projects, and files: the groups beside the open one and who is in it. Everyone sees them; the
  workspace's administrators make, rename, fill, and delete them.
-->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { teamFailureText } from '@/app/cloud/teams/client'
import {
  addGroupMember,
  createGroup,
  deleteGroup,
  groups,
  removeGroupMember,
  renameGroup,
  workspaceGroups,
  workspacePeople
} from '@/app/cloud/teams/members'
import AccountAvatar from '@/components/presence/AccountAvatar.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppConfirmationDialog from '@/components/ui/dialog/AppConfirmationDialog.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { useHeldContent } from '@/components/ui/overlay/held'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import { workspacePagesUI } from './ui'

const ui = workspacePagesUI()
const t = useMessages('cloud/teams')
const cloud = useMessages('cloud/editor')
const common = useMessages('common')
const selectedId = ref<string | null>(null)
const newName = ref('')
const rename = ref('')
const candidate = ref('')

const all = computed(() => workspaceGroups.value?.groups ?? [])
const canManage = computed(() => workspaceGroups.value?.canManage ?? false)
const busy = computed(() => groups.busy.value)
const error = computed(() =>
  groups.failure.value ? teamFailureText(t.value, groups.failure.value) : null
)
const selected = computed(
  () => all.value.find((group) => group.id === selectedId.value) ?? all.value[0] ?? null
)
watch(
  selected,
  (group) => {
    rename.value = group?.name ?? ''
  },
  { immediate: true }
)
const candidates = computed(() => {
  const inGroup = new Set(selected.value?.members.map((member) => member.userId))
  return workspacePeople.value
    .filter((person) => !inGroup.has(person.userId))
    .map((person) => ({ value: person.userId, label: person.name || person.email }))
})

function create(): void {
  const name = newName.value.trim()
  if (!name) return
  void createGroup(name, '')
  newName.value = ''
}

function add(): void {
  if (!selected.value || !candidate.value) return
  void addGroupMember(selected.value.id, candidate.value)
  candidate.value = ''
}

function saveName(): void {
  const group = selected.value
  const name = rename.value.trim()
  if (group && name && name !== group.name) void renameGroup(group.id, name)
}

const confirming = ref<{ id: string; name: string } | null>(null)
const confirmingShown = useHeldContent(confirming)
function confirmDelete(): void {
  const pending = confirming.value
  confirming.value = null
  if (pending) void deleteGroup(pending.id)
}
</script>

<template>
  <SettingsSection intro>
    <template #title>{{ t.groupsHeading }}</template>
    <template #description>{{ t.groupsDescription }}</template>
  </SettingsSection>

  <AppAlert v-if="error" tone="error" :heading="error" />
  <p v-if="groups.loading.value" :class="ui.note()" role="status">{{ t.loading }}</p>

  <div v-else :class="ui.columns()" data-test-id="workspace-groups">
    <div :class="ui.stack()">
      <form v-if="canManage" :class="ui.inline()" novalidate @submit.prevent="create">
        <AppInput
          v-model="newName"
          maxlength="100"
          size="md"
          :class="ui.grow()"
          :aria-label="t.newGroup"
          :placeholder="t.newGroup"
          :disabled="busy"
        />
        <IconButton
          size="md"
          :label="t.createGroup"
          :disabled="busy || !newName.trim()"
          type="submit"
        >
          <icon-lucide-plus />
        </IconButton>
      </form>
      <p v-if="all.length === 0" :class="ui.note()">{{ t.noGroups }}</p>
      <div v-else :class="ui.groups()">
        <button
          v-for="group in all"
          :key="group.id"
          type="button"
          :class="ui.group()"
          :data-active="group.id === selected?.id"
          @click="selectedId = group.id"
        >
          <icon-lucide-users-round class="size-4 shrink-0" />
          <span class="min-w-0 flex-1 truncate">{{ group.name }}</span>
          <span :class="ui.groupCount()">{{ group.members.length }}</span>
        </button>
      </div>
    </div>

    <div v-if="selected" :class="ui.stack()">
      <form v-if="canManage" :class="ui.inline()" novalidate @submit.prevent="saveName">
        <AppInput
          v-model="rename"
          maxlength="100"
          size="md"
          :class="ui.grow()"
          :aria-label="t.groupName"
          :disabled="busy"
        />
        <AppButton
          v-if="rename.trim() && rename.trim() !== selected.name"
          type="submit"
          variant="outline"
          size="md"
          :disabled="busy"
        >
          {{ common.save }}
        </AppButton>
        <IconButton
          size="md"
          :label="t.deleteGroup"
          :disabled="busy"
          @click="confirming = { id: selected.id, name: selected.name }"
        >
          <icon-lucide-trash-2 />
        </IconButton>
      </form>
      <h3 v-else :class="ui.name()">{{ selected.name }}</h3>

      <form v-if="canManage" :class="ui.inline()" novalidate @submit.prevent="add">
        <AppSelect
          v-model="candidate"
          :label="t.addToGroup"
          :placeholder="t.addToGroup"
          :options="candidates"
          size="md"
          :disabled="busy"
          :ui="{ trigger: ui.picker() }"
        />
        <AppButton type="submit" variant="outline" size="md" :disabled="busy || !candidate">
          {{ t.add }}
        </AppButton>
      </form>

      <p v-if="selected.members.length === 0" :class="ui.note()">{{ t.noGroupMembers }}</p>
      <ul v-else :class="ui.list()">
        <li v-for="member in selected.members" :key="member.userId" :class="ui.row()">
          <AccountAvatar :id="member.userId" :name="member.name" :image="member.image" />
          <span :class="ui.person()">
            <span :class="ui.name()">{{ member.name }}</span>
            <span :class="ui.detail()">{{ member.email }}</span>
          </span>
          <IconButton
            v-if="canManage"
            :label="t.removeFromGroup({ name: member.name })"
            :disabled="busy"
            @click="removeGroupMember(selected.id, member.userId)"
          >
            <icon-lucide-x />
          </IconButton>
        </li>
      </ul>
      <p :class="ui.note()">{{ cloud.shareMemberCount(selected.members.length) }}</p>
    </div>
  </div>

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
