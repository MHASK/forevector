<script setup lang="ts">
import { CollapsibleContent, CollapsibleRoot, CollapsibleTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { ADVANCED_ANCHORS } from '@/app/forevector/settings/anchors'
import { settingsDialogAnchor } from '@/app/settings/dialog'
import theme from '@/theme/forevector/settings-advanced'

/**
 * Forevector: the rarer parts of a settings page in one collapsed Advanced at its foot, as Aura's
 * (`settings-advanced.tsx`): a rule, a quiet chevron line, and the rows it holds once opened.
 */
const settings = useMessages('settings')
const ui = tv(theme)()
const open = ref(false)

watch(
  settingsDialogAnchor,
  (anchor) => {
    if (anchor && ADVANCED_ANCHORS.has(anchor)) open.value = true
  },
  { immediate: true }
)
</script>

<template>
  <!-- Opens by itself for a part it holds that Settings was opened on, as Nudge amount… opens it. -->
  <CollapsibleRoot v-model:open="open" :class="ui.root()" data-slot="settings-advanced">
    <CollapsibleTrigger :class="ui.trigger()" data-test-id="settings-advanced">
      <icon-lucide-chevron-right data-direction="reading" :class="ui.icon()" aria-hidden="true" />
      {{ settings.advanced }}
    </CollapsibleTrigger>
    <CollapsibleContent :class="ui.content()">
      <div :class="ui.body()">
        <slot />
      </div>
    </CollapsibleContent>
  </CollapsibleRoot>
</template>
