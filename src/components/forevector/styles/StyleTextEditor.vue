<script setup lang="ts">
/**
 * A text style's type in its editor, as Figma's: font family and style, size, line height,
 * letter spacing and paragraph spacing. A new family or face is loaded before the style takes it,
 * so the texts using it are laid out once with it.
 */
import { uniq } from 'es-toolkit'
import { tv } from 'tailwind-variants'
import { computed, onScopeDispose, ref, watch } from 'vue'

import {
  faceForStyle,
  fontManager,
  nearestFamilyFace,
  standardFace,
  textStyleName
} from '@open-pencil/core/text'
import type { SceneNode, TextLength } from '@open-pencil/scene-graph'
import { faceLoadKey, faceStyleKey } from '@open-pencil/scene-graph/font-style'
import { useMessages } from '@open-pencil/vue/i18n'

import { loadFont } from '@/app/editor/fonts'
import type { StyleChanges } from '@/app/forevector/styles/authoring'
import FontPicker from '@/components/font-picker/FontPicker.vue'
import NumberField from '@/components/inputs/NumberField.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { styleEditor } from '@/theme/forevector/styles'

const { node } = defineProps<{ node: SceneNode }>()
const emit = defineEmits<{
  change: [changes: StyleChanges, continuous?: string]
  settle: []
}>()
const panels = useMessages('panels')
const t = useMessages('panels/styles')
const cls = tv(styleEditor)()
const AUTO = Symbol('auto')
const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900]

// Bumped when a family's faces arrive, so the style list follows.
const arrived = ref(0)
watch(
  () => node.fontFamily,
  (family) => {
    if (fontManager.loadedFamilyFaces(family) === undefined)
      void fontManager.familyFaces(family).then(() => arrived.value++)
  },
  { immediate: true }
)
onScopeDispose(fontManager.onFamilyFacesReset(() => arrived.value++))

/** The family's faces in the style's slant, lightest first, the style's own face kept. */
const faces = computed(() => {
  void arrived.value
  const known =
    fontManager.loadedFamilyFaces(node.fontFamily) ??
    WEIGHTS.map((weight) => standardFace(weight, node.italic))
  const names = known
    .filter((face) => face.italic === node.italic)
    .toSorted((a, b) => a.weight - b.weight)
    .map((face) => face.style)
  const own = textStyleName(node)
  return uniq([...names, own]).map((style) => ({ value: style, label: style }))
})

/** Keeps the style's weight and slant where the family has them, as the panel's font menu. */
async function setFamily(family: string) {
  const known = await fontManager.familyFaces(family)
  const face = known ? nearestFamilyFace(known, node.fontWeight, node.italic) : null
  const fontWeight = face?.weight ?? node.fontWeight
  const italic = face?.italic ?? node.italic
  const loadKey = faceLoadKey(fontWeight, italic)
  await loadFont(family, loadKey)
  const own = fontManager.ownFaceName(family, loadKey)
  emit('change', {
    fontFamily: own?.family ?? family,
    fontWeight,
    italic,
    fontStyle: own?.style ?? face?.style ?? node.fontStyle
  })
}

async function setFace(style: string) {
  const face = faceForStyle(node.fontFamily, style, node.italic)
  const fields = { fontWeight: face.weight, italic: face.italic, fontStyle: face.style }
  await loadFont(node.fontFamily, faceStyleKey(fields))
  emit('change', fields)
}

function lengthValue(length: TextLength | null): number | symbol {
  return length ? Math.round(length.value * 100) / 100 : AUTO
}

function lengthSuffix(length: TextLength | null): string | undefined {
  return length?.unit === 'PERCENT' ? '%' : undefined
}

/** A typed `%` or `px` sets the unit; a bare number keeps the one the length has. */
function length(value: number, current: TextLength | null, unit?: string): TextLength {
  if (unit === '%') return { value, unit: 'PERCENT' }
  if (unit === 'px') return { value, unit: 'PIXELS' }
  return { value, unit: current?.unit ?? 'PIXELS' }
}
</script>

<template>
  <div :class="cls.section()" data-test-id="fv-style-text">
    <div :class="cls.sectionHeader()">
      <span :class="cls.sectionTitle()">{{ t.properties }}</span>
    </div>
    <FontPicker :model-value="node.fontFamily" :label="panels.fontFamily" @select="setFamily" />
    <PanelGrid :columns="2">
      <AppSelect
        :model-value="textStyleName(node)"
        :options="faces"
        :label="panels.fontWeight"
        @update:model-value="setFace(String($event))"
      />
      <NumberField
        :aria-label="panels.fontSize"
        :inherit-binding="false"
        :min="1"
        :model-value="node.fontSize"
        @update:model-value="emit('change', { fontSize: $event }, 'fontSize')"
        @commit="emit('settle')"
      >
        <template #icon><icon-lucide-type class="size-3" /></template>
      </NumberField>
      <NumberField
        :aria-label="panels.lineHeight"
        :placeholder="panels.auto"
        :suffix="lengthSuffix(node.lineHeight)"
        :units="['%', 'px']"
        :inherit-binding="false"
        :min="0"
        :model-value="lengthValue(node.lineHeight)"
        @update:model-value="
          (value, unit) =>
            emit('change', { lineHeight: length(value, node.lineHeight, unit) }, 'lineHeight')
        "
        @commit="emit('settle')"
      >
        <template #icon><icon-lucide-baseline class="size-3" /></template>
      </NumberField>
      <NumberField
        :aria-label="panels.letterSpacing"
        :suffix="lengthSuffix(node.letterSpacing)"
        :units="['%', 'px']"
        :inherit-binding="false"
        :model-value="node.letterSpacing.value"
        @update:model-value="
          (value, unit) =>
            emit(
              'change',
              { letterSpacing: length(value, node.letterSpacing, unit) },
              'letterSpacing'
            )
        "
        @commit="emit('settle')"
      >
        <template #icon><icon-lucide-a-large-small class="size-3" /></template>
      </NumberField>
      <NumberField
        :aria-label="panels.paragraphSpacing"
        :inherit-binding="false"
        :min="0"
        :model-value="node.paragraphSpacing"
        @update:model-value="emit('change', { paragraphSpacing: $event }, 'paragraphSpacing')"
        @commit="emit('settle')"
      >
        <template #icon><icon-lucide-pilcrow class="size-3" /></template>
      </NumberField>
    </PanelGrid>
  </div>
</template>
