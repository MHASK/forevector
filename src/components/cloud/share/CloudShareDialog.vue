<script setup lang="ts">
import {
  DialogClose,
  DialogTitle,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  RadioGroupItem,
  RadioGroupRoot
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { CloudLinkPolicy } from '@/app/cloud/sharing/document'
import AccountAvatar from '@/components/presence/AccountAvatar.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogBody from '@/components/ui/dialog/AppDialogBody.vue'
import AppDialogFooter from '@/components/ui/dialog/AppDialogFooter.vue'
import AppDialogHeader from '@/components/ui/dialog/AppDialogHeader.vue'
import AppDialogRoot from '@/components/ui/dialog/AppDialogRoot.vue'
import { useDialogUI } from '@/components/ui/dialog/ui'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import Tip from '@/components/ui/overlay/Tip.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import cloudShareTheme from '@/theme/cloud/share'

import type { SharePermission, ShareMember, ShareLinkState } from './types'

const cloudShare = tv(cloudShareTheme)

/**
 * Who can open a Cloud document and how: people invited by email, the workspace it lives in, and
 * whether anyone with the link may open it. Links are kept only as a hash on the server, so a
 * link made on another device has to be reset before it can be copied here.
 *
 * Forevector: laid out as Figma's "Share this file" (research/figma-sharing.md): Copy link in the
 * header, the invite field with its role picker inside, then "Who has access": the link's row,
 * which opens Share settings, and a row per person with a role menu. Embedding gets its own card
 * underneath, as Figma's other ways to share do. There is no footer; changes apply as made.
 */
const {
  workspace = null,
  members,
  link,
  canManage = true,
  inviting = false,
  sendsLink = false,
  addressCopyable = false,
  embeddable = false,
  links = { allowed: true, guestView: true, guestEdit: true }
} = defineProps<{
  /** The document's name; Figma's dialog says "this file" rather than naming it. */
  documentName: string
  /** The workspace the document lives in, when this account belongs to it. */
  workspace?: { name: string; memberCount?: number; permission: SharePermission } | null
  members: ShareMember[]
  link: ShareLinkState
  canManage?: boolean
  inviting?: boolean
  /** Shown once a copy succeeds; the host says so in a toast, as Figma does. */
  copied?: boolean
  /** Whether the link goes out through the system share sheet rather than the clipboard. */
  sendsLink?: boolean
  /** Whether Copy link has the document's own address to copy while its link is off. */
  addressCopyable?: boolean
  /** Whether other sites may show the document in a frame, as the server allows. */
  embeddable?: boolean
  embedCopied?: boolean
  /** What the workspace's plan allows for links, and whether guests may follow them. */
  links?: CloudLinkPolicy
}>()

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{
  invite: [email: string, permission: SharePermission]
  changeMember: [id: string, permission: SharePermission | 'remove']
  changeLink: [state: ShareLinkState]
  copyLink: []
  copyEmbed: []
  resetLink: []
}>()

const ui = cloudShare()
const dialogCls = useDialogUI()
const menuCls = useMenuUI({ content: 'min-w-0', item: 'ps-1 gap-1' })
const t = useMessages('cloud/editor')
const common = useMessages('common')
const email = ref('')
// Forevector: new people can view until someone gives them more, as in Figma.
const invitePermission = ref<SharePermission>('view')
const roleLabel = (permission: SharePermission | 'owner') =>
  ({ owner: t.value.shareOwner, edit: t.value.shareCanEdit, view: t.value.shareCanView })[
    permission
  ]
const roles: SharePermission[] = ['edit', 'view']
const accessOptions = computed(() => [
  { value: 'restricted', label: t.value.shareRestricted },
  { value: 'link', label: t.value.shareAnyoneWithLink }
])
const settable = computed(() => canManage && (links.allowed || link.access === 'link'))
const copyable = computed(() =>
  link.access === 'link' ? link.copyable : addressCopyable && !sendsLink
)

/** Who a link lets in: guests as far as the server allows, and on an edit link viewers first. */
function linkDetail(permission: SharePermission) {
  if (permission === 'edit' ? links.guestEdit : links.guestView) return t.value.shareLinkDetail
  if (permission === 'edit' && links.guestView) return t.value.shareLinkGuestViewDetail
  return t.value.shareLinkSignInDetail
}
/** An embed opens the link without signing in, so it works only where guests may open it. */
const guestsOpenLink = computed(
  () =>
    link.access === 'link' &&
    (link.permission === 'edit' ? links.guestEdit || links.guestView : links.guestView)
)
const embedShown = computed(
  () => link.access === 'link' && link.copyable && embeddable && guestsOpenLink.value
)

/** Forevector: invites every address the field holds, separated by commas or spaces. */
const emails = computed(() => email.value.split(/[\s,;]+/).filter((part) => part.length > 0))

function submitInvite() {
  if (emails.value.length === 0) return
  for (const address of emails.value) emit('invite', address, invitePermission.value)
  email.value = ''
}

/** Figma's Share settings replaces the share card until saved or cancelled. */
const view = ref<'share' | 'settings'>('share')
const draftAccess = ref<ShareLinkState['access']>('restricted')
const draftPermission = ref<SharePermission>('view')
const draftChanged = computed(
  () =>
    draftAccess.value !== link.access ||
    (link.access === 'link' && draftPermission.value !== link.permission)
)

function openSettings() {
  draftAccess.value = link.access
  draftPermission.value = link.access === 'link' ? link.permission : 'view'
  view.value = 'settings'
}

function saveSettings() {
  if (draftAccess.value === 'restricted') emit('changeLink', { access: 'restricted' })
  else if (link.access === 'link')
    emit('changeLink', { ...link, permission: draftPermission.value })
  else emit('changeLink', { access: 'link', permission: draftPermission.value, copyable: true })
  view.value = 'share'
}

watch(open, (isOpen) => {
  if (!isOpen) view.value = 'share'
})
</script>

<template>
  <AppDialogRoot v-model:open="open" size="md" placement="top" :ui="{ content: ui.dialog() }">
    <div v-if="view === 'share'" :class="ui.card()">
      <AppDialogHeader :heading="t.shareThisFile">
        <template #actions>
          <Tip
            v-if="link.access === 'link' && !link.copyable && canManage"
            :label="t.shareResetLinkTip"
          >
            <button type="button" :class="ui.headerLink()" @click="emit('resetLink')">
              <icon-lucide-refresh-cw class="size-3.5" />
              {{ t.shareResetLink }}
            </button>
          </Tip>
          <button
            v-else-if="copyable || (sendsLink && link.access === 'link')"
            type="button"
            :class="ui.headerLink()"
            @click="emit('copyLink')"
          >
            <icon-lucide-share-2 v-if="sendsLink" class="size-3.5" />
            <icon-lucide-link v-else class="size-3.5" />
            {{ sendsLink ? t.shareSendLink : t.shareCopyLink }}
          </button>
        </template>
      </AppDialogHeader>
      <AppDialogBody :ui="{ body: 'pt-0 pb-2' }">
        <form v-if="canManage" :class="ui.invite()" @submit.prevent="submitInvite">
          <div :class="ui.inviteField()">
            <input
              v-model="email"
              type="text"
              inputmode="email"
              autocomplete="email"
              :placeholder="t.shareAddPeople"
              :aria-label="t.shareEmailAddress"
              :class="ui.inviteInput()"
            />
            <AppDropdownMenuRoot v-if="emails.length > 0">
              <DropdownMenuTrigger
                :class="ui.inviteRole()"
                :aria-label="t.shareNewPeoplePermission"
              >
                {{ roleLabel(invitePermission) }}
                <icon-lucide-chevron-down class="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent align="end" :side-offset="4" :class="menuCls.content">
                  <DropdownMenuRadioGroup v-model="invitePermission">
                    <DropdownMenuRadioItem
                      v-for="role in roles"
                      :key="role"
                      :value="role"
                      :class="menuCls.item"
                    >
                      <span class="flex size-4 items-center justify-center">
                        <DropdownMenuItemIndicator class="flex">
                          <icon-lucide-check class="size-3.5" />
                        </DropdownMenuItemIndicator>
                      </span>
                      <span class="ms-1 flex-1">{{ roleLabel(role) }}</span>
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </AppDropdownMenuRoot>
          </div>
          <AppButton
            type="submit"
            size="md"
            color="primary"
            variant="solid"
            class="px-3 font-[550]"
            :loading="inviting"
            :disabled="emails.length === 0"
          >
            {{ t.shareInvite }}
          </AppButton>
        </form>

        <section aria-labelledby="share-people-heading">
          <h3 id="share-people-heading" :class="ui.heading()">{{ t.sharePeopleWithAccess }}</h3>
          <ul :class="ui.list()">
            <li>
              <button
                type="button"
                :class="ui.linkRow()"
                :disabled="!settable"
                @click="openSettings"
              >
                <span :class="ui.rowIcon()">
                  <icon-lucide-globe v-if="link.access === 'link'" class="size-4" />
                  <icon-lucide-lock v-else class="size-4" />
                </span>
                <span :class="ui.rowName()">{{
                  link.access === 'link' ? t.shareAnyoneWithLink : t.shareRestricted
                }}</span>
                <span v-if="link.access === 'link'" class="shrink-0">{{
                  roleLabel(link.permission)
                }}</span>
                <icon-lucide-chevron-right
                  v-if="settable"
                  data-direction="reading"
                  class="size-4 shrink-0"
                />
              </button>
            </li>
            <li v-if="workspace" :class="ui.row()">
              <span :class="ui.teamIcon()" aria-hidden="true">{{
                workspace.name.slice(0, 1).toUpperCase()
              }}</span>
              <span :class="ui.rowName()">{{
                t.shareEveryoneIn({ workspace: workspace.name })
              }}</span>
              <Tip :label="t.shareWorkspacePermissionTip">
                <span :class="ui.rowRole()">{{ roleLabel(workspace.permission) }}</span>
              </Tip>
            </li>
            <li v-for="member in members" :key="member.id" :class="ui.row()">
              <span v-if="member.pendingUntil" :class="ui.rowIcon()">
                <icon-lucide-mail class="size-4" />
              </span>
              <AccountAvatar v-else :id="member.id" :name="member.name" size="sm" />
              <span :class="ui.rowName()">
                {{ member.pendingUntil ? member.email : member.name }}
                <span v-if="member.you" class="text-muted">{{ t.shareYou }}</span>
                <Tip
                  v-if="member.pendingUntil"
                  :label="t.shareInvitationExpires({ date: member.pendingUntil })"
                >
                  <span class="text-muted">{{ t.shareInvited }}</span>
                </Tip>
              </span>
              <span v-if="member.permission === 'owner' || !canManage" :class="ui.rowRole()">
                {{ roleLabel(member.permission) }}
              </span>
              <AppDropdownMenuRoot v-else>
                <DropdownMenuTrigger
                  :class="ui.roleTrigger()"
                  :aria-label="t.shareAccessFor({ name: member.name })"
                >
                  {{ roleLabel(member.permission) }}
                  <icon-lucide-chevron-down class="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent align="end" :side-offset="4" :class="menuCls.content">
                    <DropdownMenuRadioGroup
                      :model-value="member.permission"
                      @update:model-value="
                        emit('changeMember', member.id, $event as SharePermission)
                      "
                    >
                      <DropdownMenuRadioItem
                        v-for="role in roles"
                        :key="role"
                        :value="role"
                        :class="menuCls.item"
                      >
                        <span class="flex size-4 items-center justify-center">
                          <DropdownMenuItemIndicator class="flex">
                            <icon-lucide-check class="size-3.5" />
                          </DropdownMenuItemIndicator>
                        </span>
                        <span class="ms-1 flex-1">{{ roleLabel(role) }}</span>
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                    <DropdownMenuSeparator :class="menuCls.separator" />
                    <DropdownMenuItem
                      :class="menuCls.item"
                      @select="emit('changeMember', member.id, 'remove')"
                    >
                      <span class="ms-5 flex-1">{{ t.shareRemoveAccess }}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </AppDropdownMenuRoot>
            </li>
          </ul>
        </section>
      </AppDialogBody>
    </div>

    <div v-else :class="ui.card()">
      <header data-slot="dialog-header" :class="[dialogCls.header, 'ps-2']">
        <button type="button" :class="ui.back()" :aria-label="common.back" @click="view = 'share'">
          <icon-lucide-chevron-left data-direction="reading" class="size-4" />
        </button>
        <div :class="dialogCls.heading">
          <DialogTitle data-slot="dialog-title" :class="dialogCls.title">{{
            t.shareSettings
          }}</DialogTitle>
        </div>
        <DialogClose as-child>
          <button
            type="button"
            data-slot="dialog-close"
            :class="dialogCls.close"
            :aria-label="common.close"
          >
            <icon-lucide-x class="size-4" />
          </button>
        </DialogClose>
      </header>
      <AppDialogBody>
        <h3 :class="ui.settingsLabel()">{{ t.shareWhoCanAccess }}</h3>
        <AppSelect
          v-model="draftAccess"
          :label="t.shareWhoCanAccess"
          :options="accessOptions"
          size="md"
          :ui="{ trigger: 'w-full' }"
        />
        <p :class="ui.help()">
          {{
            draftAccess === 'link'
              ? linkDetail(draftPermission)
              : links.allowed
                ? t.shareRestrictedDetail
                : t.shareRestrictedNoLinksDetail
          }}
        </p>
        <fieldset v-if="draftAccess === 'link'" class="m-0 border-none p-0">
          <legend :class="ui.legend()">{{ t.shareWhatCanTheyDo }}</legend>
          <RadioGroupRoot v-model="draftPermission" :class="ui.radios()">
            <label v-for="role in roles" :key="role" :class="ui.radio()">
              <RadioGroupItem :value="role" :class="ui.radioMark()" />
              {{ role === 'edit' ? t.shareEdit : t.shareView }}
            </label>
          </RadioGroupRoot>
        </fieldset>
      </AppDialogBody>
      <AppDialogFooter>
        <AppButton @click="view = 'share'">{{ common.cancel }}</AppButton>
        <AppButton color="primary" variant="solid" :disabled="!draftChanged" @click="saveSettings">
          {{ common.save }}
        </AppButton>
      </AppDialogFooter>
    </div>

    <div v-if="view === 'share' && embedShown" :class="ui.card()">
      <div :class="ui.actions()">
        <Tip :label="t.shareEmbedTip">
          <button type="button" :class="ui.action()" @click="emit('copyEmbed')">
            <span :class="ui.rowIcon()"><icon-lucide-code class="size-4" /></span>
            <span class="min-w-0 flex-1 truncate">{{ t.shareCopyEmbed }}</span>
          </button>
        </Tip>
      </div>
    </div>
  </AppDialogRoot>
</template>
