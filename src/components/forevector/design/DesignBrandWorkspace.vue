<script setup lang="ts">
/**
 * Brand's Variables and Styles pages, full size over the canvas while the Brand pane shows them,
 * as the canvas's design system workspace covers its artboards and Figma's variables view takes
 * the canvas's place. Variables is the editor's own variables table (TokensPanel, as the Variables
 * dialog shows it); Styles lists the file's local styles as the right panel does.
 */
import { useFileDialog } from '@vueuse/core'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { createTokenCopy } from '@/app/editor/tokens/copy'
import {
  DESIGN_TOKEN_FILE_ACCEPT,
  exportDesignTokenArchive
} from '@/app/editor/tokens/design-tokens'
import { importTokenFiles } from '@/app/editor/tokens/dialog'
import { fvMessages } from '@/app/forevector/messages'
import { useLocalStyles } from '@/app/forevector/styles'
import { brandCoversCanvas, brandPage } from '@/app/forevector/workspace'
import { notificationMessages } from '@/app/i18n/notifications'
import { toast } from '@/app/shell/ui'
import EmptyState from '@/components/forevector/character/EmptyState.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import TokensPanel from '@/components/variables/TokensPanel.vue'

import DesignPaneHeader from './DesignPaneHeader.vue'
import DesignStylesList from './DesignStylesList.vue'

const store = useEditorStore()
const variables = useMessages('variables/panel')
const panels = useMessages('panels')
const copyTokens = createTokenCopy(store)
const styles = useLocalStyles()

// Token files go through the Variables dialog's import, which previews what they would change.
const tokenFiles = useFileDialog({ accept: DESIGN_TOKEN_FILE_ACCEPT, multiple: true, reset: true })
tokenFiles.onChange((files) => {
  if (files?.length) importTokenFiles(store, [...files])
})

function exportTokens() {
  exportDesignTokenArchive(store).catch((error: unknown) => {
    toast.error(notificationMessages.get().operationFailed({ error: errorMessage(error) }))
  })
}
</script>

<template>
  <!-- In the measured panel look, as the pane beside it (`data-fv-chrome`, theme/forevector/chrome.css). -->
  <section
    v-if="brandCoversCanvas"
    data-fv-chrome
    data-test-id="fv-brand-workspace"
    :aria-label="fvMessages.system.pages[brandPage]"
    class="absolute inset-0 z-30 flex flex-col bg-panel text-surface"
  >
    <TokensPanel v-if="brandPage === 'variables'" @copy="copyTokens" @export="exportTokens">
      <template #actions>
        <IconButton
          :label="variables.importDesignTokens"
          data-test-id="fv-brand-import-tokens"
          @click="tokenFiles.open()"
        >
          <icon-lucide-file-input class="size-3.5" />
        </IconButton>
      </template>
    </TokensPanel>
    <template v-else>
      <DesignPaneHeader :heading="fvMessages.system.pages.styles" />
      <div class="min-h-0 flex-1 overflow-y-auto border-t border-border pb-4">
        <div class="mx-auto w-full max-w-[47.5rem]">
          <DesignStylesList v-if="styles.length > 0" :groups="styles" />
          <!-- A swatch fan and a type specimen: the two things a brand kit starts with. -->
          <div v-else class="pt-[10vh]">
            <EmptyState :heading="panels.brandNoStyles" :detail="panels.brandNoStylesHint">
            </EmptyState>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>
