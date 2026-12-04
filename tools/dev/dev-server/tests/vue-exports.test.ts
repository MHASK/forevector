import { describe, expect, test } from 'bun:test'

import { defaultExportCount, parseArguments } from '../src/vue-exports'

describe('served Vue files', () => {
  test('a script setup compiled without the dev name beside the plugin export counts twice', () => {
    const stale = [
      'export default /*@__PURE__*/ _defineComponent({ __name: "Panel" })',
      '_sfc_main.__hmrId = "0ff439e0";',
      'export default /*#__PURE__*/ _export_sfc(_sfc_main, [["render", _sfc_render]])'
    ].join('\n')
    expect(defaultExportCount(stale)).toBe(2)
    expect(
      defaultExportCount(
        'const _sfc_main = _defineComponent({})\nexport default _export_sfc(_sfc_main, [])'
      )
    ).toBe(1)
    // Only statements count, not the words inside a string or comment.
    expect(defaultExportCount('const text = "export default"\n// export default x')).toBe(0)
  })

  test('reads the server, the window of changes, and named files', () => {
    expect(parseArguments([])).toEqual({ url: 'http://localhost:1440', hours: 6, files: [] })
    expect(
      parseArguments(['--url', 'http://localhost:1460', '--hours', '1', 'src/App.vue'])
    ).toEqual({ url: 'http://localhost:1460', hours: 1, files: ['src/App.vue'] })
    expect(parseArguments(['--all']).hours).toBeNull()
  })
})
