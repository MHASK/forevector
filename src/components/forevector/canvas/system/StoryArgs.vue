<script setup lang="ts">
/**
 * The component's details as Storybook's args table: Name, Description, Default and Control
 * columns, one row per field (its name, what it is for, where its code lives, the state shown and
 * its list of states). Controls save as they change. Framed, as on the Docs page, or flat, as in
 * the addons panel.
 */
import {
  editComponent,
  renameComponent,
  setStates
} from '@/app/forevector/canvas/brand/component-view'
import { type ComponentEntry } from '@/app/forevector/canvas/brand/stories'

import { SB_INPUT } from './story-ui'
import { inputValue } from './ui'

const {
  entry,
  state,
  framed = false
} = defineProps<{ entry: ComponentEntry; state: string; framed?: boolean }>()
const emit = defineEmits<{ pick: [state: string] }>()

const chip =
  'inline-block rounded-[0.1875rem] border border-white/10 bg-white/[0.05] px-1 font-mono text-[0.6875rem] leading-4 text-[#C9CCCF]'
const head = 'py-2.5 text-start text-[0.8125rem] font-bold text-[#95999D]'
const cell =
  'border-t border-white/10 bg-[#222325] py-2.5 align-top text-[0.8125rem] text-[#C9CCCF]'
</script>

<template>
  <table
    class="w-full border-separate border-spacing-0"
    :class="
      framed &&
      '[&_tbody_td:first-child]:border-s [&_tbody_td:last-child]:border-e [&_tbody_tr:first-child_td:first-child]:rounded-ss-[0.25rem] [&_tbody_tr:first-child_td:last-child]:rounded-se-[0.25rem] [&_tbody_tr:last-child_td]:border-b [&_tbody_tr:last-child_td:first-child]:rounded-es-[0.25rem] [&_tbody_tr:last-child_td:last-child]:rounded-ee-[0.25rem] [&_tbody_td]:border-white/10'
    "
  >
    <colgroup>
      <col class="w-[25%]" />
      <col class="w-[35%]" />
      <col class="w-[15%]" />
      <col class="w-[25%]" />
    </colgroup>
    <thead>
      <tr>
        <th :class="[head, 'ps-5']">Name</th>
        <th :class="[head, 'ps-[0.9375rem]']">Description</th>
        <th :class="[head, 'ps-[0.9375rem]']">Default</th>
        <th :class="[head, 'ps-[0.9375rem] pe-5']">Control</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td :class="[cell, 'ps-5 font-bold']">name</td>
        <td :class="[cell, 'ps-[0.9375rem]']">
          <p>What the component is called, in code and by agents</p>
          <span :class="[chip, 'mt-1']">string</span>
        </td>
        <td :class="[cell, 'ps-[0.9375rem]']">-</td>
        <td :class="[cell, 'ps-[0.9375rem] pe-5']">
          <input
            :class="SB_INPUT"
            :value="entry.name"
            aria-label="name"
            @keydown.stop
            @change="renameComponent(entry, inputValue($event))"
          />
        </td>
      </tr>
      <tr>
        <td :class="[cell, 'ps-5 font-bold']">description</td>
        <td :class="[cell, 'ps-[0.9375rem]']">
          <p>What it is for and when to use it</p>
          <span :class="[chip, 'mt-1']">string</span>
        </td>
        <td :class="[cell, 'ps-[0.9375rem]']">-</td>
        <td :class="[cell, 'ps-[0.9375rem] pe-5']">
          <textarea
            :class="[SB_INPUT, 'block h-auto min-h-8 resize-y py-1.5 leading-5']"
            rows="2"
            :value="entry.description"
            placeholder="Edit string..."
            aria-label="description"
            @keydown.stop
            @change="editComponent(entry, (mine) => (mine.description = inputValue($event)))"
          />
        </td>
      </tr>
      <tr>
        <td :class="[cell, 'ps-5 font-bold']">code</td>
        <td :class="[cell, 'ps-[0.9375rem]']">
          <p>Where it lives in code</p>
          <span :class="[chip, 'mt-1']">string</span>
        </td>
        <td :class="[cell, 'ps-[0.9375rem]']">-</td>
        <td :class="[cell, 'ps-[0.9375rem] pe-5']">
          <input
            :class="[SB_INPUT, 'font-mono']"
            :value="entry.code"
            placeholder="src/components/Button.tsx"
            spellcheck="false"
            aria-label="code"
            @keydown.stop
            @change="editComponent(entry, (mine) => (mine.code = inputValue($event)))"
          />
        </td>
      </tr>
      <tr>
        <td :class="[cell, 'ps-5 font-bold']">state</td>
        <td :class="[cell, 'ps-[0.9375rem]']">
          <p>The state shown</p>
          <span class="mt-1 flex flex-wrap gap-1">
            <span v-for="story in entry.stories" :key="story.state" :class="chip">
              "{{ story.state }}"
            </span>
          </span>
        </td>
        <td :class="[cell, 'ps-[0.9375rem]']">
          <span v-if="entry.stories[0]" :class="chip">'{{ entry.stories[0].state }}'</span>
        </td>
        <td :class="[cell, 'ps-[0.9375rem] pe-5']">
          <div class="flex flex-col gap-1" role="radiogroup" aria-label="state">
            <label
              v-for="story in entry.stories"
              :key="story.state"
              class="flex h-5 items-center gap-2"
            >
              <input
                type="radio"
                class="accent-[#479DFF]"
                :name="`state-${entry.name}`"
                :checked="story.state === state"
                @change="emit('pick', story.state)"
              />
              {{ story.state }}
            </label>
          </div>
        </td>
      </tr>
      <tr>
        <td :class="[cell, 'ps-5 font-bold']">states</td>
        <td :class="[cell, 'ps-[0.9375rem]']">
          <p>Every state it has, each a story in the list; separate them with commas</p>
          <span :class="[chip, 'mt-1']">string[]</span>
        </td>
        <td :class="[cell, 'ps-[0.9375rem]']">-</td>
        <td :class="[cell, 'ps-[0.9375rem] pe-5']">
          <input
            :class="SB_INPUT"
            :value="entry.stories.map((story) => story.state).join(', ')"
            aria-label="states"
            @keydown.stop
            @change="setStates(entry, inputValue($event))"
          />
        </td>
      </tr>
    </tbody>
  </table>
</template>
