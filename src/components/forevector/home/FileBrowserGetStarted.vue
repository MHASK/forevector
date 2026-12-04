<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core'
import { computed, type Component } from 'vue'
import { useRouter } from 'vue-router'
import IconFrame from '~icons/lucide/frame'
import IconPenTool from '~icons/lucide/pen-tool'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { OFFERED_TEMPLATES, openTemplate, type StarterTemplate } from '@/app/forevector/templates'
import IconButton from '@/components/ui/button/IconButton.vue'

import { fileBrowser } from './ui'

/**
 * Forevector: a strip above Recents' tabs where Figma recommends files from its community: the
 * tour, and the sample canvas while canvases are offered, until it is dismissed, which is
 * remembered.
 */
const dismissed = useLocalStorage('forevector:home-get-started-dismissed', false)
const files = useMessages('files')
const common = useMessages('common')
const ui = fileBrowser()
const router = useRouter()

type StarterItem = { id: StarterTemplate; icon: Component; name: string; detail: string }
const items = computed(() => {
  const all: StarterItem[] = [
    {
      id: 'tour',
      icon: IconPenTool,
      name: files.value.getStartedTour,
      detail: files.value.getStartedTourDetail
    },
    {
      id: 'sample',
      icon: IconFrame,
      name: files.value.getStartedSample,
      detail: files.value.getStartedSampleDetail
    }
  ]
  return all.filter((item) => OFFERED_TEMPLATES.includes(item.id))
})
</script>

<template>
  <section v-if="!dismissed" :class="ui.starter()" data-test-id="home-get-started">
    <div :class="ui.starterHead()">
      <h2 :class="ui.starterTitle()">{{ files.getStarted }}</h2>
      <IconButton :label="common.dismiss" size="xs" :class="ui.tool()" @click="dismissed = true">
        <icon-lucide-x class="size-3.5" />
      </IconButton>
    </div>
    <div :class="ui.starterItems()">
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        :class="ui.starterItem()"
        v-test-id="`home-get-started-${item.id}`"
        @click="openTemplate(item.id, item.name, router)"
      >
        <span :class="ui.starterMark()"
          ><component :is="item.icon" :class="ui.starterIcon()"
        /></span>
        <span :class="ui.starterBody()">
          <span :class="ui.starterName()">{{ item.name }}</span>
          <span :class="ui.starterDetail()">{{ item.detail }}</span>
        </span>
      </button>
    </div>
  </section>
</template>
