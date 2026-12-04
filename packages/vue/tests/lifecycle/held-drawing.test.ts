import { expect, test } from 'bun:test'

import { defineComponent, h, KeepAlive, nextTick, ref, type Ref } from 'vue'

import { createTestRenderer, hostNode } from '@open-pencil/test-support/vue/renderer'

import { provideRetainedActivity } from '#vue/lifecycle/retention/context'
import { createRetainedScopePlugin } from '#vue/lifecycle/retention/plugin'
import { useRetainedPopup } from '#vue/lifecycle/retention/popup'

async function flushRetention() {
  await nextTick()
  await nextTick()
}

function mountRetained(active: Ref<boolean>, panel: ReturnType<typeof defineComponent>) {
  const root = hostNode()
  const app = createTestRenderer()
    .createApp({
      setup() {
        provideRetainedActivity(active)
        return () => h(KeepAlive, { max: 1 }, { default: () => (active.value ? h(panel) : null) })
      }
    })
    .use(createRetainedScopePlugin())
  app.mount(root)
  return { app, root }
}

test('a section keeps what it drew through the change that puts its panel away', async () => {
  const active = ref(true)
  const node = ref<string | null>('Text 1')
  const drawn: string[] = []
  const Section = defineComponent({
    setup: () => () => {
      drawn.push(node.value ?? 'none')
      return h('span', node.value ?? 'none')
    }
  })
  const Panel = defineComponent({ setup: () => () => h('div', [h(Section)]) })
  const { app, root } = mountRetained(active, Panel)
  try {
    // An emptied selection puts the panel away in the same change that empties the section.
    node.value = null
    active.value = false
    await flushRetention()
    expect(drawn).toEqual(['Text 1'])

    node.value = 'Text 2'
    active.value = true
    await flushRetention()
    expect(drawn).toEqual(['Text 1', 'Text 2'])
    expect(root.children[0]?.children[0]?.text).toBe('Text 2')
  } finally {
    app.unmount()
  }
})

test('a section held while put away draws as it stands once back, though nothing changed since', async () => {
  const active = ref(true)
  const value = ref(1)
  const Section = defineComponent({ setup: () => () => h('span', String(value.value)) })
  const Panel = defineComponent({ setup: () => () => h('div', [h(Section)]) })
  const { app, root } = mountRetained(active, Panel)
  try {
    value.value = 2
    active.value = false
    await flushRetention()
    active.value = true
    await flushRetention()
    expect(root.children[0]?.children[0]?.text).toBe('2')
  } finally {
    app.unmount()
  }
})

test('a popup and what it holds still draw while their panel is put away, so it closes', async () => {
  const active = ref(true)
  const open = ref(false)
  let menuShows = ''
  const Menu = defineComponent({
    props: { open: Boolean },
    setup: (props) => () => {
      menuShows = props.open ? 'open' : 'closed'
      return h('span', menuShows)
    }
  })
  const Field = defineComponent({
    setup() {
      useRetainedPopup(open)
      return () => h('div', [h(Menu, { open: open.value })])
    }
  })
  const Panel = defineComponent({ setup: () => () => h('div', [h(Field)]) })
  const { app } = mountRetained(active, Panel)
  try {
    open.value = true
    await flushRetention()
    expect(menuShows).toBe('open')
    active.value = false
    await flushRetention()
    expect(open.value).toBe(false)
    expect(menuShows).toBe('closed')
  } finally {
    app.unmount()
  }
})
