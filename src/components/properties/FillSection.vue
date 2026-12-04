<script setup lang="ts">
import type { Fill, SceneNode } from '@open-pencil/scene-graph'
import { colorToHexRaw } from '@open-pencil/scene-graph/color'
import { isGradientFill } from '@open-pencil/scene-graph/gradient'
import { meshOfPaint, type MeshGradient } from '@open-pencil/scene-graph/mesh'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { shaderOfPaint, type ShaderPreset } from '@open-pencil/scene-graph/shaders'
import { useColorBindingProvider } from '@open-pencil/vue/controls/binding-provider'
import { useFillControls } from '@open-pencil/vue/controls/fill'
import { useOkHCL } from '@open-pencil/vue/controls/okhcl'
import { useMessages } from '@open-pencil/vue/i18n'
import {
  BindableValueRoot,
  type BindableValueActions,
  type BindableValueSlotProps
} from '@open-pencil/vue/primitives/BindableValue'
import { FillRoot, type FillActions } from '@open-pencil/vue/primitives/Fill'

import { useEditorStore } from '@/app/editor/active-store'
import { fvMessages } from '@/app/forevector/messages'
import FillKindSegments from '@/components/fill-picker/FillKindSegments.vue'
import FillMediaRow from '@/components/fill-picker/FillMediaRow.vue'
import FillPicker from '@/components/fill-picker/FillPicker.vue'
import FillThumb from '@/components/fill-picker/FillThumb.vue'
import GradientEditor from '@/components/fill-picker/GradientEditor.vue'
import {
  activeFillKind,
  convertFillKind,
  withoutFrame,
  type FillSegmentKind
} from '@/components/fill-picker/kind'
import ShaderFillParameters from '@/components/fill-picker/shader/ShaderFillParameters.vue'
import StyleField from '@/components/forevector/styles/StyleField.vue'
import StyleHeaderButton from '@/components/forevector/styles/StyleHeaderButton.vue'
import PaintField from '@/components/inputs/PaintField.vue'
import VariableBindingPicker from '@/components/properties/binding/VariableBindingPicker.vue'
import {
  commitDiscretePropertyListChange,
  useBlendModeGroups
} from '@/components/properties/blend-mode/use'
import { fillLabel } from '@/components/properties/fill-label'
import PropertyItemRow from '@/components/properties/item-list/PropertyItemRow.vue'
import {
  applyPaintMutation,
  cancelPaintMutation,
  commitPaintMutation,
  paintBindingTargets
} from '@/components/properties/paint/binding'
import DeletedVariableMark from '@/components/properties/paint/DeletedVariableMark.vue'
import { useGradientEditing } from '@/components/properties/paint/edit/gradient'
import { useMeshEditing } from '@/components/properties/paint/edit/mesh'
import {
  fillMedia,
  fillMediaName,
  fillRowLayout,
  useHeldFillRowLayouts,
  type FillRowLayout
} from '@/components/properties/paint/fill-row'
import { createFillOkhclAdapter } from '@/components/properties/paint/okhcl'
import PaintValue from '@/components/properties/paint/PaintValue.vue'
import PropertyListRoot from '@/components/properties/PropertyListRoot.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

const fillCtx = useFillControls()
const store = useEditorStore()
const okhcl = useOkHCL()
const gradients = useGradientEditing()
const meshes = useMeshEditing()

/**
 * Opening a paint's picker shows its gradient or mesh handles on the canvas; closing commits the
 * edit.
 */
function onPickerOpenChange(
  nodeIds: readonly string[],
  index: number,
  open: boolean,
  binding: BindableValueActions<Color>,
  layout: FillRowLayout
) {
  gradients.setOpen(gradients.target(nodeIds, 'fills', index), open)
  meshes.setOpen(meshes.target(nodeIds, 'fills', index), open)
  heldLayouts.hold(nodeIds, index, open ? layout : null)
  if (!open) commitPaintMutation(binding)
}
const colorProvider = useColorBindingProvider()
const panels = useMessages('panels')
const pickers = useMessages('panels/pickers')
const common = useMessages('common')
const blendModeGroups = useBlendModeGroups()

/** The shader a fill of the layer the panel shows draws, if it draws one. */
function fillShader(node: SceneNode | null, fill: Fill) {
  return node ? shaderOfPaint(node, fill) : null
}

/** The mesh a fill of the layer the panel shows draws, if it draws one. */
function fillMesh(node: SceneNode | null, fill: Fill) {
  return node ? meshOfPaint(node, fill) : null
}

/** A press on a gradient's or mesh's handles leaves the picker open. */
function pressesHandle(event: PointerEvent) {
  return gradients.pressesHandle(event) || meshes.pressesHandle(event)
}

function inlineGradient(node: SceneNode | null, fill: Fill) {
  return isGradientFill(fill.type) && !fillShader(node, fill) && !fillMesh(node, fill)
}

function toggleGradientHandles(nodeIds: readonly string[], index: number) {
  const target = gradients.target(nodeIds, 'fills', index)
  gradients.setOpen(target, gradients.stop(target) === undefined)
}

function displayFill(fill: Fill, resolvedColor: Color | undefined): Fill {
  return fill.type === 'SOLID' && resolvedColor ? { ...fill, color: resolvedColor } : fill
}

function updatePickerFill(
  binding: BindableValueActions<Color>,
  flush: () => void,
  nextFill: Fill,
  update: (fill: Fill) => void
) {
  applyPaintMutation(binding, flush, () => update(nextFill))
}

/**
 * A shader or mesh joins the picker's paint edit, so a drag in its colour is one step. It
 * replaces the paint, so a binding that refuses the edit, such as an unresolved one, does not
 * stop it: the shader or mesh is then written as a step of its own.
 */
function updateDrawnPaint(
  binding: BindableValueActions<Color>,
  flush: () => void,
  write: () => void
) {
  if (!applyPaintMutation(binding, flush, write)) write()
}

function isDrawn(node: SceneNode | null, fill: Fill) {
  return Boolean(fillShader(node, fill)) || Boolean(fillMesh(node, fill))
}

const heldLayouts = useHeldFillRowLayouts()

function rowLayout(node: SceneNode | null, fill: Fill, nodeIds: readonly string[], index: number) {
  const current = fillRowLayout(fill, fillShader(node, fill), fillMesh(node, fill))
  return heldLayouts.layout(nodeIds, index, current)
}

function pickerAttrs(
  fill: Fill,
  binding: Pick<BindableValueSlotProps<Color>, 'actions' | 'resolvedValue'>,
  flush: () => void,
  node: SceneNode | null,
  nodeIds: string[],
  index: number,
  update: (fill: Fill) => void
) {
  const gradient = gradients.target(nodeIds, 'fills', index)
  const mesh = meshes.target(nodeIds, 'fills', index)
  const layout = rowLayout(node, fill, nodeIds, index)
  return {
    fill: displayFill(fill, binding.resolvedValue),
    okhcl: createFillOkhclAdapter(okhcl, node, index, (change) => {
      applyPaintMutation(binding.actions, flush, change)
    }),
    shader: fillShader(node, fill),
    mesh: fillMesh(node, fill),
    layerSize: nodeIds.length === 1 ? node : null,
    keepOpen: pressesHandle,
    meshPoint: meshes.point(mesh),
    'onUpdate:meshPoint': (point: number | null) => meshes.setPoint(mesh, point),
    meshMirror: meshes.mirror(mesh),
    'onUpdate:meshMirror': (mirror: boolean) => meshes.setMirror(mesh, mirror),
    activeStop: gradients.stop(gradient),
    'onUpdate:activeStop': (stop: number | undefined) => gradients.setStop(gradient, stop),
    onUpdate: (next: Fill) => updatePickerFill(binding.actions, flush, next, update),
    onUpdateShader: (preset: ShaderPreset) =>
      updateDrawnPaint(binding.actions, flush, () =>
        store.setShaderPaint(nodeIds, 'fills', index, preset)
      ),
    onUpdateMesh: (next: MeshGradient) =>
      updateDrawnPaint(binding.actions, flush, () =>
        store.setMeshPaint(nodeIds, 'fills', index, next)
      ),
    onOpenChange: (open: boolean) =>
      onPickerOpenChange(nodeIds, index, open, binding.actions, layout),
    onCommit: () => commitPaintMutation(binding.actions),
    onCancel: () => cancelPaintMutation(binding.actions)
  }
}

function writeFillKind(
  binding: BindableValueActions<Color>,
  flush: () => void,
  node: SceneNode | null,
  fill: Fill,
  nextFill: Fill,
  update: (fill: Fill) => void
) {
  const next = withoutFrame(nextFill, isDrawn(node, fill))
  if (applyPaintMutation(binding, flush, () => update(next))) commitPaintMutation(binding)
}

function selectFillKind(
  kind: FillSegmentKind,
  fillActions: FillActions,
  binding: BindableValueActions<Color>,
  flush: () => void,
  node: SceneNode | null,
  fill: Fill,
  update: (fill: Fill) => void
) {
  convertFillKind(kind, fillActions, isDrawn(node, fill), () =>
    writeFillKind(binding, flush, node, fill, fill, update)
  )
}

function updateSolidColor(
  binding: BindableValueActions<Color>,
  flush: () => void,
  fill: Fill,
  color: Color,
  update: (fill: Fill) => void
) {
  if (fill.type !== 'SOLID') return
  if (applyPaintMutation(binding, flush, () => update({ ...fill, color })))
    commitPaintMutation(binding)
}
</script>

<template>
  <PropertyListRoot
    v-slot="{ items, isMixed, activeNode, selectedNodeIds, flush, actions }"
    prop-key="fills"
    :label="panels.fill"
  >
    <PanelSection :label="panels.fill" :empty="!isMixed && items.length === 0">
      <template #actions>
        <!-- Forevector: the style picker makes, edits and manages styles (styles authoring). -->
        <StyleHeaderButton kind="fill" :label="panels.fillStyle" />
        <IconButton :label="panels.addFill" @click="actions.add({ ...fillCtx.defaultFill })">
          <icon-lucide-plus class="size-3.5" />
        </IconButton>
      </template>

      <StyleField kind="fill" :label="panels.fillStyle" />

      <p v-if="isMixed" class="text-2xs text-muted">{{ panels.mixedFillsHelp }}</p>

      <div v-for="(fill, index) in items" :key="`${index}:${fill.visible ? 'visible' : 'hidden'}`">
        <PropertyItemRow
          class="items-start"
          prop-key="fills"
          :index="index"
          :visibility-label="panels.toggleVisibility"
          :remove-label="panels.removeFill"
        >
          <BindableValueRoot
            v-slot="binding"
            :provider="colorProvider"
            :targets="paintBindingTargets(selectedNodeIds, 'fills', index)"
            :value="fill.color"
            batch-label="Change fill color"
          >
            <!-- Forevector: the paint type segments head the row, the rail beside them, as the
            measured panel has them; the colour row goes under them, a gradient's maker under
            that. -->
            <div class="flex min-w-0 flex-1 flex-col gap-2">
              <FillRoot
                v-slot="root"
                :fill="displayFill(fill, binding.resolvedValue)"
                @update="
                  writeFillKind(binding.actions, flush, activeNode, fill, $event, (next) =>
                    actions.update(index, next)
                  )
                "
              >
                <FillKindSegments
                  :active="
                    activeFillKind(
                      root.category,
                      !!fillShader(activeNode, fill),
                      !!fillMesh(activeNode, fill)
                    )
                  "
                  @select="
                    selectFillKind(
                      $event,
                      root.actions,
                      binding.actions,
                      flush,
                      activeNode,
                      fill,
                      (next) => actions.update(index, next)
                    )
                  "
                />
              </FillRoot>
              <PaintField
                v-if="rowLayout(activeNode, fill, selectedNodeIds, index) === 'PAINT'"
                class="w-full flex-none"
                :opacity="fill.opacity"
                :opacity-label="panels.opacity"
                @update:opacity="actions.patch(index, { opacity: $event })"
              >
                <template #preview>
                  <DeletedVariableMark
                    v-if="binding.variable?.deleted"
                    :label="panels.variableDeleted"
                  />
                  <FillPicker
                    v-else
                    v-bind="
                      pickerAttrs(
                        fill,
                        binding,
                        flush,
                        activeNode,
                        selectedNodeIds,
                        index,
                        (next) => actions.update(index, next)
                      )
                    "
                  />
                </template>

                <template #value>
                  <PaintValue
                    v-if="fill.type === 'SOLID'"
                    :color="fill.color"
                    :resolved-color="binding.resolvedValue"
                    :variable-name="binding.variable?.name ?? binding.bindingId"
                    :unavailable-label="
                      binding.state === 'unresolved' ? panels.unresolvedVariable : undefined
                    "
                    :label="panels.fill"
                    @update="
                      updateSolidColor(binding.actions, flush, fill, $event, (next) =>
                        actions.update(index, next)
                      )
                    "
                  />
                  <span
                    v-else
                    :class="[
                      'min-w-0 flex-1 truncate font-sans text-xs text-gray-1',
                      { 'normal-case': inlineGradient(activeNode, fill) }
                    ]"
                  >
                    {{
                      inlineGradient(activeNode, fill)
                        ? panels.gradient
                        : fillLabel(
                            fill,
                            undefined,
                            fillShader(activeNode, fill),
                            fillMesh(activeNode, fill)
                          )
                    }}
                  </span>
                </template>

                <template v-if="fill.type === 'SOLID'" #binding>
                  <VariableBindingPicker
                    :trigger-label="panels.applyVariable"
                    :search-placeholder="common.search"
                    :empty-label="panels.noVariablesFound"
                    :detach-label="panels.detachVariable"
                    :create-label="
                      panels.createColorVariable({ value: `#${colorToHexRaw(fill.color)}` })
                    "
                    :create-name-placeholder="panels.variableName"
                    :create-submit-label="panels.create"
                  />
                </template>
              </PaintField>
            </div>
          </BindableValueRoot>

          <!-- Forevector: the button that shows a gradient's canvas handles sits on the rail before
          the eye, as the measured panel's transform button does. -->
          <template v-if="inlineGradient(activeNode, fill) && selectedNodeIds.length === 1" #rail>
            <IconButton
              :label="pickers.editGradientOnCanvas"
              size="xs"
              toggle
              :active="
                gradients.stop(gradients.target(selectedNodeIds, 'fills', index)) !== undefined
              "
              data-test-id="fill-gradient-handles"
              @click="toggleGradientHandles(selectedNodeIds, index)"
            >
              <icon-lucide-move-diagonal class="size-3.5" />
            </IconButton>
          </template>

          <!-- Forevector: Figma UI3 keeps a paint's blend mode out of the row; it shows here only
          for a paint that already blends other than Normal. A gradient's maker opens under its row,
          as the measured panel edits a gradient in place: the stop bar, the type with its options
          and add buttons, a colour row per stop. An image, video or shader fill shows the measured
          image row instead of the colour row: its thumbnail opens the picker; an image or clip
          then has its Fit segments, a shader its parameters. While its picker is open a row keeps
          the layout it opened with, so changing the paint type there leaves the picker open. -->
          <template
            v-if="
              rowLayout(activeNode, fill, selectedNodeIds, index) === 'MEDIA' ||
              inlineGradient(activeNode, fill) ||
              (fill.blendMode ?? 'NORMAL') !== 'NORMAL'
            "
            #details
          >
            <BindableValueRoot
              v-if="rowLayout(activeNode, fill, selectedNodeIds, index) === 'MEDIA'"
              v-slot="binding"
              :provider="colorProvider"
              :targets="paintBindingTargets(selectedNodeIds, 'fills', index)"
              :value="fill.color"
              batch-label="Change fill color"
            >
              <div class="flex flex-col gap-1" data-test-id="fill-media">
                <FillMediaRow
                  :fill="fill"
                  :name="
                    fillMediaName(fill, fillShader(activeNode, fill), fillMesh(activeNode, fill), {
                      image: panels.image,
                      video: fvMessages.video.video
                    })
                  "
                  :detail="fillShader(activeNode, fill) ? panels.shader : undefined"
                  :media="fillMedia(fill, isDrawn(activeNode, fill))"
                  :layer-size="selectedNodeIds.length === 1 ? activeNode : null"
                  :opacity-label="panels.opacity"
                  @update="actions.update(index, $event)"
                  @update:opacity="actions.patch(index, { opacity: $event })"
                >
                  <template #thumb="{ url }">
                    <FillPicker
                      v-bind="
                        pickerAttrs(
                          fill,
                          binding,
                          flush,
                          activeNode,
                          selectedNodeIds,
                          index,
                          (next) => actions.update(index, next)
                        )
                      "
                    >
                      <template #trigger>
                        <FillThumb
                          :url="url"
                          :label="panels.fill"
                          :edit="pickers.editFillShort"
                          data-test-id="fill-picker-swatch"
                        />
                      </template>
                    </FillPicker>
                  </template>
                </FillMediaRow>
                <ShaderFillParameters
                  v-if="fillShader(activeNode, fill)"
                  :preset="fillShader(activeNode, fill)?.preset ?? null"
                  @update="
                    updateDrawnPaint(binding.actions, flush, () =>
                      store.setShaderPaint(selectedNodeIds, 'fills', index, $event)
                    )
                  "
                  @commit="commitPaintMutation(binding.actions)"
                />
              </div>
            </BindableValueRoot>
            <GradientEditor
              v-else-if="inlineGradient(activeNode, fill)"
              :fill="fill"
              :active-stop="gradients.stop(gradients.target(selectedNodeIds, 'fills', index))"
              data-test-id="fill-gradient-maker"
              @update:active-stop="
                gradients.setStop(gradients.target(selectedNodeIds, 'fills', index), $event)
              "
              @update="actions.update(index, $event)"
            >
            </GradientEditor>
            <PanelFieldGroup
              v-if="(fill.blendMode ?? 'NORMAL') !== 'NORMAL'"
              :label="panels.blendMode"
              :class="inlineGradient(activeNode, fill) ? 'mt-2' : undefined"
            >
              <AppSelect
                :model-value="fill.blendMode ?? 'NORMAL'"
                :groups="blendModeGroups"
                :label="panels.blendMode"
                data-property="fill-blend-mode"
                @update:model-value="
                  commitDiscretePropertyListChange(flush, () =>
                    actions.patch(index, { blendMode: $event as Fill['blendMode'] })
                  )
                "
              />
            </PanelFieldGroup>
          </template>
        </PropertyItemRow>
      </div>
    </PanelSection>
  </PropertyListRoot>
</template>
