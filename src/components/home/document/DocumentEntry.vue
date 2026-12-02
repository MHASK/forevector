<script setup lang="ts">
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, normalizeClass, type Component, type HTMLAttributes } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

// Forevector: canvas projects are listed too.
import { DOCUMENT_KIND_ICONS, type ListedDocumentKind } from '@/components/document/kinds'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import iconButtonTheme from '@/theme/button/icon-button'
import documentEntryTheme from '@/theme/home/document-entry'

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
   * Labels of the entry's menu, opened from its ⋯ button or by right-clicking; none without them.
   * `destructive: false` marks an item that only takes the entry off a list, such as Recents.
   */
  menu?: {
    actions: string
    delete: string
    destructive?: boolean
    /** Forevector: more items above Delete, such as Move to project; each emits `select`. */
    items?: { id: string; label: string; icon?: Component }[]
  }
  /** Forevector: where it is, as the list's last column says, such as a workspace or this device. */
  location?: string
  /**
   * Forevector: a mark of its own in place of the kind's, as a canvas project's frame; with no
   * preview, a card shows it centred on the canvas color.
   */
  icon?: Component
  /**
   * Forevector: whether it is starred, for its menu and its card's star to say; left out, it has
   * no star. Each emits `star` to toggle it.
   */
  starred?: boolean
  class?: HTMLAttributes['class']
}>()
const emit = defineEmits<{ open: []; delete: []; select: [id: string]; star: [] }>()
const styles = computed(() => documentEntry({ view, kind, menu: Boolean(menu) }))
/** Forevector: the mark before the name: its own, or its kind's. */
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
const menuUI = computed(() =>
  useMenuUI({
    content: 'min-w-40',
    item: menu?.destructive === false ? 'justify-start gap-2' : 'justify-start gap-2 text-error'
  })
)
const plainItem = useMenuUI({ item: 'justify-start gap-2' }).item
const starLabel = computed(() =>
  starred ? files.value.removeFromStarred : files.value.addToStarred
)
</script>

<template>
  <!--
    The entry's own element is its root, so a parent's directives and attributes reach it, as the
    preview directives of Home do; under the context menu they would land on a fragment.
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
        >
          <span v-if="view === 'grid'" data-slot="preview" :class="styles.preview()">
            <img v-if="previewURL" :src="previewURL" alt="" :class="styles.image()" />
            <component :is="icon" v-else-if="icon" :class="styles.cover()" aria-hidden="true" />
            <icon-lucide-file-image v-else :class="styles.fallback()" />
          </span>
          <component :is="mark" v-else-if="mark" :class="styles.icon()" aria-hidden="true" />
          <icon-lucide-file-image v-else :class="styles.icon()" />
          <span data-slot="body" :class="styles.body()">
            <span data-slot="title" :class="styles.title()">
              <component
                :is="mark"
                v-if="mark && view === 'grid'"
                :class="styles.kind()"
                aria-hidden="true"
              />
              <!-- Forevector: a card's footer always leads with a mark, as Figma's do. -->
              <icon-lucide-file
                v-else-if="view === 'grid'"
                :class="[styles.kind(), 'text-muted']"
                aria-hidden="true"
              />
              <span v-if="kindLabel" class="sr-only">{{ kindLabel }},</span>
              <span data-slot="name" :class="styles.name()">{{ name }}</span>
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
        <div v-if="$slots.actions" data-slot="actions" :class="styles.actions()">
          <slot name="actions" />
        </div>
        <!-- Forevector: a card's star, beside its menu, as Figma's file browser shows it. -->
        <button
          v-if="starred !== undefined && view === 'grid'"
          type="button"
          :aria-label="starLabel"
          :aria-pressed="starred"
          :data-starred="starred"
          data-test-id="home-document-star"
          :class="iconButton({ size: 'xs', class: styles.star() })"
          @click="emit('star')"
        >
          <icon-lucide-star :class="['size-3.5', starred && 'fill-current']" />
        </button>
        <AppDropdownMenuRoot v-if="menu">
          <DropdownMenuTrigger
            :aria-label="menu.actions"
            data-test-id="home-document-actions"
            :class="iconButton({ size: 'xs', class: styles.menuTrigger() })"
          >
            <icon-lucide-ellipsis class="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent align="end" :side-offset="4" :class="menuUI.content">
              <MenuScrollArea>
                <DropdownMenuItem
                  v-if="starred !== undefined"
                  :class="plainItem"
                  data-test-id="home-document-star-item"
                  @select="emit('star')"
                >
                  <icon-lucide-star :class="[menuUI.icon, starred && 'fill-current']" />
                  {{ starLabel }}
                </DropdownMenuItem>
                <DropdownMenuItem
                  v-for="item in menu.items"
                  :key="item.id"
                  :class="plainItem"
                  @select="emit('select', item.id)"
                >
                  <component :is="item.icon" v-if="item.icon" :class="menuUI.icon" />
                  {{ item.label }}
                </DropdownMenuItem>
                <DropdownMenuItem
                  :class="menuUI.item"
                  data-test-id="home-document-delete"
                  @select="emit('delete')"
                >
                  <icon-lucide-trash-2 v-if="menu.destructive !== false" :class="menuUI.icon" />
                  <icon-lucide-x v-else :class="menuUI.icon" />
                  {{ menu.delete }}
                </DropdownMenuItem>
              </MenuScrollArea>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </AppDropdownMenuRoot>
      </AppContextMenuTrigger>
      <ContextMenuPortal v-if="menu">
        <ContextMenuContent :class="menuUI.content">
          <MenuScrollArea>
            <ContextMenuItem v-if="starred !== undefined" :class="plainItem" @select="emit('star')">
              <icon-lucide-star :class="[menuUI.icon, starred && 'fill-current']" />
              {{ starLabel }}
            </ContextMenuItem>
            <ContextMenuItem
              v-for="item in menu.items"
              :key="item.id"
              :class="plainItem"
              @select="emit('select', item.id)"
            >
              <component :is="item.icon" v-if="item.icon" :class="menuUI.icon" />
              {{ item.label }}
            </ContextMenuItem>
            <ContextMenuItem :class="menuUI.item" @select="emit('delete')">
              <icon-lucide-trash-2 v-if="menu.destructive !== false" :class="menuUI.icon" />
              <icon-lucide-x v-else :class="menuUI.icon" />
              {{ menu.delete }}
            </ContextMenuItem>
          </MenuScrollArea>
        </ContextMenuContent>
      </ContextMenuPortal>
    </AppContextMenuRoot>
  </div>
</template>
