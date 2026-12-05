<script setup lang="ts">
import { computed, ref } from 'vue'

import { useMessages } from '@onnich/vue/i18n'

import { useDocumentFontStatus } from '@/app/editor/fonts/status'
import { openReplaceFontsDialog } from '@/app/forevector/fonts/dialog'
import ReplaceFontsDialog from '@/components/forevector/fonts/ReplaceFontsDialog.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

const fonts = useMessages('fonts')
const expanded = ref(false)
const { status, retrying, retry, selectAffectedNodes } = useDocumentFontStatus()
// Faces still loading read as loading, and as unavailable only once their load fails.
const issues = computed(() => status.value.issues.filter((issue) => !issue.loading))
const loading = computed(() => status.value.issues.filter((issue) => issue.loading).length)
</script>

<template>
  <div
    v-if="issues.length === 0 && loading > 0"
    data-test-id="font-status-loading"
    role="status"
    class="flex items-center gap-2 border-b border-border px-3 py-1.5 text-xs text-muted"
  >
    <icon-lucide-loader-2 class="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
    {{ loading === 1 ? fonts.loadingFont : fonts.loadingFonts({ count: loading }) }}
  </div>
  <div
    v-else-if="issues.length > 0"
    data-test-id="font-status-banner"
    class="border-b border-warning-surface-border bg-warning-surface text-xs text-on-warning-surface"
  >
    <!-- On Aura's warning surface, the quiet strip Aura shows about the open file
         (theme/aura.css), not its yellow, which the light theme could not read. -->
    <div class="flex items-center gap-2 px-3 py-1.5">
      <icon-lucide-triangle-alert class="size-3.5 shrink-0" />
      <button
        type="button"
        data-test-id="font-status-toggle"
        class="min-w-0 flex-1 text-start font-medium"
        @click="expanded = !expanded"
      >
        {{ issues.length === 1 ? fonts.issueFound : fonts.issuesFound({ count: issues.length }) }}
      </button>
      <!-- Replace fonts, as Figma's Missing fonts alert offers it. -->
      <button
        type="button"
        data-test-id="font-status-replace"
        class="shrink-0 rounded px-1.5 py-0.5 font-medium transition-colors hover:bg-hover"
        @click="openReplaceFontsDialog"
      >
        {{ fonts.replaceFonts }}
      </button>
      <button
        type="button"
        data-test-id="font-status-select"
        class="shrink-0 rounded px-1.5 py-0.5 font-medium transition-colors hover:bg-hover"
        @click="selectAffectedNodes"
      >
        {{ fonts.selectAffectedLayers }}
      </button>
      <button
        type="button"
        data-test-id="font-status-retry"
        class="shrink-0 rounded px-1.5 py-0.5 font-medium transition-colors hover:bg-hover disabled:opacity-50"
        :disabled="retrying"
        @click="retry"
      >
        {{ retrying ? fonts.retrying : fonts.retry }}
      </button>
      <button
        type="button"
        :aria-label="expanded ? fonts.collapseIssues : fonts.expandIssues"
        class="flex size-5 shrink-0 items-center justify-center rounded hover:bg-hover"
        @click="expanded = !expanded"
      >
        <icon-lucide-chevron-up v-if="expanded" class="size-3.5" />
        <icon-lucide-chevron-down v-else class="size-3.5" />
      </button>
    </div>

    <div v-if="expanded" class="grid gap-1 border-t border-warning-surface-border px-3 py-2">
      <div
        v-for="issue in issues"
        :key="`${issue.family}:${issue.name}`"
        data-test-id="font-status-issue"
        class="flex min-w-0 items-center gap-2"
      >
        <span class="min-w-0 flex-1 truncate">
          <strong>{{ issue.family }} {{ issue.name }}</strong>
          <template v-if="issue.substituteFamily"> → {{ issue.substituteFamily }} </template>
          <template v-else>— {{ fonts.noSubstitute }}</template>
          <Tip v-if="issue.reason === 'unsupported-format'" :label="fonts.unsupportedFormat">
            <span class="ms-1 opacity-75">· {{ fonts.unsupportedFormatShort }}</span>
          </Tip>
        </span>
        <span class="shrink-0 text-3xs opacity-75">
          {{
            issue.nodeIds.length === 1
              ? fonts.affectedLayer
              : fonts.affectedLayerCount({ count: issue.nodeIds.length })
          }}
        </span>
      </div>
    </div>
  </div>
  <!-- The Missing fonts dialog, opened here or from Text > Replace fonts… -->
  <ReplaceFontsDialog />
</template>
