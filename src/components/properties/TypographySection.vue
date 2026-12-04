<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

import type { SceneNode, TextCase, TextDecoration } from '@open-pencil/scene-graph'
import { MIXED, type MixedValue } from '@open-pencil/vue/controls/node-props'
import type { FontFeatureSections } from '@open-pencil/vue/controls/typography'
import { useMessages } from '@open-pencil/vue/i18n'
import { TypographyControlsRoot } from '@open-pencil/vue/primitives/TypographyControls'

import { loadFont } from '@/app/editor/fonts'
import { textLinkRequests } from '@/app/editor/text-link'
import { selectionLayoutRows } from '@/app/forevector/design/layout-rows'
import { openSettingsDialog } from '@/app/settings/dialog'
import { appMenuShortcutLabel } from '@/app/shell/menu/shortcut'
import FontPicker from '@/components/font-picker/FontPicker.vue'
import StyleHeaderButton from '@/components/forevector/styles/StyleHeaderButton.vue'
import NumberField from '@/components/inputs/NumberField.vue'
import LinkField from '@/components/links/LinkField.vue'
import SharedStyleField from '@/components/properties/shared-style/SharedStyleField.vue'
import DecorationSettings from '@/components/properties/typography/DecorationSettings.vue'
import FontAxisField from '@/components/properties/typography/FontAxisField.vue'
import FontFeaturesPopover from '@/components/properties/typography/FontFeaturesPopover.vue'
import LetterSpacingField from '@/components/properties/typography/LetterSpacingField.vue'
import LineHeightField from '@/components/properties/typography/LineHeightField.vue'
import PresetMenu from '@/components/properties/typography/PresetMenu.vue'
import TextSettingsPopover from '@/components/properties/typography/TextSettingsPopover.vue'
import VariableNumberField from '@/components/properties/VariableNumberField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import LeftToRight from '@/components/ui/direction/LeftToRight.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import PanelToolbar from '@/components/ui/panel/PanelToolbar.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'

type TypographyActions = {
  updateProp: (key: 'textDecoration', value: TextDecoration) => void
  commitProp: (key: 'textDecoration', value: TextDecoration, previous: TextDecoration) => void
}

const panels = useMessages('panels')
const typography = useMessages('panels/typography')
const menu = useMessages('menu')
const fonts = useMessages('fonts')
const fontLoader = { load: loadFont }
const settingsOpen = ref(false)
const linkRequested = ref(false)
watch(textLinkRequests, () => {
  if (settingsOpen.value) return
  linkRequested.value = true
  settingsOpen.value = true
})
async function focusRequestedLink(event: Event) {
  if (!linkRequested.value) return
  linkRequested.value = false
  event.preventDefault()
  const content = event.target instanceof HTMLElement ? event.target : null
  await nextTick()
  content?.querySelector<HTMLInputElement>('[data-property="text-link"] input')?.focus()
}
const alignmentOptions = computed(() => [
  { value: 'LEFT', label: panels.value.alignLeft },
  { value: 'CENTER', label: panels.value.alignCenterHorizontally },
  { value: 'RIGHT', label: panels.value.alignRight },
  { value: 'JUSTIFIED', label: panels.value.textAlignment }
])
const verticalAlignmentOptions = computed(() => [
  { value: 'TOP', label: panels.value.alignTop },
  { value: 'CENTER', label: panels.value.alignCenterVertically },
  { value: 'BOTTOM', label: panels.value.alignBottom }
])
const verticalTrimOptions = computed(() => [
  { value: 'NONE', label: typography.value.verticalTrimStandard },
  { value: 'CAP_HEIGHT', label: typography.value.verticalTrimCapHeight }
])
const decorationOptions = computed(() => [
  { value: 'UNDERLINE', label: menu.value.underline },
  { value: 'STRIKETHROUGH', label: menu.value.strikethrough }
])
const FONT_SIZES = [10, 12, 14, 16, 20, 24, 32, 48, 64, 96]
const fontSizePresets = FONT_SIZES.map((size) => ({ value: String(size), label: String(size) }))
function textCaseOptions(sections: FontFeatureSections | null) {
  return [
    { value: 'ORIGINAL', label: panels.value.textCaseOriginal },
    { value: 'UPPER', label: panels.value.textCaseUpper },
    { value: 'LOWER', label: panels.value.textCaseLower },
    { value: 'TITLE', label: panels.value.textCaseTitle },
    {
      value: 'SMALL_CAPS',
      label: typography.value.textCaseSmallCaps,
      disabled: !sections?.smallCaps
    },
    {
      value: 'SMALL_CAPS_FORCED',
      label: typography.value.textCaseSmallCapsForced,
      disabled: !sections?.forcedSmallCaps
    }
  ]
}
function hasFeatures(sections: FontFeatureSections | null): boolean {
  if (!sections) return false
  return [
    sections.letterCase,
    sections.numberStyles,
    sections.numberPositions,
    sections.numbers,
    sections.letterforms,
    sections.stylisticSets,
    sections.characterVariants,
    sections.other
  ].some((list) => list.length > 0)
}
const listOptions = computed(() => [
  { value: 'NONE', label: panels.value.listNone },
  { value: 'UNORDERED', label: panels.value.listBulleted },
  { value: 'ORDERED', label: panels.value.listNumbered }
])
const paragraphFields = computed(
  () =>
    [
      { key: 'listSpacing', label: panels.value.listSpacing, property: 'list-spacing' },
      {
        key: 'paragraphSpacing',
        label: panels.value.paragraphSpacing,
        property: 'paragraph-spacing'
      },
      { key: 'paragraphIndent', label: panels.value.paragraphIndent, property: 'paragraph-indent' }
    ] as const
)
const truncationOptions = computed(() => [
  { value: 'DISABLED', label: panels.value.truncationDisabled },
  { value: 'ENDING', label: panels.value.truncationEnding }
])
const textRows = (nodes: SceneNode[]) =>
  selectionLayoutRows(nodes.map((layer) => ({ layer, parent: null })))
const commonFeatures = computed(() => [
  { tag: 'LIGA', label: panels.value.standardLigatures },
  { tag: 'CALT', label: panels.value.contextualAlternates },
  { tag: 'KERN', label: panels.value.kerning }
])

function picked<T>(value: MixedValue<T>): T | '' {
  return value === MIXED ? '' : value
}

function shared<T>(value: MixedValue<T>): T | null {
  return value === MIXED ? null : value
}

function decorated(value: MixedValue<string>): boolean {
  return value === 'UNDERLINE' || value === 'STRIKETHROUGH'
}

function presetSize(value: MixedValue<number>): string | undefined {
  return typeof value === 'number' && FONT_SIZES.includes(value) ? String(value) : undefined
}

function setDecoration(actions: TypographyActions, value: TextDecoration) {
  actions.updateProp('textDecoration', value)
  actions.commitProp('textDecoration', value, value)
}
</script>

<template>
  <TypographyControlsRoot v-slot="ctx" :font-loader="fontLoader">
    <template v-if="ctx.node.value">
      <PanelSection :label="panels.typography" data-test-id="typography">
        <!-- Forevector: the measured Text block. The head holds the style picker, the font
        sources (an app preference in Settings), the font features (the italic a, for fonts that
        have any) and the text settings; family and face take the full 256 row each, then size,
        line height and letter spacing share a row of three, each with a preset chevron, then the
        two alignment groups side by side. Everything rarer opens in the text settings. -->
        <template #actions>
          <StyleHeaderButton kind="text" :label="panels.textStyle" />
          <IconButton
            :label="fonts.settingsTitle"
            size="xs"
            data-test-id="font-settings-trigger"
            @click="openSettingsDialog('fonts')"
          >
            <icon-lucide-settings class="size-3.5" />
          </IconButton>
          <FontFeaturesPopover
            v-if="ctx.fontFeatures.value && hasFeatures(ctx.fontFeatures.value)"
            :sections="ctx.fontFeatures.value"
            :feature-sets="ctx.nodes.value.map((node) => node.fontFeatures)"
            :enabled="ctx.fontFeature"
            @set="(label, changes) => ctx.actions.setFontFeatures(label, changes)"
          >
            <template #trigger>
              <IconButton
                :label="typography.fontFeatures"
                size="xs"
                data-property="more-font-features"
              >
                <span aria-hidden="true" class="font-serif text-sm leading-none italic">a</span>
              </IconButton>
            </template>
          </FontFeaturesPopover>
          <TextSettingsPopover v-model:open="settingsOpen" @open-auto-focus="focusRequestedLink">
            <PanelFieldGroup :label="panels.textFormatting" :ui="{ container: 'flex-row gap-2' }">
              <PanelToolbar :label="panels.textFormatting">
                <IconButton
                  :label="`${menu.bold} (${appMenuShortcutLabel('text.bold')})`"
                  size="xs"
                  :active="ctx.activeFormatting.value.includes('bold')"
                  @click="ctx.actions.toggleBold"
                >
                  <icon-lucide-bold class="size-3.5" />
                </IconButton>
                <IconButton
                  :label="`${menu.italic} (${appMenuShortcutLabel('text.italic')})`"
                  size="xs"
                  :active="ctx.activeFormatting.value.includes('italic')"
                  @click="ctx.actions.toggleItalic"
                >
                  <icon-lucide-italic class="size-3.5" />
                </IconButton>
                <IconButton
                  :label="`${menu.underline} (${appMenuShortcutLabel('text.underline')})`"
                  size="xs"
                  :active="ctx.activeFormatting.value.includes('underline')"
                  @click="ctx.actions.toggleDecoration('UNDERLINE')"
                >
                  <icon-lucide-underline class="size-3.5" />
                </IconButton>
                <IconButton
                  :label="menu.strikethrough"
                  size="xs"
                  :active="ctx.activeFormatting.value.includes('strikethrough')"
                  @click="ctx.actions.toggleDecoration('STRIKETHROUGH')"
                >
                  <icon-lucide-strikethrough class="size-3.5" />
                </IconButton>
              </PanelToolbar>
            </PanelFieldGroup>

            <PanelGrid :columns="2">
              <PanelFieldGroup :label="panels.direction">
                <AppSelect
                  :label="panels.direction"
                  :model-value="picked(ctx.merged('textDirection'))"
                  :placeholder="panels.mixed"
                  :options="[
                    { value: 'AUTO', label: panels.auto },
                    { value: 'LTR', label: 'LTR' },
                    { value: 'RTL', label: 'RTL' }
                  ]"
                  @update:model-value="ctx.actions.setDirection($event as 'AUTO' | 'LTR' | 'RTL')"
                />
              </PanelFieldGroup>
              <PanelFieldGroup :label="typography.verticalTrim">
                <AppSelect
                  :label="typography.verticalTrim"
                  :model-value="picked(ctx.merged('leadingTrim'))"
                  :placeholder="panels.mixed"
                  :options="verticalTrimOptions"
                  data-property="vertical-trim"
                  @update:model-value="ctx.actions.setLeadingTrim($event as 'NONE' | 'CAP_HEIGHT')"
                />
              </PanelFieldGroup>
            </PanelGrid>

            <PanelGrid :columns="2">
              <PanelFieldGroup :label="panels.textCase">
                <AppSelect
                  :label="panels.textCase"
                  :model-value="picked(ctx.merged('textCase'))"
                  :placeholder="panels.mixed"
                  :options="textCaseOptions(ctx.fontFeatures.value)"
                  @update:model-value="ctx.actions.setTextCase($event as TextCase)"
                />
              </PanelFieldGroup>
              <!-- Forevector: truncation only where the text keeps a width to cut at (a fixed
              width, or an auto width with a max width), and Max lines only while it is on. -->
              <PanelFieldGroup
                v-if="textRows(ctx.nodes.value)?.truncation"
                :label="panels.truncation"
              >
                <AppSelect
                  :label="panels.truncation"
                  :model-value="picked(ctx.merged('textTruncation'))"
                  :placeholder="panels.mixed"
                  :options="truncationOptions"
                  @update:model-value="ctx.actions.setTruncation($event as 'DISABLED' | 'ENDING')"
                />
              </PanelFieldGroup>
            </PanelGrid>

            <PanelFieldGroup v-if="textRows(ctx.nodes.value)?.maxLines" :label="panels.maxLines">
              <NumberField
                :model-value="ctx.merged('maxLines') ?? 1"
                :aria-label="panels.maxLines"
                :min="1"
                :step="1"
                data-property="max-lines"
                @update:model-value="
                  ctx.actions.updateProp('maxLines', Math.max(1, Math.round($event)))
                "
                @commit="
                  (value: number, previous: number) =>
                    ctx.actions.commitProp('maxLines', value, previous)
                "
              />
            </PanelFieldGroup>

            <PanelFieldGroup
              :label="panels.listsAndParagraphs"
              data-property="lists-and-paragraphs"
            >
              <div class="flex flex-col gap-2">
                <div class="flex items-center gap-2">
                  <SegmentedControl
                    class="flex-1"
                    :model-value="ctx.listType.value ?? ''"
                    :options="listOptions"
                    :label="panels.listStyle"
                    data-property="list-style"
                    @change="ctx.actions.setListType($event as 'NONE' | 'ORDERED' | 'UNORDERED')"
                  >
                    <template #option="{ option }">
                      <icon-lucide-list v-if="option.value === 'UNORDERED'" class="size-3.5" />
                      <icon-lucide-list-ordered
                        v-else-if="option.value === 'ORDERED'"
                        class="size-3.5"
                      />
                      <icon-lucide-minus v-else class="size-3.5" />
                    </template>
                  </SegmentedControl>
                  <IconButton
                    :label="panels.hangingLists"
                    :active="ctx.merged('hangingList') === true"
                    data-property="hanging-lists"
                    @click="ctx.actions.setHangingList(ctx.merged('hangingList') !== true)"
                  >
                    <icon-lucide-list-indent-decrease class="size-3.5" />
                  </IconButton>
                </div>
                <PanelGrid :columns="3">
                  <Tip v-for="field in paragraphFields" :key="field.key" :label="field.label">
                    <NumberField
                      :model-value="ctx.paragraphSpacing(field.key)"
                      :aria-label="field.label"
                      :min="0"
                      :disabled="field.key === 'listSpacing' && ctx.listType.value === 'NONE'"
                      :data-property="field.property"
                      @update:model-value="
                        ctx.actions.previewParagraphSpacing(field.key, Math.max(0, $event))
                      "
                      @commit="
                        (value: number) =>
                          ctx.actions.setParagraphSpacing(field.key, Math.max(0, value))
                      "
                    >
                      <template #icon>
                        <icon-lucide-between-vertical-start
                          v-if="field.key === 'listSpacing'"
                          class="size-3"
                        />
                        <icon-lucide-pilcrow
                          v-else-if="field.key === 'paragraphSpacing'"
                          class="size-3"
                        />
                        <icon-lucide-arrow-right-to-line v-else class="size-3" />
                      </template>
                    </NumberField>
                  </Tip>
                </PanelGrid>
              </div>
            </PanelFieldGroup>

            <PanelGrid v-if="ctx.axes.value.length > 0" :columns="2" data-property="variable-axes">
              <PanelFieldGroup v-for="axis in ctx.axes.value" :key="axis.tag" :label="axis.name">
                <FontAxisField
                  :axis="axis"
                  :optical-size-auto="ctx.opticalSizeAuto.value"
                  @preview="ctx.actions.previewAxis(axis.tag, $event)"
                  @commit="ctx.actions.setAxis(axis.tag, $event)"
                  @cancel="ctx.actions.cancelAxis()"
                  @update:optical-size-auto="ctx.actions.setOpticalSizeAuto($event)"
                />
              </PanelFieldGroup>
            </PanelGrid>

            <div v-if="ctx.nodes.value.length === 1" data-property="text-link" class="[&>*]:mb-0">
              <LinkField :node-id="ctx.node.value.id" />
            </div>

            <PanelFieldGroup :label="typography.fontFeatures">
              <label
                v-for="feature in commonFeatures"
                :key="feature.tag"
                class="flex h-6 items-center justify-between gap-2 text-xs text-gray-1"
              >
                <span>{{ feature.label }}</span>
                <AppSwitch
                  :model-value="ctx.fontFeature(feature.tag) === true"
                  :label="feature.label"
                  :data-property="`font-feature-${feature.tag.toLowerCase()}`"
                  @update:model-value="ctx.actions.setFontFeature(feature.tag, $event)"
                />
              </label>
            </PanelFieldGroup>
          </TextSettingsPopover>
        </template>
        <SharedStyleField kind="text" :label="panels.textStyle" />

        <div class="flex min-w-0 items-center gap-2">
          <FontPicker
            class="min-w-0 flex-1"
            :model-value="picked(ctx.merged('fontFamily'))"
            :label="panels.fontFamily"
            :placeholder="panels.mixed"
            @select="ctx.actions.setFamily"
          >
            <template #leading>
              <span
                class="-ms-1.5 flex w-6 shrink-0 items-center justify-center self-stretch text-control-icon"
              >
                <icon-lucide-letter-f class="size-3 -skew-x-12" />
              </span>
            </template>
          </FontPicker>
          <Tip
            v-if="ctx.hasMissingFonts.value"
            :label="
              'Missing font' +
              (ctx.missingFonts.value.length > 1 ? 's' : '') +
              ': ' +
              ctx.missingFonts.value.join(', ')
            "
          >
            <icon-lucide-alert-triangle
              role="img"
              :aria-label="
                'Missing font' +
                (ctx.missingFonts.value.length > 1 ? 's' : '') +
                ': ' +
                ctx.missingFonts.value.join(', ')
              "
              class="size-3.5 shrink-0 text-warning-action"
            />
          </Tip>
        </div>

        <AppSelect
          :label="panels.fontWeight"
          :model-value="picked(ctx.faceName.value)"
          :options="ctx.faces.value"
          :placeholder="panels.mixed"
          @update:model-value="ctx.actions.setFace(String($event))"
        >
          <template #leading>
            <span
              class="-ms-1.5 flex w-6 shrink-0 items-center justify-center self-stretch text-control-icon"
            >
              <icon-lucide-bold class="size-3" />
            </span>
          </template>
        </AppSelect>

        <PanelGrid :columns="3">
          <VariableNumberField
            :model-value="ctx.merged('fontSize')"
            :aria-label="panels.fontSize"
            :min="1"
            :max="1000"
            :node-id="ctx.node.value.id"
            :node-ids="ctx.nodes.value.map((text) => text.id)"
            binding-path="fontSize"
            @update:model-value="ctx.actions.updateProp('fontSize', $event)"
            @commit="(v: number, p: number) => ctx.actions.commitProp('fontSize', v, p)"
          >
            <template #icon>
              <icon-lucide-a-large-small class="size-3" />
            </template>
            <template #menu>
              <PresetMenu
                :label="typography.fontSizePresets"
                :options="fontSizePresets"
                :selected="presetSize(ctx.merged('fontSize'))"
                @select="
                  (size) => {
                    ctx.actions.updateProp('fontSize', Number(size))
                    ctx.actions.commitProp('fontSize', Number(size), Number(size))
                  }
                "
              />
            </template>
          </VariableNumberField>
          <LineHeightField
            :nodes="ctx.nodes.value"
            @update="ctx.actions.updateProp('lineHeight', $event)"
            @commit="(v, p) => ctx.actions.commitProp('lineHeight', v, p)"
            @cancel="ctx.actions.cancelProp('lineHeight')"
          />
          <LetterSpacingField
            :nodes="ctx.nodes.value"
            @update="ctx.actions.updateProp('letterSpacing', $event)"
            @commit="(v, p) => ctx.actions.commitProp('letterSpacing', v, p)"
            @cancel="ctx.actions.cancelProp('letterSpacing')"
          />
        </PanelGrid>

        <div class="flex min-w-0 items-center gap-2">
          <LeftToRight>
            <SegmentedControl
              class="flex-1"
              :model-value="picked(ctx.merged('textAlignHorizontal'))"
              :options="alignmentOptions"
              :label="panels.textAlignment"
              @change="ctx.actions.align($event as 'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFIED')"
            >
              <template #option="{ option }">
                <icon-lucide-align-left v-if="option.value === 'LEFT'" class="size-3.5" />
                <icon-lucide-align-center v-else-if="option.value === 'CENTER'" class="size-3.5" />
                <icon-lucide-align-right v-else-if="option.value === 'RIGHT'" class="size-3.5" />
                <icon-lucide-align-justify v-else class="size-3.5" />
              </template>
            </SegmentedControl>
          </LeftToRight>
          <SegmentedControl
            class="flex-1"
            :model-value="picked(ctx.merged('textAlignVertical'))"
            :options="verticalAlignmentOptions"
            :label="panels.verticalTextAlignment"
            @change="ctx.actions.setVerticalAlign($event as 'TOP' | 'CENTER' | 'BOTTOM')"
          >
            <template #option="{ option }">
              <icon-lucide-align-vertical-justify-start
                v-if="option.value === 'TOP'"
                class="size-3.5"
              />
              <icon-lucide-align-vertical-justify-center
                v-else-if="option.value === 'CENTER'"
                class="size-3.5"
              />
              <icon-lucide-align-vertical-justify-end v-else class="size-3.5" />
            </template>
          </SegmentedControl>
        </div>
      </PanelSection>

      <!-- Forevector: the measured Underline section after Text, empty with a plus until the
      text is underlined or struck through; it holds the choice between the two and their
      settings. Texts with different decorations show the choice with neither picked. -->
      <PanelSection
        :label="menu.underline"
        :empty="ctx.merged('textDecoration') === 'NONE'"
        data-test-id="text-decoration"
      >
        <template #actions>
          <IconButton
            v-if="ctx.merged('textDecoration') === 'NONE'"
            :label="typography.addUnderline"
            data-property="add-underline"
            @click="setDecoration(ctx.actions, 'UNDERLINE')"
          >
            <icon-lucide-plus class="size-3.5" />
          </IconButton>
          <IconButton
            v-else
            :label="typography.removeDecoration"
            data-property="remove-decoration"
            @click="setDecoration(ctx.actions, 'NONE')"
          >
            <icon-lucide-minus class="size-3.5" />
          </IconButton>
        </template>
        <template v-if="ctx.merged('textDecoration') !== 'NONE'">
          <SegmentedControl
            :model-value="picked(ctx.merged('textDecoration'))"
            :options="decorationOptions"
            :label="menu.underline"
            data-property="decoration-kind"
            @change="setDecoration(ctx.actions, $event as TextDecoration)"
          >
            <template #option="{ option }">
              <icon-lucide-underline v-if="option.value === 'UNDERLINE'" class="size-3.5" />
              <icon-lucide-strikethrough v-else class="size-3.5" />
            </template>
          </SegmentedControl>
          <DecorationSettings
            v-if="decorated(ctx.merged('textDecoration'))"
            :node="ctx.node.value"
            :decoration="ctx.merged('textDecoration') as 'UNDERLINE' | 'STRIKETHROUGH'"
            :decoration-style="picked(ctx.merged('textDecorationStyle'))"
            :skip-ink="picked(ctx.merged('textDecorationSkipInk'))"
            :fills="shared(ctx.merged('textDecorationFills'))"
            :thickness="ctx.merged('textDecorationThickness')"
            :offset="ctx.merged('textUnderlineOffset')"
            @style="ctx.actions.setDecorationStyle($event)"
            @skip-ink="ctx.actions.setDecorationSkipInk($event)"
            @update="(key, value) => ctx.actions.updateProp(key, value)"
            @commit="(key) => ctx.actions.commitProp(key, null, null)"
            @cancel="(key) => ctx.actions.cancelProp(key)"
          />
        </template>
      </PanelSection>
    </template>
  </TypographyControlsRoot>
</template>
