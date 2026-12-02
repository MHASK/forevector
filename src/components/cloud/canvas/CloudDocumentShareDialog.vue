<script setup lang="ts">
import { useClipboard } from '@vueuse/core'
import { computed, watch } from 'vue'

import type { DocumentPermission } from '@open-pencil/cloud/contract'
import { useMessages } from '@open-pencil/vue/i18n'

import { cloudConnection } from '@/app/cloud/sessions/connection'
import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/sessions/token'
import { cloudShareTarget, type CloudShareLink } from '@/app/cloud/sharing/document'
import { useCloudSharing } from '@/app/cloud/sharing/use'
import { useDateFormat } from '@/app/i18n/date'
import { toast } from '@/app/shell/ui'

import CloudShareDialog from '../share/CloudShareDialog.vue'

/**
 * Forevector: the share dialog of any document on a team server, named by its server and ID
 * rather than by an open editor tab, as the canvas shares the project it shows. The same dialog,
 * people, roles, and link as the editor's.
 */
const {
  document = null,
  name = '',
  address = null
} = defineProps<{
  document?: { serverId: string; workspaceId: string; documentId: string } | null
  name?: string
  /** The address that opens the document, which Copy link copies for people with access. */
  address?: string | null
}>()
const open = defineModel<boolean>('open', { default: false })

const t = useMessages('cloud/editor')
const target = computed(() =>
  document
    ? cloudShareTarget({
        providerId: CLOUD_STORAGE_PROVIDER_ID,
        profileId: document.serverId,
        containerId: document.workspaceId,
        documentId: document.documentId
      })
    : null
)
const cloudSharing = useCloudSharing(target)
const { sharing, linkURL, inviting } = cloudSharing
const clipboard = useClipboard({ legacy: true })
// Forevector: a copy is confirmed in a toast, as Figma's "Link copied to clipboard" is.
watch(clipboard.copied, (now) => {
  if (now) toast.info(t.value.shareLinkCopied)
})

const dialogOpen = computed({
  get: () => open.value && sharing.value !== null,
  set: (next) => {
    open.value = next
  }
})
const workspace = computed(() => {
  if (!document) return null
  const found = cloudConnection(document.serverId).workspaces.find(
    (candidate) => candidate.id === document.workspaceId
  )
  return found ? { name: found.name, permission: 'edit' as const } : null
})
const dates = useDateFormat()
const members = computed(() =>
  (sharing.value?.members ?? []).map((member) => ({
    ...member,
    pendingUntil: member.pendingUntil ? dates.format(member.pendingUntil, 'day') : undefined
  }))
)

async function refresh() {
  if (await cloudSharing.refresh()) return
  toast.error(t.value.shareLoadFailed)
  if (sharing.value === null) open.value = false
}

async function changed(outcome: Promise<boolean>) {
  if (!(await outcome)) toast.error(t.value.shareChangeFailed)
}

const invite = (email: string, permission: DocumentPermission) =>
  changed(cloudSharing.invite(email, permission))
const changeMember = (id: string, permission: DocumentPermission | 'remove') =>
  changed(cloudSharing.changeMember(id, permission))
const changeLink = (link: CloudShareLink) => changed(cloudSharing.changeLink(link))
const resetLink = () => changed(cloudSharing.resetLink())

/**
 * Copies the link anyone may follow while the document's link is on, and otherwise its address,
 * which opens it for everyone it is shared with.
 */
function copyLink() {
  const url = sharing.value?.link.access === 'link' ? linkURL.value : address
  if (url) void clipboard.copy(url)
  else toast.error(t.value.shareLoadFailed)
}

watch(
  () => [open.value, target.value] as const,
  ([isOpen, current]) => {
    if (!current) open.value = false
    else if (isOpen) void refresh()
  },
  { immediate: true }
)
</script>

<template>
  <CloudShareDialog
    v-if="target"
    v-model:open="dialogOpen"
    :document-name="name"
    :workspace="workspace"
    :members="members"
    :link="sharing?.link ?? { access: 'restricted' }"
    :can-manage="sharing?.canManage ?? false"
    :links="sharing?.links"
    :inviting="inviting"
    :copied="clipboard.copied.value"
    :address-copyable="!!address"
    @invite="invite"
    @change-member="changeMember"
    @change-link="changeLink"
    @copy-link="copyLink"
    @reset-link="resetLink"
  />
</template>
