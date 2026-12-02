<script setup lang="ts">
/**
 * A component's Docs page, as Storybook's autodocs: its name and description, the primary story
 * framed with its code a click away, the args table, then every story under its own heading.
 */
import { computed, shallowRef } from 'vue'

import { type ComponentEntry } from '@/app/forevector/canvas/brand/stories'
import { fvMessages } from '@/app/forevector/messages'

import StoryArgs from './StoryArgs.vue'
import StoryBlock from './StoryBlock.vue'

const { entry } = defineProps<{ entry: ComponentEntry }>()
const t = fvMessages.system.story

/** The primary story: the one picked in the table's state control, else the first drawn. */
const picked = shallowRef('')
const primary = computed(
  () =>
    entry.stories.find((story) => story.state === picked.value) ??
    entry.stories.find((story) => story.board) ??
    entry.stories[0]
)
</script>

<template>
  <div class="h-full overflow-auto bg-[#1B1C1D] text-[#C9CCCF]">
    <article class="mx-auto max-w-[62.5rem] px-5 pt-16 pb-16">
      <h1 class="mb-4 text-[2rem] leading-9 font-bold">{{ entry.name }}</h1>
      <p v-if="entry.description" class="mb-4 text-[0.875rem] leading-6">
        {{ entry.description }}
      </p>
      <p v-if="entry.code" class="mb-4 font-mono text-[0.75rem] text-[#95999D]">
        {{ entry.code }}
      </p>
      <StoryBlock
        v-if="primary"
        :key="primary.state"
        class="mt-[1.5625rem] mb-10"
        :entry="entry"
        :story="primary"
      />
      <StoryArgs framed :entry="entry" :state="primary?.state ?? ''" @pick="picked = $event" />

      <h2 class="mt-14 mb-2 border-b border-white/10 pb-1 text-[1.5rem] leading-8 font-normal">
        {{ t.stories }}
      </h2>
      <section v-for="story in entry.stories" :key="story.state" class="mt-6">
        <h3 class="mb-2 text-[1.25rem] leading-7 font-bold">{{ story.state }}</h3>
        <StoryBlock :entry="entry" :story="story" />
      </section>
    </article>
  </div>
</template>
