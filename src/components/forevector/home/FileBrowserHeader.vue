<script setup lang="ts">
import { useRouter } from 'vue-router'

import type { DocumentKind } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { openCanvasTab, SHOWS_TABS } from '@/app/forevector/canvas/tabs'
import { offersKind, OFFERS_CANVAS } from '@/app/forevector/kinds'
import { DOCUMENT_KIND_ICONS } from '@/components/document/kinds'
import Tip from '@/components/ui/overlay/Tip.vue'

import FileBrowserMore from './FileBrowserMore.vue'
import { fileBrowser } from './ui'

/**
 * Forevector: the file browser's header, drawn as Aura's 40px page header: the page's name,
 * Import where files land (Drafts, a workspace, a project), then a button for each kind of file
 * Home offers to create (`@/app/forevector/kinds`: Design only, for now), and More, which imports
 * from every page.
 */
const {
  heading,
  destination = null,
  creatingDisabled = false,
  importable = false
} = defineProps<{
  /** The page's name. */
  heading: string
  /** The place a new file is created in, when it is not a local file. */
  destination?: string | null
  /** Home does not know yet where a new file would go, as while Cloud checks the session. */
  creatingDisabled?: boolean
  /** The page is a place files are imported into, so the header offers Import. */
  importable?: boolean
}>()
const emit = defineEmits<{ 'new-document': [kind: DocumentKind]; import: [] }>()

/**
 * What Home creates, each as Aura's Create: its primary button, the kind's mark in the button's
 * own ink.
 */
const CREATE_CHOICES = (
  [
    { kind: 'design', label: 'createDesign' },
    { kind: 'board', label: 'createBoard' },
    { kind: 'slides', label: 'createSlides' }
  ] as const satisfies ReadonlyArray<{ kind: DocumentKind; label: string }>
).filter((choice) => offersKind(choice.kind))

const files = useMessages('files')
const ui = fileBrowser()
const router = useRouter()

/** The artboard canvas, for HTML artboard projects: a tab of its own on the desktop. */
function openCanvas() {
  if (SHOWS_TABS) openCanvasTab(files.value.createCanvas)
  else void router.push('/canvas')
}
</script>

<template>
  <header :class="ui.bar()">
    <h1 :class="ui.heading()" data-test-id="home-title">{{ heading }}</h1>
    <div :class="ui.pills()">
      <button
        v-if="importable"
        type="button"
        :class="ui.pill()"
        data-test-id="home-import-pill"
        :disabled="creatingDisabled"
        @click="emit('import')"
      >
        <icon-lucide-import :class="ui.pillIcon()" aria-hidden="true" />
        {{ files.importLabel }}
      </button>
      <Tip
        v-for="choice in CREATE_CHOICES"
        :key="choice.kind"
        :label="destination ? files.createIn({ place: destination }) : ''"
        :disabled="!destination"
        side="bottom"
      >
        <button
          type="button"
          :class="ui.create()"
          v-test-id="`home-new-${choice.kind}`"
          :disabled="creatingDisabled"
          @click="emit('new-document', choice.kind)"
        >
          <component
            :is="DOCUMENT_KIND_ICONS[choice.kind]"
            :class="ui.pillIcon()"
            aria-hidden="true"
          />
          {{ files[choice.label] }}
        </button>
      </Tip>
      <button
        v-if="OFFERS_CANVAS"
        type="button"
        :class="ui.pill()"
        data-test-id="home-new-canvas"
        @click="openCanvas"
      >
        <icon-lucide-frame :class="ui.pillIcon()" aria-hidden="true" />
        {{ files.createCanvas }}
      </button>
      <FileBrowserMore @import="emit('import')" />
    </div>
  </header>
</template>
