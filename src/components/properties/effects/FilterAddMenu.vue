<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'

import type { Effect, LayerFilterType, ShaderEffectKind } from '@open-pencil/scene-graph'
import { useRetainedPopup } from '@open-pencil/vue/lifecycle/retention'

import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'

defineProps<{
  label: string
  filtersLabel: string
  effectsLabel: string
  shadersLabel: string
  filters: { value: LayerFilterType; label: string }[]
  effects: { value: Effect['type']; label: string; disabled: boolean }[]
  shaders: { value: ShaderEffectKind; label: string }[]
}>()
const emit = defineEmits<{
  addFilter: [type: LayerFilterType]
  addEffect: [type: Effect['type']]
  addShader: [kind: ShaderEffectKind]
}>()

const { open, portalActive } = useRetainedPopup()
const menuCls = useMenuUI({ content: 'min-w-44' })
const itemCls = menuItem({ justify: 'start' })
</script>

<template>
  <!-- Forevector: the Filters section's +, offering the CSS-style filters, the effects the
  section lists, and the shader effects. -->
  <AppDropdownMenuRoot v-model:open="open">
    <DropdownMenuTrigger as-child>
      <IconButton :label="label" data-test-id="filters-add">
        <icon-lucide-plus class="size-3.5" />
      </IconButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal v-if="portalActive">
      <DropdownMenuContent align="end" side="bottom" :side-offset="4" :class="menuCls.content">
        <MenuScrollArea>
          <DropdownMenuLabel :class="menuCls.label">{{ filtersLabel }}</DropdownMenuLabel>
          <DropdownMenuItem
            v-for="option in filters"
            :key="option.value"
            :class="itemCls"
            :data-test-id="`filters-add-${option.value.toLowerCase()}`"
            @select="emit('addFilter', option.value)"
          >
            {{ option.label }}
          </DropdownMenuItem>
          <DropdownMenuSeparator :class="menuCls.separator" />
          <DropdownMenuLabel :class="menuCls.label">{{ effectsLabel }}</DropdownMenuLabel>
          <DropdownMenuItem
            v-for="option in effects"
            :key="option.value"
            :class="itemCls"
            :disabled="option.disabled"
            :data-test-id="`filters-add-${option.value.toLowerCase()}`"
            @select="emit('addEffect', option.value)"
          >
            {{ option.label }}
          </DropdownMenuItem>
          <DropdownMenuSeparator :class="menuCls.separator" />
          <DropdownMenuLabel :class="menuCls.label">{{ shadersLabel }}</DropdownMenuLabel>
          <DropdownMenuItem
            v-for="option in shaders"
            :key="option.value"
            :class="itemCls"
            :data-test-id="`filters-add-shader-${option.value.toLowerCase()}`"
            @select="emit('addShader', option.value)"
          >
            {{ option.label }}
          </DropdownMenuItem>
        </MenuScrollArea>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
