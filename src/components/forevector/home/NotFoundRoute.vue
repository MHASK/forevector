<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { useRouter } from 'vue-router'

import { useMessages } from '@open-pencil/vue/i18n'

import { notFoundTheme } from '@/theme/forevector/not-found'

import NotFoundPage from './NotFoundPage.vue'

const router = useRouter()
const files = useMessages('files')
const ui = tv(notFoundTheme)()
</script>

<template>
  <main :class="ui.window()">
    <NotFoundPage :detail="files.lostPageDetail" @home="router.replace('/')" />
  </main>
</template>
