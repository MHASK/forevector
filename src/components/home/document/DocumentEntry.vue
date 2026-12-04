<script setup lang="ts">
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSeparator,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import {
  computed,
  nextTick,
  normalizeClass,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
  type Component,
  type HTMLAttributes
} from 'vue'

import { useInlineRename } from '@open-pencil/vue/editor/inline-rename'
import { useMessages } from '@open-pencil/vue/i18n'

import { useCollabIdentity } from '@/app/collab/identity'
import { initials } from '@/app/presence/initials'
import { DOCUMENT_KIND_ICONS, type ListedDocumentKind } from '@/components/document/kinds'
import { cardMenuGroups, ownerColor, type CardMenu } from '@/components/home/document/card-menu'
import { personFill } from '@/components/presence/color'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import iconButtonTheme from '@/theme/button/icon-button'
import documentEntryTheme, { documentMenu } from '@/theme/home/document-entry'

const documentEntry = tv(documentEntryTheme)
const iconButton = tv(iconButtonTheme)

const {
  name,
  kind,
  metadata,
  previewURL,
  view = 'grid',
  disabled = false,
  menu,
  location,
  icon,
  starred,
  owner,
  class: className
} = defineProps<{
  name: string
  /** A design or a board, marked before the name as Figma marks its files; unknown leaves no mark. */
  kind?: ListedDocumentKind
  metadata: string
  previewURL?: string | null
  view?: 'grid' | 'list'
  disabled?: boolean
  /**
   * The entry's menu, opened by right-clicking, Shift+F10 or the Menu key, or a list row's ⋯; none
   * without it. Forevector: the reference's items in its groups (`card-menu.ts`).
   */
  menu?: CardMenu
  /** Forevector: where it is, as the list's last column says, such as a workspace or this device. */
  location?: string
  /**
   * Forevector: a mark of its own in place of the kind's, as a canvas project's frame; with no
   * preview, a card shows it centred on the canvas color.
   */
  icon?: Component
  /**
   * Forevector: whether it is starred, for its menu's item and the star after its name; left
   * out, it has neither. The item emits `star` to toggle it.
   */
  starred?: boolean
  /**
   * Forevector: whose file it is, whose face a card shows: this device's person when left out,
   * none for null.
   */
  owner?: { id: string; name: string; image?: string | null } | null
  class?: HTMLAttributes['class']
}>()
const emit = defineEmits<{
  open: []
  delete: []
  select: [id: string]
  star: []
  rename: [name: string]
}>()
const identity = useCollabIdentity()
const face = computed(() => {
  if (view !== 'grid' || owner === null) return null
  const person = owner ?? { id: 'self', name: identity.name.value, image: null }
  const color = owner ? ownerColor(person.id) : identity.color
  return { image: person.image ?? null, initials: initials(person.name), fill: personFill(color) }
})
const imageFailed = ref(false)
watch(
  () => face.value?.image,
  () => {
    imageFailed.value = false
  }
)
const styles = computed(() => documentEntry({ view, kind, face: face.value !== null }))
const mark = computed(() => icon ?? (kind ? DOCUMENT_KIND_ICONS[kind] : undefined))
const files = useMessages('files')
const kindLabel = computed(() =>
  kind
    ? {
        design: files.value.createDesign,
        board: files.value.createBoard,
        slides: files.value.createSlides,
        canvas: files.value.createCanvas
      }[kind]
    : null
)
const menuUI = useMenuUI(documentMenu)
const groups = computed(() => (menu ? cardMenuGroups(menu, starred, files.value) : []))

const nameElement = useTemplateRef<HTMLElement>('nameElement')
const titleElement = useTemplateRef<HTMLElement>('titleElement')
const nameInput = useTemplateRef<HTMLInputElement>('nameInput')
const rename = useInlineRename<'name'>((_id, value) => emit('rename', value))
const renaming = shallowRef<Record<string, string> | null>(null)
let renameOnClose = false
watch(rename.editingId, (id) => {
  if (id === null) renaming.value = null
})

function startRename() {
  const nameBox = nameElement.value?.getBoundingClientRect()
  const titleBox = titleElement.value?.getBoundingClientRect()
  const surface = nameElement.value?.closest('[data-slot="surface"]')?.getBoundingClientRect()
  if (!nameBox || !titleBox || !surface || !nameElement.value) return
  // The field lies over the name, to the title row's end, in the name's own type.
  renaming.value = {
    left: `${nameBox.left - surface.left - 4}px`,
    top: `${titleBox.top - surface.top}px`,
    width: `${titleBox.right - nameBox.left + 4}px`,
    height: `${titleBox.height}px`,
    font: getComputedStyle(nameElement.value).font
  }
  rename.start('name', name)
  void nextTick(() => rename.focusInput(nameInput.value))
}

function renameKeydown(event: KeyboardEvent) {
  // Home's own keys, such as walking the list, wait while the name is edited.
  event.stopPropagation()
  rename.onKeydown(event)
}

function run(id: string) {
  if (id === 'open') emit('open')
  else if (id === 'star') emit('star')
  else if (id === 'delete') emit('delete')
  else if (id === 'rename') renameOnClose = true
  else emit('select', id)
}

/** Rename starts once the menu has closed, so the focus it gives back goes to the field. */
function menuClosed(event: Event) {
  if (!renameOnClose) return
  renameOnClose = false
  event.preventDefault()
  startRename()
}

function openMenuFromKeys(event: KeyboardEvent) {
  if (!menu || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return
  event.preventDefault()
  const target = event.currentTarget as HTMLElement
  const box = target.getBoundingClientRect()
  target.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: box.left + box.width / 2,
      clientY: box.top + box.height / 2
    })
  )
}
</script>

<template>
  <!--
    The entry's own element is its root, so a parent's directives and attributes reach it, as the
    preview directives of Home do; under the context menu they would land on a fragment.
    Forevector: no star or ⋯ on a card, as the reference has none; its face ends the name's row.
  -->
  <div
    data-slot="document-entry"
    :data-kind="kind"
    :class="styles.root({ class: normalizeClass(className) })"
  >
    <AppContextMenuRoot :disabled="!menu">
      <AppContextMenuTrigger as="div" data-slot="surface" :class="styles.surface()">
        <button
          type="button"
          :disabled="disabled"
          data-slot="trigger"
          :class="styles.trigger()"
          @click="emit('open')"
          @keydown="openMenuFromKeys"
        >
          <span v-if="view === 'grid'" data-slot="preview" :class="styles.preview()">
            <img v-if="previewURL" :src="previewURL" alt="" :class="styles.image()" />
            <component :is="icon" v-else-if="icon" :class="styles.cover()" aria-hidden="true" />
            <icon-lucide-file-image v-else :class="styles.fallback()" />
          </span>
          <component :is="mark" v-else-if="mark" :class="styles.icon()" aria-hidden="true" />
          <icon-lucide-file-image v-else :class="styles.icon()" />
          <span data-slot="body" :class="styles.body()">
            <span ref="titleElement" data-slot="title" :class="styles.title()">
              <component
                :is="mark"
                v-if="mark && view === 'grid'"
                :class="styles.kind()"
                aria-hidden="true"
              />
              <span v-if="kindLabel" class="sr-only">{{ kindLabel }},</span>
              <span
                ref="nameElement"
                data-slot="name"
                :class="[styles.name(), renaming && 'invisible']"
                >{{ name }}</span
              >
              <icon-lucide-star
                v-if="starred"
                data-test-id="home-document-starred"
                role="img"
                :aria-label="files.starred"
                :class="styles.star()"
              />
              <span v-if="$slots.status" data-slot="status" :class="styles.status()">
                <slot name="status" />
              </span>
            </span>
            <span data-slot="metadata" :class="styles.metadata()">{{ metadata }}</span>
          </span>
          <span v-if="view === 'list'" :class="styles.trailingMetadata()">{{ metadata }}</span>
          <span v-if="view === 'list' && location !== undefined" :class="styles.location()">
            {{ location }}
          </span>
        </button>
        <!-- Forevector: Rename edits the name in place, over the name. -->
        <input
          v-if="renaming"
          ref="nameInput"
          data-test-id="home-document-rename-input"
          :aria-label="files.cardRename"
          :value="name"
          :style="renaming"
          :class="styles.renameInput()"
          @blur="rename.commit('name', $event)"
          @keydown="renameKeydown"
          @click.stop
        />
        <span
          v-if="face"
          data-slot="owner"
          :class="styles.owner()"
          :style="face.image && !imageFailed ? undefined : { background: face.fill }"
        >
          <img
            v-if="face.image && !imageFailed"
            :src="face.image"
            alt=""
            referrerpolicy="no-referrer"
            class="size-full object-cover"
            @error="imageFailed = true"
          />
          <template v-else>{{ face.initials }}</template>
        </span>
        <div v-if="$slots.actions" data-slot="actions" :class="styles.actions()">
          <slot name="actions" />
        </div>
        <AppDropdownMenuRoot v-if="menu && view === 'list'">
          <DropdownMenuTrigger
            :aria-label="menu.actions"
            data-test-id="home-document-actions"
            :class="iconButton({ size: 'xs', class: styles.menuTrigger() })"
          >
            <icon-lucide-ellipsis class="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent
              align="end"
              :side-offset="4"
              :class="menuUI.content"
              @close-auto-focus="menuClosed"
            >
              <MenuScrollArea>
                <template v-for="(group, index) in groups" :key="index">
                  <DropdownMenuSeparator v-if="index > 0" :class="menuUI.separator" />
                  <DropdownMenuItem
                    v-for="item in group"
                    :key="item.id"
                    :class="menuUI.item"
                    :disabled="item.disabled"
                    :data-test-id="`home-document-${item.id}`"
                    @select="run(item.id)"
                  >
                    {{ item.label }}
                  </DropdownMenuItem>
                </template>
              </MenuScrollArea>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </AppDropdownMenuRoot>
      </AppContextMenuTrigger>
      <ContextMenuPortal v-if="menu">
        <ContextMenuContent :class="menuUI.content" @close-auto-focus="menuClosed">
          <MenuScrollArea>
            <template v-for="(group, index) in groups" :key="index">
              <ContextMenuSeparator v-if="index > 0" :class="menuUI.separator" />
              <ContextMenuItem
                v-for="item in group"
                :key="item.id"
                :class="menuUI.item"
                :disabled="item.disabled"
                :data-test-id="`home-document-${item.id}`"
                @select="run(item.id)"
              >
                {{ item.label }}
              </ContextMenuItem>
            </template>
          </MenuScrollArea>
        </ContextMenuContent>
      </ContextMenuPortal>
    </AppContextMenuRoot>
  </div>
</template>
