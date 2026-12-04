<script setup lang="ts" generic="T extends string | number">
import {
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import AppButton from '@/components/ui/button/AppButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'
import detailTheme from '@/theme/forevector/work/tasks/detail'
import menuTheme from '@/theme/forevector/work/tasks/menu'

/**
 * Forevector: a property row's one-value picker, Aura's `TaskPropertyMenu` (aura-shell
 * `components/tasks/TaskPropertyMenus.tsx:24-86`): a quiet 24px button showing the value's glyph
 * and name, opening the choices as radio rows. `#icon` draws a value's glyph.
 */
const { label, options } = defineProps<{
  /** The property's name, for the button's accessible name. */
  label: string
  options: readonly { value: T; label: string }[]
}>()
const value = defineModel<T>({ required: true })
defineSlots<{ icon?: (props: { value: T }) => unknown }>()

const ui = tv(detailTheme)()
const mark = tv(menuTheme)()
const menuUI = useMenuUI()
const radioItem = menuItem({ justify: 'start', class: mark.indicated() })
const current = computed(() => options.find((option) => option.value === value.value))

function pick(next: unknown) {
  const option = options.find((each) => String(each.value) === String(next))
  if (option && option.value !== value.value) value.value = option.value
}
</script>

<template>
  <AppDropdownMenuRoot :modal="false">
    <DropdownMenuTrigger as-child>
      <AppButton
        variant="ghost"
        size="xs"
        :class="ui.trigger()"
        :aria-label="`${label}: ${current?.label ?? ''}`"
      >
        <slot name="icon" :value="value" />
        <span>{{ current?.label }}</span>
        <icon-lucide-chevron-down aria-hidden="true" />
      </AppButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent align="start" :side-offset="4" :class="menuUI.content">
        <DropdownMenuRadioGroup :model-value="String(value)" @update:model-value="pick">
          <DropdownMenuRadioItem
            v-for="option in options"
            :key="option.value"
            :value="String(option.value)"
            :class="radioItem"
          >
            <span :class="mark.indicator()">
              <DropdownMenuItemIndicator
                ><icon-lucide-circle :class="mark.dot()"
              /></DropdownMenuItemIndicator>
            </span>
            <slot name="icon" :value="option.value" />
            {{ option.label }}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
