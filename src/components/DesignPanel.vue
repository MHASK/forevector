<script setup lang="ts">
import { computed } from 'vue'

import { getNodeEditCapability, resolveEditorProfile } from '@onnich/core'
import { isGeneratedFrame, layerMoves, layerResizes } from '@onnich/scene-graph/generated'
import { readIcon } from '@onnich/scene-graph/icons'
import { useEditorCommands } from '@onnich/vue/editor/commands'
import { useSelectionState } from '@onnich/vue/editor/selection-state'
import { useMessages } from '@onnich/vue/i18n'
import { useSceneComputed } from '@onnich/vue/internal/scene-computed'
import { afterCanvasFrame } from '@onnich/vue/lifecycle/retention'

import { useEditorStore } from '@/app/editor/active-store'
import { openLibraryReview, useLibraryService } from '@/app/libraries'
import ConnectorSection from '@/components/figjam/connector/ConnectorSection.vue'
import ShapeWithTextSection from '@/components/figjam/shape-with-text/ShapeWithTextSection.vue'
import StickySection from '@/components/figjam/sticky/StickySection.vue'
import DesignLayerTypeTitle from '@/components/forevector/design/DesignLayerTypeTitle.vue'
import DesignSelectionActions from '@/components/forevector/design/DesignSelectionActions.vue'
import DesignStatusControl from '@/components/forevector/design/DesignStatusControl.vue'
import DesignStylesSection from '@/components/forevector/design/DesignStylesSection.vue'
import PanelStage from '@/components/forevector/design/PanelStage.vue'
import ComponentDocsPopover from '@/components/forevector/instances/ComponentDocsPopover.vue'
import ComponentDocsSummary from '@/components/forevector/instances/ComponentDocsSummary.vue'
import CreateComponentMenu from '@/components/forevector/instances/CreateComponentMenu.vue'
import InstanceSwapPicker from '@/components/forevector/instances/InstanceSwapPicker.vue'
import OverrideSectionMenu from '@/components/forevector/instances/OverrideSectionMenu.vue'
import DesignUsedIn from '@/components/forevector/versions/impacts/DesignUsedIn.vue'
import MainValueHover from '@/components/forevector/work/design/MainValueHover.vue'
import { COMPONENT_TYPES } from '@/components/icons'
import SpecSection from '@/components/spec/SpecSection.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import PanelHeader from '@/components/ui/panel/PanelHeader.vue'

import AppearanceSection from './properties/AppearanceSection.vue'
import BehaviourPanel from './properties/component-properties/behaviour/BehaviourPanel.vue'
import ComponentPropertiesSection from './properties/component-properties/ComponentPropertiesSection.vue'
import ComponentPropertyListSection from './properties/component-properties/ComponentPropertyListSection.vue'
import InstanceUpdateAction from './properties/component-properties/instance-update/InstanceUpdateAction.vue'
import PropertyBindButton from './properties/component-properties/PropertyBindButton.vue'
import PropertyBoundField from './properties/component-properties/PropertyBoundField.vue'
import SlotAuthoringSection from './properties/component-properties/slot/SlotAuthoringSection.vue'
import { usePropertyBinding } from './properties/component-properties/usePropertyBinding'
import VariantAuthoringSection from './properties/component-properties/variant/VariantAuthoringSection.vue'
import EffectsSection from './properties/EffectsSection.vue'
import ExportSection from './properties/ExportSection.vue'
import FillSection from './properties/FillSection.vue'
import FramePresetsSection from './properties/frame-presets/FramePresetsSection.vue'
import IconSection from './properties/IconSection.vue'
import LayoutGridSection from './properties/layout/guides/LayoutGridSection.vue'
import LayoutSection from './properties/layout/LayoutSection.vue'
import MaskSection from './properties/MaskSection.vue'
import PageSection from './properties/PageSection.vue'
import RetainedPanel from './properties/panel/RetainedPanel.vue'
import ScaleSection from './properties/ScaleSection.vue'
import SelectionColorsSection from './properties/selection/SelectionColorsSection.vue'
import SelectionLayoutSection from './properties/selection/SelectionLayoutSection.vue'
import SelectionActionsControl from './properties/SelectionActionsControl.vue'
import StrokeSection from './properties/stroke/StrokeSection.vue'
import TextContentControl from './properties/text-content/TextContentControl.vue'
import TextContentSection from './properties/text-content/TextContentSection.vue'
import TypographySection from './properties/TypographySection.vue'
import SlideSizeSection from './slides/SlideSizeSection.vue'

const store = useEditorStore()
const libraryService = useLibraryService()
const activeTool = computed(() => store.state.activeTool)
const { selectedNode, selectedCount } = useSelectionState()
const node = afterCanvasFrame(selectedNode)
const multiCount = afterCanvasFrame(selectedCount)
const swapBinding = usePropertyBinding('INSTANCE_SWAP')
const swapLinked = computed(() => !!swapBinding.definition.value)
const showBooleanOperations = computed(() => multiCount.value >= 2)
const { getCommand } = useEditorCommands()
const goToMainComponent = getCommand('selection.goToMainComponent')
const detachInstance = getCommand('selection.detachInstance')
const isComponentType = computed(() => {
  const type = node.value?.type
  return type ? COMPONENT_TYPES.has(type) : false
})
// A library's components are edited in the library, so Add variant has nothing to change here.
const canAddVariant = computed(
  () => !!node.value && getNodeEditCapability(store.graph, node.value.id).editable
)
function openSelectedInstanceReview() {
  const instance = node.value
  if (instance?.type !== 'INSTANCE' || !instance.componentId) return
  const component = store.graph.getNode(instance.componentId)
  const identity = component?.librarySource?.identity
  if (!identity) return
  openLibraryReview({
    libraryId: identity.libraryId,
    assetKey: identity.assetKey,
    instanceIds: [instance.id],
    initialInstanceId: instance.id
  })
}
const LAYOUT_GUIDE_TYPES = new Set(['FRAME', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE'])
// Figma offers layout guides while every selected layer is a frame.
const supportsLayoutGuides = useSceneComputed(() => {
  const nodes = store.getSelectedNodes()
  return nodes.length > 0 && nodes.every((selected) => LAYOUT_GUIDE_TYPES.has(selected.type))
})
// Sticky notes, shapes, and connectors keep FigJam's fixed choices, which their own sections
// offer, so a selection holding one offers no free-form appearance, type, fill, stroke, or effects.
const freeStyle = useSceneComputed(() =>
  store.getSelectedNodes().every((selected) => !isGeneratedFrame(selected))
)
const filmstrip = computed(() => resolveEditorProfile(store.state).filmstrip)
const selectionMoves = useSceneComputed(() => store.getSelectedNodes().every(layerMoves))
const panels = useMessages('panels')
</script>

<template>
  <!-- The panel follows a press on the canvas once the canvas shows it
  (`afterCanvasFrame`). -->
  <!-- Every body scrolls 160px past its last section, as the measured panel does. -->
  <!-- Frame tool presets replace selection properties, matching Figma. -->
  <div v-if="activeTool === 'FRAME'" class="flex-1 overflow-x-hidden overflow-y-auto pb-40">
    <FramePresetsSection />
  </div>

  <!-- Multi-select summary -->
  <!-- Retained as the single selection's is, so selecting many layers again after
  none or one updates its sections instead of building them all anew. -->
  <RetainedPanel :active="activeTool !== 'FRAME' && multiCount > 1">
    <div data-test-id="design-panel-multi" class="flex-1 overflow-x-hidden overflow-y-auto pb-40">
      <PanelHeader>
        <template #icon>
          <icon-lucide-layers-3 class="size-3.5" aria-hidden="true" />
        </template>
        <span role="heading" aria-level="2">
          {{ panels.selectedCount({ count: String(multiCount) }) }}
        </span>
        <template #actions>
          <!-- The status sits in the header, as Figma UI3's Ready for dev toggle. -->
          <DesignStatusControl />
          <!-- Figma UI3's Create component options for several layers. -->
          <CreateComponentMenu />
          <SelectionActionsControl :show-boolean-operations="showBooleanOperations" />
        </template>
      </PanelHeader>
      <!-- The sections under the header are built a slice each, the first time the
      panel opens (`PanelStage`). -->
      <PanelStage><ComponentPropertiesSection /></PanelStage>
      <!-- A deck places and sizes its slides. -->
      <!-- Position, Constraints and Layout are one Layout section, as measured. -->
      <PanelStage><SelectionLayoutSection v-if="selectionMoves" /></PanelStage>
      <PanelStage>
        <ScaleSection v-if="activeTool === 'SCALE'" />
        <AppearanceSection v-if="freeStyle" />
      </PanelStage>
      <PanelStage><TypographySection v-if="freeStyle" /></PanelStage>
      <PanelStage><FillSection v-if="freeStyle" /></PanelStage>
      <PanelStage><StrokeSection v-if="freeStyle" /></PanelStage>
      <PanelStage><EffectsSection v-if="freeStyle" /></PanelStage>
      <PanelStage><SelectionColorsSection v-if="freeStyle" /></PanelStage>
      <PanelStage>
        <LayoutGridSection v-if="supportsLayoutGuides" />
        <ExportSection />
      </PanelStage>
    </div>
  </RetainedPanel>

  <!-- Single selection: retain one paused subtree while frame presets are shown. -->
  <RetainedPanel :active="activeTool !== 'FRAME' && multiCount === 1 && !!node">
    <div
      v-if="node"
      data-test-id="design-panel-single"
      class="flex-1 overflow-x-hidden overflow-y-auto pb-40"
    >
      <!-- On a branch, a changed property's section says main's value on hover. -->
      <MainValueHover />
      <!-- Right-clicking an overridden section offers its Reset, as Figma's. -->
      <OverrideSectionMenu />
      <!-- Figma UI3 titles the selection by its kind ("Rectangle", "Frame ▾", whose
      menu also holds the frame's preset sizes); a component or instance keeps its name. -->
      <PanelHeader
        :component="isComponentType"
        :ui="{ root: 'grid-cols-[minmax(0,1fr)_auto]', icon: 'hidden' }"
      >
        <span role="heading" aria-level="2" class="min-w-0">
          <!-- A swap linked to a property shows the property in place of the layer, as Figma does. -->
          <PropertyBoundField v-if="swapLinked" field="INSTANCE_SWAP" compact />
          <!-- An instance's name opens Figma's Swap instance menu. -->
          <InstanceSwapPicker v-else-if="node.type === 'INSTANCE'" :node="node" />
          <template v-else-if="isComponentType">{{ node.name }}</template>
          <DesignLayerTypeTitle
            v-else
            :node="node"
            :presets="node.type === 'FRAME' && !readIcon(node)"
          />
        </span>
        <template #actions>
          <IconButton
            v-if="node.type === 'COMPONENT' || node.type === 'COMPONENT_SET'"
            :label="panels.addVariant"
            data-test-id="add-variant"
            :disabled="!canAddVariant"
            @click="store.addVariant(node.id)"
          >
            <icon-lucide-diamond-plus class="size-3.5" />
          </IconButton>
          <!-- The component's description and documentation link. -->
          <ComponentDocsPopover
            v-if="node.type === 'COMPONENT' || node.type === 'COMPONENT_SET'"
            :node="node"
          />
          <PropertyBindButton v-if="node.type === 'INSTANCE'" field="INSTANCE_SWAP" />
          <TextContentControl v-if="node.type === 'TEXT'" :node-id="node.id" :text="node.text" />
          <InstanceUpdateAction
            v-if="node.type === 'INSTANCE'"
            :node="node"
            :editor="store"
            :service="libraryService"
            @review="openSelectedInstanceReview"
          />
          <template v-if="node.type === 'INSTANCE'">
            <IconButton
              :label="goToMainComponent.label"
              data-test-id="instance-go-to-main"
              @click="goToMainComponent.run()"
            >
              <icon-lucide-crosshair class="size-3.5" />
            </IconButton>
            <IconButton
              :label="detachInstance.label"
              data-test-id="instance-detach"
              @click="detachInstance.run()"
            >
              <icon-lucide-unlink class="size-3.5" />
            </IconButton>
          </template>
          <!-- Figma UI3's status toggle, Create component and More actions. -->
          <DesignStatusControl />
          <DesignSelectionActions />
        </template>
      </PanelHeader>
      <!-- The sections under the header are built a slice each, the first time the
      panel opens (`PanelStage`). -->
      <PanelStage>
        <!-- The component's description and link, an instance's from its main. -->
        <ComponentDocsSummary v-if="isComponentType || node.type === 'INSTANCE'" :node="node" />

        <TextContentSection v-if="node.type === 'TEXT'" :node-id="node.id" />
        <ComponentPropertiesSection v-if="node.type === 'INSTANCE'" />
        <VariantAuthoringSection
          v-if="
            node.type === 'COMPONENT_SET' ||
            (node.type === 'COMPONENT' &&
              node.parentId &&
              store.graph.getNode(node.parentId)?.type === 'COMPONENT_SET')
          "
        />
      </PanelStage>

      <PanelStage>
        <ComponentPropertyListSection />
        <SlotAuthoringSection />
        <BehaviourPanel v-if="node.type === 'COMPONENT' || node.type === 'COMPONENT_SET'" />
        <!-- Where a component is used, and a frame's outdated components (versions). -->
        <DesignUsedIn />
      </PanelStage>

      <!-- A frame's presets live in the header's Frame ▾ menu, as in Figma UI3. -->

      <PanelStage>
        <IconSection />
        <StickySection />
        <SpecSection v-if="node.type === 'SPEC'" :node-id="node.id" />
        <ShapeWithTextSection />
        <ConnectorSection />
      </PanelStage>
      <!-- A connector is placed and shaped by its ends, and styled by its line; a deck places its slides. -->
      <!-- A sticky note's size follows its text and its scale; Figma leaves W and H read-only. -->
      <!-- Position, Constraints and Layout are one Layout section, as measured. -->
      <PanelStage>
        <LayoutSection
          v-if="node.type !== 'CONNECTOR' && layerMoves(node)"
          :resizes="layerResizes(node)"
        />
      </PanelStage>
      <PanelStage>
        <ScaleSection v-if="activeTool === 'SCALE'" />
        <template v-if="freeStyle">
          <AppearanceSection />
          <MaskSection />
        </template>
      </PanelStage>
      <PanelStage><TypographySection v-if="freeStyle && node.type === 'TEXT'" /></PanelStage>
      <PanelStage><FillSection v-if="freeStyle" /></PanelStage>
      <PanelStage><StrokeSection v-if="freeStyle" /></PanelStage>
      <PanelStage><EffectsSection v-if="freeStyle" /></PanelStage>
      <PanelStage><SelectionColorsSection v-if="freeStyle" /></PanelStage>
      <PanelStage>
        <LayoutGridSection v-if="supportsLayoutGuides" />

        <ExportSection />
      </PanelStage>
    </div>
  </RetainedPanel>

  <div
    v-if="activeTool !== 'FRAME' && multiCount <= 1 && !node"
    data-test-id="design-panel-empty"
    class="flex-1 overflow-x-hidden overflow-y-auto pb-40"
  >
    <!-- Figma UI3's sections with nothing selected: Page, Styles, Export. Variables
    live under Brand in the rail, the statuses, color profile and compression in the file's menu. -->
    <PageSection />
    <SlideSizeSection v-if="filmstrip" />
    <DesignStylesSection />
    <ExportSection />
  </div>
</template>
