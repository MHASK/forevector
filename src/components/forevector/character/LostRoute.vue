<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { useRouter } from 'vue-router'

import { useMessages } from '@open-pencil/vue/i18n'

import { lostTheme } from '@/theme/forevector/moments'

import LostPage from './LostPage.vue'

/** Forevector: an address the app has no page for fills the window with the lost page. */
const router = useRouter()
const files = useMessages('files')
const ui = tv(lostTheme)()
</script>

<template>
  <main :class="ui.window()">
    <LostPage :detail="files.lostPageDetail" @home="router.replace('/')" />
  </main>
</template>
