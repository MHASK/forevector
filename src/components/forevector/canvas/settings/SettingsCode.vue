<script setup lang="ts">
/**
 * Settings › Code: the variables where engineering uses them. The target is picked in the left
 * pane (artboards, a code format, the command line, Tokens Studio); here are its steps and the
 * code, with line numbers, to copy or download.
 */
import { useClipboard } from '@vueuse/core'
import { computed, shallowRef, useTemplateRef } from 'vue'

import { systemTokens } from '@/app/forevector/canvas/brand/system'
import { kebab } from '@/app/forevector/canvas/brand/token/css'
import { BUILD_CSS, tokens } from '@/app/forevector/canvas/brand/token/store'
import { singleFileJSON } from '@/app/forevector/canvas/brand/token/tokens'
import {
  CODE_FORMATS,
  collections,
  exportCode,
  themesFor
} from '@/app/forevector/canvas/brand/variables'
import { codeTarget, type CodeTarget } from '@/app/forevector/canvas/settings'
import { project } from '@/app/forevector/canvas/state'

import SystemImport from '../system/SystemImport.vue'
import { BUTTON, CELL } from '../system/ui'

const STEPS: Record<CodeTarget, string[]> = {
  artboards: [
    `Every change rebuilds ${BUILD_CSS}. Link it in an artboard’s head.`,
    'Use var(--name) in the artboard’s styles. Agents do this on their own.',
    'Set data-<collection>="<mode>" on any element to show a mode under it.'
  ],
  css: [
    'Save it in your app, for example as src/styles/tokens.css, and import it once.',
    'Use the variables anywhere: color: var(--text-default).',
    'Switch a mode under any element with its data attribute, for example data-semantic="dark".'
  ],
  tailwind: [
    'Save it beside your main CSS file and @import it after "tailwindcss".',
    'The variables become utilities, such as bg-color-blue-500 or p-space-md.'
  ],
  scss: ['Save it as _tokens.scss and @use it where you need the values.'],
  js: ['Save it as tokens.ts and import the values in code, charts or native views.'],
  json: ['Plain W3C design tokens, for any other tool or build step.'],
  ci: [
    'Run it from the Forevector repository; it reads the project folder and its libraries.',
    'Add it to CI so the files rebuild on every change to tokens/.'
  ],
  studio: [
    'tokens/ is in Tokens Studio’s multi-file layout: point its Git sync at the project folder.',
    'Or move a single JSON file each way with the buttons below.'
  ]
}

const steps = computed(() => STEPS[codeTarget.value] ?? STEPS.artboards)
const format = computed(() => CODE_FORMATS.find((each) => each.id === codeTarget.value))
const prefix = shallowRef('')

const folder = computed(() => {
  const source = project.value?.source
  return source?.kind === 'url' ? (source.bridge?.folder ?? 'path/to/project') : 'path/to/project'
})
const modeExample = computed(() => {
  const withModes = systemTokens.value
    ? collections(systemTokens.value).find((each) => each.modes.length > 1)
    : undefined
  if (!withModes) return ''
  return `\n\n<!-- Show the ${withModes.modes[1]} mode of ${withModes.name} under this element -->\n<section data-${kebab(withModes.name)}="${kebab(withModes.modes[1])}">…</section>`
})

const code = computed(() => {
  const store = systemTokens.value
  const pre = prefix.value.trim()
  if (codeTarget.value === 'artboards') {
    return `<link rel="stylesheet" href="${BUILD_CSS}">${modeExample.value}`
  }
  if (codeTarget.value === 'ci') {
    return `bun scripts/fv-tokens.ts ${folder.value} --format css${pre ? ` --prefix ${pre}` : ''} --out tokens.css`
  }
  if (codeTarget.value === 'studio')
    return tokens.value ? singleFileJSON(tokens.value, themesFor(tokens.value)) : ''
  return store && format.value ? exportCode(store, format.value.id, pre) : ''
})
const fileName = computed(() => {
  if (format.value) return format.value.file
  if (codeTarget.value === 'studio') return 'tokens.json'
  if (codeTarget.value === 'ci') return 'Terminal'
  return 'index.html'
})
const lines = computed(() => code.value.split('\n'))

type Part = { text: string; kind: 'comment' | 'name' | 'value' | 'plain' }
const PART =
  /(\/\*.*?\*\/|\/\/.*$|<!--.*?-->)|(--[\w-]+|\$[\w-]+)|(#[\da-f]{3,8}\b|"[^"]*"|'[^']*')/gi
function parts(line: string): Part[] {
  const out: Part[] = []
  let last = 0
  for (const match of line.matchAll(PART)) {
    const at = match.index ?? 0
    if (at > last) out.push({ text: line.slice(last, at), kind: 'plain' })
    let kind: Part['kind'] = 'value'
    if (match[1]) kind = 'comment'
    else if (match[2]) kind = 'name'
    out.push({ text: match[0], kind })
    last = at + match[0].length
  }
  if (last < line.length) out.push({ text: line.slice(last), kind: 'plain' })
  return out
}
const COLORS: Record<Part['kind'], string> = {
  comment: 'text-white/40',
  name: 'text-[#7cc4fa]',
  value: 'text-[#f5c26b]',
  plain: 'text-white/85'
}

const { copy, copied } = useClipboard({ legacy: true })
const saver = useTemplateRef<HTMLAnchorElement>('saver')
function download() {
  const link = saver.value
  if (!link) return
  const url = URL.createObjectURL(new Blob([code.value], { type: 'text/plain' }))
  link.href = url
  link.download =
    codeTarget.value === 'artboards' || codeTarget.value === 'ci' ? 'tokens.css' : fileName.value
  link.click()
  URL.revokeObjectURL(url)
}
function downloadBuilt() {
  const store = systemTokens.value
  const link = saver.value
  if (!store || !link) return
  const url = URL.createObjectURL(new Blob([exportCode(store, 'css', '')], { type: 'text/css' }))
  link.href = url
  link.download = 'tokens.css'
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="flex flex-col gap-5 px-6 py-5">
    <a ref="saver" class="hidden" aria-hidden="true" />
    <ol
      class="flex max-w-[44rem] list-decimal flex-col gap-1.5 ps-4 text-[0.6875rem] leading-4 text-white/80 marker:text-white/40"
    >
      <li v-for="step in steps" :key="step">{{ step }}</li>
    </ol>

    <div v-if="codeTarget === 'studio'" class="flex flex-wrap items-center gap-2">
      <button type="button" :class="[BUTTON, 'bg-white/[0.06]']" @click="download">
        Export tokens.json
      </button>
      <SystemImport />
    </div>

    <section
      class="flex min-h-0 flex-col overflow-hidden rounded-[0.5rem] border border-[#444] bg-[#1e1e1e]"
      :aria-label="fileName"
    >
      <header class="flex h-10 shrink-0 items-center gap-2 border-b border-[#444] ps-3 pe-2">
        <span class="font-mono text-[0.6875rem] text-white/85">{{ fileName }}</span>
        <span class="text-[0.6875rem] text-white/40 tabular-nums">{{ lines.length }} lines</span>
        <label v-if="format || codeTarget === 'ci'" class="ms-auto flex items-center gap-1.5">
          <span class="text-[0.6875rem] text-white/50">Prefix</span>
          <input
            v-model="prefix"
            :class="[CELL, 'w-20 bg-[#2c2c2c] font-mono']"
            placeholder="none"
            spellcheck="false"
            @keydown.stop
          />
        </label>
        <span v-else class="ms-auto" />
        <button
          v-if="codeTarget === 'artboards'"
          type="button"
          :class="BUTTON"
          @click="downloadBuilt"
        >
          Download tokens.css
        </button>
        <button v-else-if="codeTarget !== 'ci'" type="button" :class="BUTTON" @click="download">
          Download
        </button>
        <button type="button" :class="BUTTON" @click="copy(code)">
          {{ copied ? 'Copied' : 'Copy' }}
        </button>
      </header>
      <div class="max-h-[34rem] overflow-auto py-2">
        <pre
          class="grid grid-cols-[auto_minmax(0,1fr)] font-mono text-[0.6875rem] leading-[1.125rem]"
        ><template v-for="(line, index) in lines" :key="index"><span class="ps-3 pe-4 text-end text-white/25 tabular-nums select-none">{{ index + 1 }}</span><code class="pe-4 whitespace-pre"><span v-for="(part, at) in parts(line)" :key="at" :class="COLORS[part.kind]">{{ part.text }}</span></code></template></pre>
      </div>
    </section>
  </div>
</template>
