<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { useOverlayOpen } from '@open-pencil/vue/lifecycle/overlays'

import { nativeSizePx } from '@/app/forevector/interface-scale/native-size'
import { titleBar, windowButtonsShown } from '@/app/shell/title-bar'
import WindowControls from '@/components/shell/WindowControls.vue'

import OnboardingSteps from './OnboardingSteps.vue'
import { onboarding } from './ui'

/**
 * Forevector: the frame the first run sits in, as Aura's OnboardingShell and SetupFlow: the whole
 * window, the steps down the left and one page beside them. A new page rises into place
 * (`pageKey` names it). On the desktop the top 56px are the window's title bar: they drag the
 * window, leave the macOS traffic lights their corner, and keep Windows' own buttons. There is no
 * Escape: until setup is done there is nowhere to go back to.
 */
const { steps, current, furthest, pageKey, label } = defineProps<{
  steps: readonly { id: string; label: string }[]
  current: number
  furthest: number
  pageKey: string
  label?: string
}>()
const emit = defineEmits<{ step: [index: number] }>()
const files = useMessages('files')
const ui = onboarding()
// The editor behind it takes no shortcuts while it shows.
useOverlayOpen(true)

const draggable = computed(() => titleBar.value !== 'system')
const windowControls = computed(
  () => titleBar.value === 'window-controls' && windowButtonsShown.value
)
const barStyle = { height: nativeSizePx(56), minHeight: '56px' }
const setupStyle = { paddingTop: `max(${nativeSizePx(56)}, 56px)` }
</script>

<template>
  <div
    :class="ui.root()"
    role="dialog"
    aria-modal="true"
    :aria-label="label ?? files.onboardingSetUp"
    data-test-id="onboarding"
  >
    <!-- The title bar, and the room left under it, keep at least their size on screen under the interface scale. -->
    <div :class="ui.bar()" :style="barStyle" :data-tauri-drag-region="draggable || undefined">
      <div v-if="windowControls || $slots.bar" :class="ui.barEnd()">
        <!-- A flow that can be left, as setting up a workspace, puts its way out here. -->
        <slot name="bar" />
        <WindowControls v-if="windowControls" />
      </div>
    </div>
    <div :class="ui.setup()" :style="setupStyle">
      <!-- A flow of one page, as joining a workspace, shows no steps. -->
      <OnboardingSteps
        v-if="steps.length > 1"
        :steps="steps"
        :current="current"
        :furthest="furthest"
        :label="files.onboardingSteps"
        @step="emit('step', $event)"
      />
      <main :key="pageKey" :class="ui.page()" data-test-id="onboarding-page">
        <slot />
      </main>
    </div>
  </div>
</template>
