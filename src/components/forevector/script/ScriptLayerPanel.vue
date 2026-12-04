<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, defineAsyncComponent, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { personAuthor } from '@/app/forevector/memory/author'
import {
  paramRows,
  paramsFromRows,
  type ParamRow,
  type ScriptLayer
} from '@/app/forevector/script/model'
import { removeScript, runScriptLayer } from '@/app/forevector/script/run'
import { SCRIPT_PARAMS_MAX } from '@/app/forevector/script/schema'
import { useScriptLayer } from '@/app/forevector/script/use'
import { useDateFormat } from '@/app/i18n/date'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import statusTheme from '@/theme/feedback/status'

const CodeEditor = defineAsyncComponent(() => import('@/components/code-editor/CodeEditor.vue'))

const { frameId } = defineProps<{ frameId: string }>()

const store = useEditorStore()
const code = useMessages('code')
const dates = useDateFormat()
const { script, editable } = useScriptLayer(store, () => frameId)

const draft = ref('')
const rows = ref<ParamRow[]>([])
const running = ref(false)
const error = ref('')
const loaded = ref<ScriptLayer | null>(null)

function load(next: ScriptLayer | null) {
  loaded.value = next
  draft.value = next?.source ?? ''
  rows.value = paramRows(next?.params ?? {})
  error.value = ''
}

const parsed = computed(() => paramsFromRows(rows.value))

const changed = computed(() => {
  const current = loaded.value
  if (!current) return false
  if (draft.value !== current.source) return true
  const next = parsed.value
  return !next.ok || JSON.stringify(next.params) !== JSON.stringify(current.params)
})

watch(
  () => frameId,
  () => load(script.value),
  { immediate: true }
)

watch(script, (next) => {
  if (!changed.value || !next) load(next)
})

const paramsError = computed(() => {
  const result = parsed.value
  if (result.ok) return ''
  if (result.problem === 'name') return code.value.paramNameInvalid({ name: result.name })
  if (result.problem === 'duplicate') return code.value.paramNameTwice({ name: result.name })
  return code.value.paramsTooMany({ count: SCRIPT_PARAMS_MAX })
})

const statusText = computed(() => {
  if (running.value) return code.value.running
  if (changed.value) return code.value.scriptChanged
  const current = script.value
  if (!current?.ranAt || !current.ranBy) return code.value.scriptNotRun
  return code.value.scriptRanBy({ name: current.ranBy.name, time: dates.relative(current.ranAt) })
})

const statusStyles = computed(() =>
  tv(statusTheme)({ tone: error.value || paramsError.value ? 'error' : 'neutral' })
)

function addRow() {
  rows.value = [...rows.value, { name: '', value: '' }]
}

function removeRow(index: number) {
  rows.value = rows.value.filter((_, at) => at !== index)
}

function updateRow(index: number, change: Partial<ParamRow>) {
  rows.value = rows.value.map((row, at) => (at === index ? { ...row, ...change } : row))
}

function updateDraft(value: string, origin: 'user' | 'layers') {
  if (origin === 'user') draft.value = value
}

async function run() {
  const params = parsed.value
  if (!params.ok || running.value) return
  running.value = true
  error.value = ''
  try {
    const result = await runScriptLayer(store, frameId, {
      by: personAuthor(store),
      label: 'Run script',
      change: { source: draft.value, params: params.params }
    })
    if (result.ok) load(result.script)
    else error.value = result.error
  } finally {
    running.value = false
  }
}

function detach() {
  removeScript(store, frameId, 'Detach script')
}
</script>

<template>
  <!-- Forevector: a script layer in the Code panel (`src/app/forevector/script`): its script,
  the values it reads, and Run again, under Aura's details foot. -->
  <div data-test-id="script-layer-panel" class="flex min-h-0 flex-1 flex-col">
    <p class="shrink-0 px-3 pb-2 text-3xs leading-snug text-muted">{{ code.scriptHint }}</p>
    <div class="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-border">
      <CodeEditor
        :model-value="draft"
        language="design-jsx"
        :read-only="!editable"
        :label="code.scriptSource"
        data-test-id="script-layer-source"
        @update:model-value="updateDraft"
      />
    </div>

    <section data-test-id="script-layer-params" class="shrink-0 border-t border-border p-2">
      <div class="flex h-6 items-center justify-between ps-1">
        <span class="text-2xs font-medium text-surface">{{ code.scriptParams }}</span>
        <IconButton
          v-if="editable"
          :label="code.addParam"
          size="xs"
          data-test-id="script-layer-add-param"
          @click="addRow"
        >
          <icon-lucide-plus class="size-3" />
        </IconButton>
      </div>
      <p v-if="rows.length === 0" class="px-1 pt-1 text-3xs leading-snug text-muted">
        {{ code.scriptParamsEmpty }}
      </p>
      <div
        v-for="(row, index) in rows"
        :key="index"
        class="flex items-center gap-1 pt-1"
        data-test-id="script-layer-param"
      >
        <AppInput
          :model-value="row.name"
          :aria-label="code.paramName"
          :placeholder="code.paramName"
          :readonly="!editable"
          size="xs"
          class="w-24 shrink-0 font-mono"
          @update:model-value="updateRow(index, { name: String($event) })"
        />
        <AppInput
          :model-value="row.value"
          :aria-label="code.paramValue"
          :placeholder="code.paramValue"
          :readonly="!editable"
          size="xs"
          class="min-w-0 flex-1 font-mono"
          @update:model-value="updateRow(index, { value: String($event) })"
          @keydown.enter="run"
        />
        <IconButton v-if="editable" :label="code.removeParam" size="xs" @click="removeRow(index)">
          <icon-lucide-x class="size-3" />
        </IconButton>
      </div>
    </section>

    <div
      v-if="error || paramsError"
      role="alert"
      data-test-id="script-layer-error"
      class="shrink-0 border-t border-error-border bg-error-bg px-3 py-2 text-2xs leading-snug text-error"
    >
      {{ error || paramsError }}
    </div>

    <footer class="flex shrink-0 items-center justify-between gap-2 border-t border-border p-2">
      <span
        data-test-id="script-layer-status"
        class="min-w-0 truncate"
        :class="statusStyles.text()"
      >
        {{ statusText }}
      </span>
      <div v-if="editable" class="flex shrink-0 items-center gap-1">
        <IconButton
          :label="code.detachScript"
          size="xs"
          side="top"
          data-test-id="script-layer-detach"
          @click="detach"
        >
          <icon-lucide-unlink class="size-3" />
        </IconButton>
        <AppButton
          color="neutral"
          variant="soft"
          size="xs"
          :disabled="running || !parsed.ok || !draft.trim()"
          data-test-id="script-layer-run"
          @click="run"
        >
          <icon-lucide-play class="size-3" />
          {{ code.runAgain }}
        </AppButton>
      </div>
    </footer>
  </div>
</template>
