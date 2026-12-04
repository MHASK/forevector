<script setup lang="ts">
import { PopoverClose, PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { useRetainedPopup } from '@open-pencil/vue/lifecycle/retention'

import IconButton from '@/components/ui/button/IconButton.vue'
import { useInlineSide } from '@/components/ui/direction/inline-side'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ openAutoFocus: [event: Event] }>()
const typography = useMessages('panels/typography')
const common = useMessages('common')
const startSide = useInlineSide('start')
const { portalActive } = useRetainedPopup(open)
const triggerWrap = ref<HTMLElement | null>(null)
const anchor = ref<HTMLElement | undefined>()
watch(open, (value) => {
  if (value) anchor.value = triggerWrap.value?.closest('section') ?? undefined
})
const styles = usePopoverUI({
  content: 'flex max-h-[min(40rem,calc(100vh-1rem))] w-70 max-w-[calc(100vw-1rem)] flex-col',
  header: 'flex h-10 shrink-0 items-center justify-between border-b border-separator ps-3 pe-2',
  body: 'flex min-h-0 flex-col gap-3 overflow-y-auto p-3'
})
</script>

<template>
  <AppPopoverRoot v-model:open="open">
    <!-- Forevector: the text settings the Text block leaves out (formatting, direction, trim,
    case, truncation, lists, axes, link, common features) open beside the section, out of the
    panel, as the measured sliders button does. -->
    <span ref="triggerWrap" class="contents">
      <PopoverTrigger as-child>
        <IconButton :label="typography.textSettings" size="xs" data-test-id="text-settings-trigger">
          <icon-lucide-sliders-horizontal class="size-3.5" />
        </IconButton>
      </PopoverTrigger>
    </span>
    <PopoverPortal v-if="portalActive">
      <PopoverContent
        :side="startSide"
        align="start"
        :side-offset="8"
        :reference="anchor"
        :collision-padding="8"
        :aria-label="typography.textSettings"
        :class="styles.content"
        data-property="text-settings"
        @open-auto-focus="emit('openAutoFocus', $event)"
      >
        <div :class="styles.header">
          <h3 class="text-xs font-medium text-gray-1">{{ typography.textSettings }}</h3>
          <PopoverClose as-child>
            <IconButton :label="common.close" size="xs">
              <icon-lucide-x class="size-3.5" />
            </IconButton>
          </PopoverClose>
        </div>
        <div :class="styles.body">
          <slot />
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>
