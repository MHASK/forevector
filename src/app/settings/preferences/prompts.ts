import { toRaw } from 'vue'

import { appPreferences, type PromptPreferences } from './store'

export function updatePromptPreferences(changes: Partial<PromptPreferences>): void {
  // Raw, so the stored value holds plain objects rather than reactive views of them.
  const current = toRaw(appPreferences.value)
  appPreferences.value = {
    ...current,
    prompts: { ...current.prompts, design: { ...current.prompts.design }, ...changes }
  }
}
