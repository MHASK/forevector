<script setup lang="ts">
import { DialogClose } from 'reka-ui'

import { useMessages } from '@open-pencil/vue/i18n'

import AppButton from '@/components/ui/button/AppButton.vue'

/**
 * A dialog's Cancel button: it closes the dialog through its `open` model, says Cancel unless the
 * default slot names it otherwise, and takes AppButton's props such as `size` and `disabled`.
 * Forevector: a ghost button, as Cancel is in the footers of Aura dialogs, unless a caller asks
 * for another variant.
 */
defineOptions({ inheritAttrs: false })
const common = useMessages('common')
</script>

<template>
  <DialogClose as-child>
    <AppButton variant="ghost" v-bind="$attrs"
      ><slot>{{ common.cancel }}</slot></AppButton
    >
  </DialogClose>
</template>
