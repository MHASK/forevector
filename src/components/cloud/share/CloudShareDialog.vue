<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  PopoverClose,
  PopoverContent,
  PopoverPortal
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { cloudShareAnchor } from '@/app/cloud/sharing/dialog'
import type { CloudLinkPolicy } from '@/app/cloud/sharing/document'
import AccountAvatar from '@/components/presence/AccountAvatar.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import Tip from '@/components/ui/overlay/Tip.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import cloudShareTheme from '@/theme/cloud/share'
import sharePopoverTheme from '@/theme/forevector/share-popover'

import type { SharePermission, ShareMember, ShareLinkState } from './types'

/**
 * Who can open a Cloud document and how: people invited by email, the workspace it lives in, and
 * whether anyone with the link may open it. Links are kept only as a hash on the server, so a
 * link made on another device has to be reset before it can be copied here.
 *
 * Forevector: laid out in the measured Share popover's frame (panel-spec § 18a), hanging from the
 * Share button: the invite field with its role picker inside, then who has access, a row per
 * person with a role menu, then the access field, which lists the link's roles and invited people
 * only, then Copy link, and a footnote line for resetting the link and copying an embed code.
 * Every change applies as made.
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
  /** The document's name; the popover says "this file" rather than naming it. */
  documentName: string
  /** The workspace the document lives in, when this account belongs to it. */
  workspace?: { name: string; memberCount?: number; permission: SharePermission } | null
  members: ShareMember[]
  link: ShareLinkState
  canManage?: boolean
  inviting?: boolean
  /** Shown once a copy succeeds; the host confirms it in Share's notice. */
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

const ui = tv(cloudShareTheme)()
const share = tv(sharePopoverTheme)()
const popoverCls = usePopoverUI({ content: 'z-50 w-[18.75rem] p-3 text-xs leading-4' })
const menuCls = useMenuUI({ content: 'min-w-0', item: share.item() })
const selectUI = { trigger: share.trigger(), item: share.item(), indicator: share.indicator() }
const t = useMessages('cloud/editor')
const access = useMessages('work/room-access')
const common = useMessages('common')
const email = ref('')
// Forevector: new people can view until someone gives them more, as in Figma.
const invitePermission = ref<SharePermission>('view')
// Forevector: commenting sits between editing and viewing.
const roleLabel = (permission: SharePermission | 'owner') =>
  ({
    owner: t.value.shareOwner,
    edit: t.value.shareCanEdit,
    comment: t.value.shareCanComment,
    view: t.value.shareCanView
  })[permission]
const roles: SharePermission[] = ['edit', 'comment', 'view']
const linkSentence = (permission: SharePermission) =>
  ({
    edit: access.value.linkCanEdit,
    comment: access.value.linkCanComment,
    view: access.value.linkCanView
  })[permission]
const settable = computed(() => canManage && (links.allowed || link.access === 'link'))
const copyable = computed(() =>
  link.access === 'link' ? link.copyable : addressCopyable && !sendsLink
)
const canCopy = computed(() => copyable.value || (sendsLink && link.access === 'link'))
const resettable = computed(() => link.access === 'link' && !link.copyable && canManage)

type AccessChoice = SharePermission | 'restricted'
const accessOptions = computed(() => [
  ...(links.allowed || link.access === 'link'
    ? roles.map((role) => ({ value: role as AccessChoice, label: linkSentence(role) }))
    : []),
  { value: 'restricted' as AccessChoice, label: t.value.shareRestricted }
])
const accessChoice = computed({
  get: (): AccessChoice => (link.access === 'link' ? link.permission : 'restricted'),
  set: (choice: AccessChoice) => {
    if (choice === 'restricted') emit('changeLink', { access: 'restricted' })
    else if (link.access === 'link') emit('changeLink', { ...link, permission: choice })
    else emit('changeLink', { access: 'link', permission: choice, copyable: true })
  }
})
const accessLabel = computed(
  () => accessOptions.value.find((option) => option.value === accessChoice.value)?.label ?? ''
)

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

const reference = computed(
  () =>
    cloudShareAnchor.value ?? {
      getBoundingClientRect: () => new DOMRect(window.innerWidth - 12, 8, 0, 24)
    }
)

function keepForAnchor(event: CustomEvent<{ originalEvent: Event }>) {
  const target = event.detail.originalEvent.target
  if (target instanceof Node && cloudShareAnchor.value?.contains(target)) event.preventDefault()
}
</script>

<template>
  <AppPopoverRoot v-model:open="open">
    <PopoverPortal>
      <PopoverContent
        data-test-id="cloud-share-popover"
        :reference="reference"
        :class="popoverCls.content"
        side="bottom"
        align="end"
        :side-offset="6"
        :align-offset="-7"
        :collision-padding="5"
        @open-auto-focus.prevent
        @interact-outside="keepForAnchor"
      >
        <PopoverClose class="sr-only">{{ common.close }}</PopoverClose>

        <form v-if="canManage" :class="ui.invite()" @submit.prevent="submitInvite">
          <div :class="ui.inviteField()">
            <span :class="share.fieldIcon()" aria-hidden="true"><icon-lucide-mail /></span>
            <input
              v-model="email"
              type="text"
              inputmode="email"
              autocomplete="email"
              :placeholder="t.shareEmailAddress"
              :aria-label="t.shareAddPeople"
              :class="ui.inviteInput()"
            />
            <AppDropdownMenuRoot v-if="emails.length > 0">
              <DropdownMenuTrigger
                :class="ui.roleTrigger()"
                :aria-label="t.shareNewPeoplePermission"
              >
                {{ roleLabel(invitePermission) }}
                <icon-lucide-chevron-down />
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
                      <DropdownMenuItemIndicator :class="ui.menuCheck()">
                        <icon-lucide-check />
                      </DropdownMenuItemIndicator>
                      {{ roleLabel(role) }}
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </AppDropdownMenuRoot>
          </div>
          <button
            type="submit"
            :class="share.control()"
            :disabled="emails.length === 0 || inviting"
          >
            {{ t.shareInvite }}
          </button>
        </form>

        <ul
          :class="ui.list({ class: canManage ? '' : 'mt-0' })"
          :aria-label="t.sharePeopleWithAccess"
        >
          <li v-if="workspace" :class="ui.row()">
            <span :class="ui.teamFace()" aria-hidden="true">{{
              workspace.name.slice(0, 1).toUpperCase()
            }}</span>
            <span :class="ui.who()">
              <span :class="ui.name()">{{ t.shareEveryoneIn({ workspace: workspace.name }) }}</span>
            </span>
            <Tip :label="t.shareWorkspacePermissionTip">
              <span :class="ui.role()">{{ roleLabel(workspace.permission) }}</span>
            </Tip>
          </li>
          <li v-for="member in members" :key="member.id" :class="ui.row()">
            <span v-if="member.pendingUntil" :class="ui.face()" aria-hidden="true">
              <icon-lucide-mail />
            </span>
            <AccountAvatar v-else :id="member.id" :name="member.name" size="xs" />
            <span :class="ui.who()">
              <span :class="ui.name()">{{ member.pendingUntil ? member.email : member.name }}</span>
              <span v-if="member.you" :class="ui.aside()">{{ t.shareYou }}</span>
              <Tip
                v-if="member.pendingUntil"
                :label="t.shareInvitationExpires({ date: member.pendingUntil })"
              >
                <span :class="ui.aside()">{{ t.shareInvited }}</span>
              </Tip>
            </span>
            <span v-if="member.permission === 'owner' || !canManage" :class="ui.role()">
              {{ roleLabel(member.permission) }}
            </span>
            <AppDropdownMenuRoot v-else>
              <DropdownMenuTrigger
                :class="ui.roleTrigger()"
                :aria-label="t.shareAccessFor({ name: member.name })"
              >
                {{ roleLabel(member.permission) }}
                <icon-lucide-chevron-down />
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent align="end" :side-offset="4" :class="menuCls.content">
                  <DropdownMenuRadioGroup
                    :model-value="member.permission"
                    @update:model-value="emit('changeMember', member.id, $event as SharePermission)"
                  >
                    <DropdownMenuRadioItem
                      v-for="role in roles"
                      :key="role"
                      :value="role"
                      :class="menuCls.item"
                    >
                      <DropdownMenuItemIndicator :class="ui.menuCheck()">
                        <icon-lucide-check />
                      </DropdownMenuItemIndicator>
                      {{ roleLabel(role) }}
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator :class="menuCls.separator" />
                  <DropdownMenuItem
                    :class="menuCls.item"
                    @select="emit('changeMember', member.id, 'remove')"
                  >
                    {{ t.shareRemoveAccess }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </AppDropdownMenuRoot>
          </li>
        </ul>

        <div :class="ui.access()">
          <AppSelect
            v-if="settable"
            v-model="accessChoice"
            size="md"
            :label="t.shareWhoCanAccess"
            :options="accessOptions"
            :ui="selectUI"
          >
            <template #leading>
              <span :class="share.fieldIcon()" aria-hidden="true">
                <icon-lucide-globe v-if="link.access === 'link'" />
                <icon-lucide-lock v-else />
              </span>
            </template>
          </AppSelect>
          <div v-else :class="share.field()">
            <span :class="share.fieldIcon()" aria-hidden="true">
              <icon-lucide-globe v-if="link.access === 'link'" />
              <icon-lucide-lock v-else />
            </span>
            <span :class="share.fieldText()">{{ accessLabel }}</span>
          </div>
        </div>

        <button
          v-if="canCopy || resettable"
          type="button"
          :class="share.strong({ class: 'mt-3' })"
          :disabled="!canCopy"
          @click="emit('copyLink')"
        >
          {{ sendsLink ? t.shareSendLink : t.shareCopyLink }}
        </button>

        <p v-if="resettable || embedShown" :class="share.footnote()">
          <Tip v-if="resettable" :label="t.shareResetLinkTip">
            <button type="button" :class="share.action()" @click="emit('resetLink')">
              {{ t.shareResetLink }}
            </button>
          </Tip>
          <Tip v-if="embedShown" :label="t.shareEmbedTip">
            <button type="button" :class="share.action()" @click="emit('copyEmbed')">
              {{ t.shareCopyEmbed }}
            </button>
          </Tip>
        </p>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
