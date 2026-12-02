import { type Directive } from 'vue'

/** `v-select-on-mount`: a rename field that appears with its text selected, ready to type over. */
export const vSelectOnMount: Directive<HTMLInputElement> = {
  mounted: (input) => {
    input.focus()
    input.select()
  }
}
