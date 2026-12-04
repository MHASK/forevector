<script setup lang="ts">
import { nextTick } from 'vue'

const { show, focusTo } = defineProps<{ show: boolean; focusTo?: string }>()

const motion =
  'transition-[grid-template-rows,opacity,margin-top] duration-120 ease-out motion-reduce:transition-none [&>*]:overflow-hidden'
const hidden = '-mt-2! grid-rows-[0fr]! opacity-0!'

function keepFocus(el: Element) {
  if (!el.contains(document.activeElement)) return
  const scope = el.parentElement?.closest('section')
  if (!scope) return
  const buttons = [...scope.querySelectorAll<HTMLElement>('button:not([disabled])')].filter(
    (button) => !el.contains(button)
  )
  const before = buttons.filter(
    (button) => button.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING
  )
  ;(before.at(-1) ?? buttons.at(0))?.focus({ preventScroll: true })
  if (!focusTo) return
  void nextTick(() =>
    [...scope.querySelectorAll<HTMLElement>(focusTo)]
      .find((target) => !el.contains(target))
      ?.focus({ preventScroll: true })
  )
}
</script>

<template>
  <!-- Forevector: a panel row that comes and goes with the layer's state. It opens and closes its
  height, its opacity and the 8px gap above it over 120ms, so the rows under it slide rather than
  jump, and it does not move at all under reduced motion. A row that leaves while it holds focus
  hands the focus to the control that replaces it (`focusTo`), else to the nearest button before it
  in the section, so the keyboard stays in the panel. -->
  <Transition
    :enter-active-class="motion"
    :leave-active-class="motion"
    :enter-from-class="hidden"
    :leave-to-class="hidden"
    @before-leave="keepFocus"
  >
    <div v-if="show" class="grid min-w-0 grid-rows-[1fr]" data-slot="panel-reveal">
      <div class="flex min-h-0 min-w-0 flex-col gap-2">
        <slot />
      </div>
    </div>
  </Transition>
</template>
