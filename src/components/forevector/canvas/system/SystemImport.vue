<script setup lang="ts">
/**
 * Brings in tokens from Tokens Studio (or any W3C design tokens JSON): one file with every set as
 * a top-level key, or a set's files picked together with $themes.json and $metadata.json. Sets
 * with a name already here are replaced; the rest are added.
 */
import { shallowRef, useTemplateRef } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import { editTokens } from '@/app/forevector/canvas/brand/token/store'
import {
  storeFromFiles,
  storeFromSingleFile,
  type TokenStore
} from '@/app/forevector/canvas/brand/token/tokens'

import { BUTTON } from './ui'

const picker = useTemplateRef<HTMLInputElement>('picker')
const note = shallowRef('')

async function read(files: File[]): Promise<TokenStore> {
  const parsed = await Promise.all(
    files.map(async (file) => ({
      name: file.name.replace(/\.json$/i, ''),
      data: JSON.parse(await file.text()) as unknown
    }))
  )
  if (parsed.length === 1) return storeFromSingleFile(parsed[0].data)
  const sets: Record<string, unknown> = {}
  let themes: unknown = null
  let metadata: unknown = null
  for (const { name, data } of parsed) {
    if (name === '$themes') themes = data
    else if (name === '$metadata') metadata = data
    else sets[name] = data
  }
  return storeFromFiles(sets, themes, metadata)
}

async function picked(event: Event) {
  const input = event.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  if (files.length === 0) return
  try {
    const incoming = await read(files)
    const count = incoming.sets.reduce((sum, set) => sum + set.tokens.length, 0)
    editTokens((store) => {
      for (const set of incoming.sets) {
        const at = store.sets.findIndex((each) => each.name === set.name && !each.layer)
        if (at === -1) store.sets.push(set)
        else store.sets[at] = set
      }
      if (incoming.themes.length > 0) store.themes = incoming.themes
    })
    note.value = `Imported ${count} variables in ${incoming.sets.length} sets.`
  } catch (error) {
    note.value = `Could not read that file: ${errorMessage(error)}`
  }
}
</script>

<template>
  <button type="button" :class="[BUTTON, 'bg-white/[0.06]']" @click="picker?.click()">
    <icon-lucide-file-input class="size-3.5" />
    Import Tokens Studio JSON
  </button>
  <input
    ref="picker"
    type="file"
    accept=".json,application/json"
    multiple
    class="hidden"
    @change="picked"
  />
  <span v-if="note" class="text-[0.6875rem] text-white/50">{{ note }}</span>
</template>
