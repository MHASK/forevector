<script setup lang="ts">
import { PopoverClose, PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, type VNode } from 'vue'

import type { Fill } from '@open-pencil/scene-graph'
import {
  defaultMeshGradient,
  type MeshGradient,
  type MeshPaint
} from '@open-pencil/scene-graph/mesh'
import type { ShaderPaint, ShaderPreset } from '@open-pencil/scene-graph/shaders'
import { applySolidFillColor, type OkHCLControls } from '@open-pencil/vue/controls/color-model'
import { DEFAULT_SHADER_PRESET } from '@open-pencil/vue/controls/shader'
import { useMessages } from '@open-pencil/vue/i18n'
import { useRetainedPopup } from '@open-pencil/vue/lifecycle/retention'
import {
  pickerOutsideHandlers,
  usePickerGesture,
  type PickerKeepOpen
} from '@open-pencil/vue/primitives/ColorPicker'
import { FillRoot, type FillActions, type FillCategory } from '@open-pencil/vue/primitives/Fill'

import ColorPickerPanel from '@/components/color-picker-panel/ColorPickerPanel.vue'
import { useEyedropperKeepOpen } from '@/components/color-picker-panel/eyedropper'
import FillPickerTabs from '@/components/fill-picker/FillPickerTabs.vue'
import GradientEditor from '@/components/fill-picker/GradientEditor.vue'
import ImageFillPicker from '@/components/fill-picker/ImageFillPicker.vue'
import MeshFillPicker from '@/components/fill-picker/mesh/MeshFillPicker.vue'
import ShaderFillPicker from '@/components/fill-picker/shader/ShaderFillPicker.vue'
import VideoFillPicker from '@/components/forevector/video/VideoFillPicker.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import { useInlineSide } from '@/components/ui/direction/inline-side'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import FillSwatchTrigger from '@/components/ui/paint/FillSwatchTrigger.vue'
import pickerTheme from '@/theme/forevector/paint/picker'

import { activeFillKind, convertFillKind, withoutFrame, type FillPickerKind } from './kind'
import { useImageFill } from './useImageFill'

const startSide = useInlineSide('start')
const picker = tv(pickerTheme)()

const {
  fill,
  okhcl = null,
  swatchBackground,
  keepOpen,
  shader = null,
  mesh = null,
  layerSize = null
} = defineProps<{
  fill: Fill
  /** The shader the paint draws, when it is a shader's frame; the picker then edits the shader. */
  shader?: ShaderPaint | null
  /** The mesh the paint draws, when it is a mesh's frame; the picker then edits the mesh. */
  mesh?: MeshPaint | null
  okhcl?: OkHCLControls | null
  swatchBackground?: string
  /** Names the trigger for a paint that is not a fill, such as a stroke. */
  label?: string
  /** Whether a press outside the picker should leave it open, such as on a gradient handle. */
  keepOpen?: PickerKeepOpen
  /** The one layer the paint is on, which an image crop starts by covering. */
  layerSize?: { width: number; height: number } | null
}>()
/**
 * An image fill's swatch shows its image, covering the swatch as Fill would. Forevector: a video
 * fill's shows its poster frame.
 */
const image = useImageFill(() =>
  fill.type === 'IMAGE' || fill.type === 'VIDEO' ? fill.imageHash : undefined
)
const imageBackground = computed(() =>
  image.url.value ? `center / cover no-repeat url("${image.url.value}")` : undefined
)
defineSlots<{ trigger?(): VNode[] }>()
const activeStop = defineModel<number>('activeStop')
/** The mesh point selected here and on the canvas. */
const meshPoint = defineModel<number | null>('meshPoint', { default: null })
/** Whether dragging a mesh handle on the canvas turns the one across its point with it. */
const meshMirror = defineModel<boolean>('meshMirror', { default: true })
const emit = defineEmits<{
  update: [fill: Fill]
  updateShader: [preset: ShaderPreset]
  updateMesh: [mesh: MeshGradient]
  openChange: [open: boolean]
  /** Ends the edit made so far as one undo step: a press's release, or a change with none held. */
  commit: []
  /** Puts back what the press being held has changed, on Escape or when the picker is put away. */
  cancel: []
}>()
const gesture = usePickerGesture({
  open: () => popupOpen.value,
  commit: () => emit('commit'),
  cancel: () => emit('cancel')
})
const { open: popupOpen, portalActive } = useRetainedPopup(
  undefined,
  () => onOpenChange(false),
  'picker'
)

/** A press still held when the picker closes is put back, whichever way it closes. */
function onOpenChange(open: boolean) {
  if (!open) gesture.abort()
  emit('openChange', open)
}

/** A shader or mesh paint is an image paint of its still frame, which the picker edits as such. */
const drawn = computed(() => shader !== null || mesh !== null)

/**
 * Leaving a shader or mesh for another paint type drops its frame, or the paint would still name
 * it, and a later Image tab would find the shader or mesh again.
 */
function update(next: Fill) {
  gesture.change(() => emit('update', withoutFrame(next, drawn.value)))
}

/** An image arrives once its file is read, a step of its own even if a press is held by then. */
function updateImage(withImage: () => Fill) {
  gesture.step(() => emit('update', withImage()))
}

function updateShader(preset: ShaderPreset) {
  gesture.change(() => emit('updateShader', preset))
}

function updateMesh(next: MeshGradient) {
  gesture.change(() => emit('updateMesh', next))
}

/** OkHCL changes skip `update`, so they are routed through the press too. */
const pickerOkhcl = computed<OkHCLControls | null>(() =>
  okhcl
    ? {
        ...okhcl,
        updateOkHCL: (patch) => gesture.change(() => okhcl.updateOkHCL(patch))
      }
    : null
)
const cls = usePopoverUI({
  content:
    'max-h-(--reka-popover-content-available-height) w-auto overflow-x-hidden overflow-y-auto rounded-md bg-chrome p-0'
})
const panels = useMessages('panels')
const common = useMessages('common')

function activeKind(category: FillCategory): FillPickerKind {
  return activeFillKind(category, shader !== null, mesh !== null)
}

function selectKind(kind: FillPickerKind, actions: FillActions) {
  if (kind === 'SHADER') {
    if (!shader) updateShader(DEFAULT_SHADER_PRESET)
  } else if (kind === 'MESH') {
    if (!mesh) updateMesh(defaultMeshGradient())
  } else convertFillKind(kind, actions, drawn.value, () => update(fill))
}

function onOpenAutoFocus(event: Event) {
  const scope = event.target instanceof HTMLElement ? event.target : null
  const field = scope?.querySelector<HTMLElement>('[data-picker-autofocus]')
  if (!field) return
  event.preventDefault()
  field.focus()
}

/** Dragging a gradient handle or sampling a color on the canvas leaves the picker open. */
const keepPickerOpen = useEyedropperKeepOpen(() => keepOpen)
const outside = pickerOutsideHandlers(() => keepPickerOpen)
</script>

<template>
  <FillRoot :fill="fill" @update="update" v-slot="root">
    <AppPopoverRoot v-model:open="popupOpen" overlay-kind="picker" @update:open="onOpenChange">
      <!-- Forevector: a fill row may open the picker from its own trigger, such as an image
      fill's thumbnail; the swatch is the default. -->
      <PopoverTrigger as-child>
        <slot name="trigger">
          <FillSwatchTrigger
            :fill="fill"
            :label="label ?? panels.fill"
            :background="swatchBackground ?? imageBackground"
            data-test-id="fill-picker-swatch"
          />
        </slot>
      </PopoverTrigger>

      <PopoverPortal v-if="portalActive">
        <!-- Top-aligned, so switching paint types changes only its bottom, as in Figma; the
             collision shift moves it only to stay in the window. Forevector: a solid paint is
             the measured 530 wide picker with the paint types as its strip tabs; the other types
             keep the strip over a 280 wide body, the panel width, padded 12. -->
        <PopoverContent
          :class="cls.content"
          :side-offset="4"
          :side="startSide"
          align="start"
          data-picker-content
          @pointer-down-outside="outside.onPointerDownOutside"
          @focus-outside="outside.onFocusOutside"
          @open-auto-focus="onOpenAutoFocus"
        >
          <ColorPickerPanel
            v-if="root.category === 'SOLID' && !drawn"
            :color="root.fill.color"
            :okhcl="pickerOkhcl"
            eyedropper
            @update="update(applySolidFillColor(root.fill, $event))"
          >
            <template #tabs>
              <FillPickerTabs
                :active="activeKind(root.category)"
                @select="selectKind($event, root.actions)"
              />
            </template>
          </ColorPickerPanel>

          <div v-else class="flex w-[17.5rem] flex-col">
            <div :class="picker.strip()">
              <div :class="picker.tabs()">
                <FillPickerTabs
                  :active="activeKind(root.category)"
                  @select="selectKind($event, root.actions)"
                />
              </div>
              <div :class="picker.actions()">
                <PopoverClose as-child>
                  <IconButton :label="common.close" size="xs">
                    <icon-lucide-x class="size-3" />
                  </IconButton>
                </PopoverClose>
              </div>
            </div>
            <div class="p-3">
              <GradientEditor
                v-if="root.category === 'GRADIENT'"
                v-model:active-stop="activeStop"
                :fill="root.fill"
                @update="update"
              />

              <MeshFillPicker
                v-if="mesh"
                v-model:point="meshPoint"
                v-model:mirror="meshMirror"
                :mesh="mesh.mesh"
                @update="updateMesh"
              />

              <ShaderFillPicker
                v-else-if="shader"
                :preset="shader.preset"
                :preview="image.url.value"
                @update="updateShader"
              />

              <ImageFillPicker
                v-else-if="root.category === 'IMAGE'"
                :fill="root.fill"
                :layer-size="layerSize"
                @update="update"
                @image="updateImage"
              />

              <VideoFillPicker
                v-else-if="root.category === 'VIDEO'"
                :fill="root.fill"
                :layer-size="layerSize"
                @update="update"
                @image="updateImage"
              />
            </div>
          </div>
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
  </FillRoot>
</template>
