<script setup lang="ts">
import { useEventListener, useNow } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

import { MINUTE_MS } from '@open-pencil/std/timing'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { OnboardingRecent } from '@/app/forevector/onboarding/start'
import { ageLabel } from '@/app/home/files/time'
import AppButton from '@/components/ui/button/AppButton.vue'

import OnboardingHeader from './OnboardingHeader.vue'
import OnboardingRow from './OnboardingRow.vue'
import { onboarding } from './ui'

/**
 * Forevector: the last step, as Aura's Open step (`OpenProjectScreen.tsx`): choose a design file or
 * drop one on the window, which the window's own drop handling opens; then the recent files, a
 * new design file, and Go to your files. While a file is dragged over the window the line under
 * the title says it will be opened.
 */
const {
  files: recent,
  team,
  ownerName
} = defineProps<{
  files: readonly OnboardingRecent[]
  /** The team the files are from, or null for this device's. */
  team: string | null
  ownerName: (id: string | null) => string | null
}>()
const emit = defineEmits<{ choose: []; 'new-file': []; home: [] }>()
const files = useMessages('files')
const ui = onboarding()
const { locale } = useLocale()
const now = useNow({ interval: MINUTE_MS })

/** Counts the drag's entries into the window's parts, so leaving one part for another is no leave. */
const depth = shallowRef(0)
const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false
useEventListener(window, 'dragenter', (event: DragEvent) => {
  if (hasFiles(event)) depth.value++
})
useEventListener(window, 'dragleave', (event: DragEvent) => {
  if (hasFiles(event)) depth.value = Math.max(0, depth.value - 1)
})
useEventListener(window, 'drop', () => (depth.value = 0))

const heading = computed(() =>
  team ? files.value.onboardingRecentIn({ team }) : files.value.onboardingRecent
)

function note(file: OnboardingRecent): string {
  const age = ageLabel(file.at, now.value.getTime(), locale.value, {
    justNow: files.value.justNow,
    prose: true
  })
  if (!team) return age
  const owner = ownerName(file.ownerId) ?? files.value.onboardingSomeone
  return age ? `${owner} · ${age}` : owner
}
</script>

<template>
  <OnboardingHeader
    :title="files.onboardingStartTitle"
    :description="depth > 0 ? files.onboardingDropToOpen : files.onboardingStartDetail"
  />

  <AppButton
    variant="outline"
    size="md"
    :class="ui.choose()"
    data-test-id="onboarding-choose-file"
    @click="emit('choose')"
  >
    {{ files.onboardingChooseFile }}
    <template #trailing><icon-lucide-folder-open /></template>
  </AppButton>

  <section v-if="recent.length" :class="ui.section()" data-test-id="onboarding-recent">
    <div :class="ui.sectionHead()">
      <h2 :class="ui.small()">{{ heading }}</h2>
    </div>
    <div :class="ui.rows()">
      <OnboardingRow
        v-for="file in recent"
        :key="file.id"
        :label="file.name"
        v-test-id="`onboarding-recent-${file.id}`"
        @click="file.open()"
      >
        <template #icon><icon-lucide-file /></template>
        <template #note>{{ note(file) }}</template>
      </OnboardingRow>
    </div>
  </section>

  <div :class="ui.inline()">
    <small :class="ui.small()">{{ files.onboardingStartNew }}</small>
    <AppButton
      variant="soft"
      size="sm"
      data-test-id="onboarding-new-file"
      @click="emit('new-file')"
    >
      <template #leading><icon-lucide-plus /></template>
      {{ files.onboardingNewFile }}
    </AppButton>
  </div>

  <div :class="ui.inline()">
    <AppButton variant="outline" size="md" data-test-id="onboarding-home" @click="emit('home')">
      {{ files.onboardingGoHome }}
      <template #trailing><icon-lucide-arrow-right data-direction="reading" /></template>
    </AppButton>
  </div>
</template>
