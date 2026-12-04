<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from 'reka-ui'
import { computed } from 'vue'

import { HUE_CHANGE_MODES, type HueChangeMode } from '@open-pencil/vue/controls/color-model'
import { useMessages } from '@open-pencil/vue/i18n'

import { hueChangeMode } from '@/components/color-picker-panel/hue-mode'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'

const pickers = useMessages('panels/pickers')
const menuCls = useMenuUI({ content: 'z-[110] min-w-44' })
const itemCls = menuItem({ justify: 'start', class: 'relative ps-7' })

const labels = computed<Record<HueChangeMode, string>>(() => ({
  closest: pickers.value.hueFindClosest,
  chroma: pickers.value.hueMaintainChroma,
  lightness: pickers.value.hueMaintainLightness
}))

const mode = computed({
  get: () => hueChangeMode.value,
  set: (value: string) => {
    const next = HUE_CHANGE_MODES.find((candidate) => candidate === value)
    if (next) hueChangeMode.value = next
  }
})
</script>

<template>
  <!-- Forevector: the picker's options, what a hue change does to a colour the new hue cannot
  show; the choice holds in every picker for the session. -->
  <AppDropdownMenuRoot>
    <DropdownMenuTrigger as-child>
      <IconButton :label="pickers.pickerOptions" size="xs" data-test-id="color-picker-options">
        <icon-lucide-menu class="size-3.5" />
      </IconButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        side="bottom"
        align="end"
        :side-offset="4"
        :class="menuCls.content"
        data-test-id="color-picker-options-menu"
      >
        <DropdownMenuLabel :class="menuCls.label">{{ pickers.whenChangingHue }}</DropdownMenuLabel>
        <DropdownMenuRadioGroup v-model="mode">
          <DropdownMenuRadioItem
            v-for="value in HUE_CHANGE_MODES"
            :key="value"
            :value="value"
            :class="itemCls"
            :data-test-id="`color-picker-hue-${value}`"
          >
            <DropdownMenuItemIndicator class="absolute inset-s-2">
              <icon-lucide-check class="size-3.5" />
            </DropdownMenuItemIndicator>
            {{ labels[value] }}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
