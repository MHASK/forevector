<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useDateFormat } from '@/app/i18n/date'
import Tip from '@/components/ui/overlay/Tip.vue'

defineOptions({ inheritAttrs: false })

const { at } = defineProps<{ at: string }>()

const dates = useDateFormat()
const text = useMessages('comments/panel')
const label = computed(() => dates.relativeLong(at, text.value.justNow))
const exact = computed(() => dates.format(at, 'dateTime'))
</script>

<template>
  <!-- Forevector: a comment's time as Paper writes it, "just now", "6 minutes ago", with the
       exact date and time in a tooltip and for screen readers. -->
  <Tip :label="exact" as-child>
    <time v-bind="$attrs" :datetime="at"
      >{{ label }}<span class="sr-only">, {{ exact }}</span></time
    >
  </Tip>
</template>
