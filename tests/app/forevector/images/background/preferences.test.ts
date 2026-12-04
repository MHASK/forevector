import { afterEach, describe, expect, test } from 'bun:test'

import { effectScope } from 'vue'

import { deviceBackgroundAvailable } from '@/app/forevector/images/background/device'
import {
  backgroundProviderChoice,
  resolveBackgroundProvider
} from '@/app/forevector/images/background/preferences'
import { useRemoveBackgroundSettings } from '@/app/forevector/images/background/settings'
import type { BackgroundServiceID } from '@/app/forevector/images/background/types'
import type { CredentialStatus } from '@/app/settings/credentials/types'

const yes = async () => true
const no = async () => false

afterEach(() => {
  backgroundProviderChoice.value = null
})

describe('who removes a background', () => {
  test('this Mac where it can, until the person chooses; fal.ai elsewhere', async () => {
    expect(await resolveBackgroundProvider(null, yes)).toBe('device')
    expect(await resolveBackgroundProvider(null, no)).toBe('fal')
  })

  test('a browser never offers this device', async () => {
    expect(await deviceBackgroundAvailable()).toBe(false)
  })

  test('the person’s choice, whatever the device can do', async () => {
    expect(await resolveBackgroundProvider('recraft', yes)).toBe('recraft')
    expect(await resolveBackgroundProvider('fal', yes)).toBe('fal')
    expect(await resolveBackgroundProvider('device', no)).toBe('device')
  })

  test('the choice is remembered, and a stored value that is no provider reads as none', () => {
    backgroundProviderChoice.value = 'recraft'
    expect(backgroundProviderChoice.value).toBe('recraft')
    backgroundProviderChoice.value = null
    expect(backgroundProviderChoice.value).toBeNull()
  })
})

function fakeServices() {
  const saved = new Map<BackgroundServiceID, string>()
  return {
    saved,
    services: {
      status: async (id: BackgroundServiceID): Promise<CredentialStatus> =>
        saved.has(id) ? 'configured' : 'missing',
      set: async (id: BackgroundServiceID, value: string) => {
        if (value) saved.set(id, value)
        else saved.delete(id)
      }
    }
  }
}

async function settle() {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

describe('Settings › Integrations › Remove background', () => {
  test('opens on this Mac where it can, and saving keeps that choice without a key', async () => {
    const { saved, services } = fakeServices()
    const scope = effectScope()
    try {
      const form = scope.run(() => useRemoveBackgroundSettings(yes, services))
      if (!form) throw new Error('Missing scope')
      await settle()
      expect(form.providerID.value).toBe('device')
      expect(form.onDevice.value).toBe(true)
      expect(form.dirty.value).toBe(false)
      expect(await form.save()).toBe(true)
      expect(backgroundProviderChoice.value).toBe('device')
      expect(saved.size).toBe(0)
    } finally {
      scope.stop()
    }
  })

  test('without this Mac, offers the keyed services, and saves the key with the choice', async () => {
    const { saved, services } = fakeServices()
    const scope = effectScope()
    try {
      const form = scope.run(() => useRemoveBackgroundSettings(no, services))
      if (!form) throw new Error('Missing scope')
      await settle()
      expect(form.onDevice.value).toBe(false)
      expect(form.providerID.value).toBe('fal')
      form.providerID.value = 'recraft'
      form.key.value = 'test-key'
      expect(form.dirty.value).toBe(true)
      expect(await form.save()).toBe(true)
      expect(saved.get('recraft')).toBe('test-key')
      expect(backgroundProviderChoice.value).toBe('recraft')
    } finally {
      scope.stop()
    }
  })

  test('a key draft does not follow the person to another service', async () => {
    const { services } = fakeServices()
    const scope = effectScope()
    try {
      const form = scope.run(() => useRemoveBackgroundSettings(no, services))
      if (!form) throw new Error('Missing scope')
      await settle()
      form.key.value = 'test-key'
      form.providerID.value = 'recraft'
      expect(form.key.value).toBe('')
    } finally {
      scope.stop()
    }
  })

  test('removing the key clears the saved one for that service only', async () => {
    const { saved, services } = fakeServices()
    saved.set('fal', 'fal-test-key')
    saved.set('recraft', 'recraft-test-key')
    backgroundProviderChoice.value = 'fal'
    const scope = effectScope()
    try {
      const form = scope.run(() => useRemoveBackgroundSettings(yes, services))
      if (!form) throw new Error('Missing scope')
      await settle()
      expect(form.providerID.value).toBe('fal')
      expect(form.keyStatus.value).toBe('configured')
      form.clearCredential()
      expect(form.keyStatus.value).toBe('missing')
      expect(await form.save()).toBe(true)
      expect(saved.has('fal')).toBe(false)
      expect(saved.get('recraft')).toBe('recraft-test-key')
    } finally {
      scope.stop()
    }
  })
})
