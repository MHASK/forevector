import { describe, expect, test } from 'bun:test'

import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

import { createMemoryWorkStore } from '@/app/forevector/work/memory'
import { provideWorkStore, setWorkStore, useWorkStore } from '@/app/forevector/work/use'

describe('the work store', () => {
  test('is the one installed for the app, outside any component', () => {
    const installed = createMemoryWorkStore()
    setWorkStore(installed)
    expect(useWorkStore()).toBe(installed)
  })

  test('is the one a parent provides, inside its subtree', async () => {
    const app = createMemoryWorkStore()
    const provided = createMemoryWorkStore()
    setWorkStore(app)
    let seen: unknown = null
    const Child = defineComponent({
      setup() {
        seen = useWorkStore()
        return () => null
      }
    })
    const Parent = defineComponent({
      setup() {
        provideWorkStore(provided)
        return () => h(Child)
      }
    })
    await renderToString(createSSRApp(Parent))
    expect(seen).toBe(provided)
  })
})
