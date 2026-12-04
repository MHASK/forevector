import { afterEach, describe, expect, test } from 'bun:test'

import { effectScope } from 'vue'

import {
  chosenGoogleImageModel,
  chosenImageProviderID
} from '@/app/forevector/images/generate/preferences'
import { useImageGenerationSettings } from '@/app/forevector/images/generate/settings'

const configured = async () => 'configured' as const
const noSharedKey = { status: async () => 'missing' as const, set: async () => undefined }

async function settle() {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

function withForm(run: (form: ReturnType<typeof useImageGenerationSettings>) => Promise<void>) {
  const scope = effectScope()
  const form = scope.run(() => useImageGenerationSettings(configured, noSharedKey))
  if (!form) throw new Error('Missing scope')
  return run(form).finally(() => scope.stop())
}

afterEach(() => {
  chosenImageProviderID.value = null
  chosenGoogleImageModel.value = 'gemini-2.5-flash-image'
})

describe('Google’s image model', () => {
  test('is Gemini 2.5 Flash Image until the person picks Imagen 4', () => {
    expect(chosenGoogleImageModel.value).toBe('gemini-2.5-flash-image')
    chosenGoogleImageModel.value = 'imagen-4.0-generate-001'
    expect(chosenGoogleImageModel.value).toBe('imagen-4.0-generate-001')
  })

  test('Settings saves the model with Google, and a model change alone is an edit', async () => {
    chosenImageProviderID.value = 'google'
    await withForm(async (form) => {
      await settle()
      expect(form.googleModel.value).toBe('gemini-2.5-flash-image')
      expect(form.dirty.value).toBe(false)
      form.googleModel.value = 'imagen-4.0-generate-001'
      expect(form.dirty.value).toBe(true)
      expect(await form.save()).toBe(true)
    })
    expect(chosenGoogleImageModel.value).toBe('imagen-4.0-generate-001')
  })

  test('saving another service leaves Google’s model as it was', async () => {
    chosenImageProviderID.value = 'google'
    await withForm(async (form) => {
      await settle()
      form.googleModel.value = 'imagen-4.0-generate-001'
      form.providerID.value = 'openai'
      expect(form.dirty.value).toBe(true)
      expect(await form.save()).toBe(true)
    })
    expect(chosenImageProviderID.value).toBe('openai')
    expect(chosenGoogleImageModel.value).toBe('gemini-2.5-flash-image')
  })
})
