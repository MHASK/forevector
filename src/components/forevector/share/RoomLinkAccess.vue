<script setup lang="ts">
import { useClipboard } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { PeerRole } from '@open-pencil/collab'
import { useMessages } from '@open-pencil/vue/i18n'

import { useRoomShareLink } from '@/app/forevector/roles/share'
import { useLinkCopiedNotice } from '@/components/forevector/share/copied'
import Tip from '@/components/ui/overlay/Tip.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import sharePopoverTheme from '@/theme/forevector/share-popover'

const { roomId } = defineProps<{ roomId: string | null }>()

const collaboration = useMessages('collaboration')
const t = useMessages('work/room-access')
const notice = useLinkCopiedNotice()
const { copy } = useClipboard({ legacy: true })
const { roles, role, grants, url } = useRoomShareLink(() => roomId)
const ui = tv(sharePopoverTheme)()
const selectUI = {
  trigger: ui.trigger(),
  item: ui.item(),
  indicator: ui.indicator()
}

const sentences = computed((): Record<PeerRole, string> => ({
  edit: t.value.linkCanEdit,
  comment: t.value.linkCanComment,
  view: t.value.linkCanView
}))
const options = computed(() =>
  roles.value.map((value) => ({ value, label: sentences.value[value] }))
)
const fixed = computed(() => {
  const granted = grants.value
  if (granted === 'project') return t.value.linkProject
  if (!granted || options.value.length > 1) return null
  return sentences.value[granted]
})

async function copyLink() {
  const link = url.value
  if (!link) return
  await copy(link)
  notice.show()
}
</script>

<template>
  <!-- Forevector: Share's access field, which lists the link's roles for the room key's holder. -->
  <AppSelect
    v-if="options.length > 1"
    v-model="role"
    size="md"
    :label="t.linkAccess"
    :options="options"
    :ui="selectUI"
    data-test-id="collab-link-role"
    :data-role="role"
  >
    <template #leading>
      <span :class="ui.fieldIcon()" aria-hidden="true"><icon-lucide-globe /></span>
    </template>
  </AppSelect>
  <div v-else-if="fixed" :class="ui.field()" data-test-id="collab-link-role" :data-role="grants">
    <span :class="ui.fieldIcon()" aria-hidden="true">
      <icon-lucide-users v-if="grants === 'project'" />
      <icon-lucide-globe v-else />
    </span>
    <Tip :label="fixed" truncated side="bottom">
      <span :class="ui.fieldText()">{{ fixed }}</span>
    </Tip>
  </div>
  <button
    type="button"
    :class="ui.strong({ class: 'mt-3' })"
    :disabled="!url"
    data-test-id="collab-copy-link"
    @click="copyLink"
  >
    {{ collaboration.copyLink }}
  </button>
</template>
