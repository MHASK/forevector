import fsd from '@feature-sliced/steiger-plugin'
import { defineConfig } from 'steiger'

import { onnichArchitecturePlugin } from './tools/checks/architecture/src/steiger-rules/index.ts'

// Onnich is not laid out as canonical Feature-Sliced Design layers.
// Keep Steiger focused on project-specific architecture boundaries instead of
// enabling fsd.configs.recommended, which treats src/ and packages/ as FSD layer typos.
export default defineConfig([
  fsd.plugin,
  onnichArchitecturePlugin,
  {
    ignores: [
      '.claude/**',
      // Generated, such as the sources tools/generate/kits installs.
      '.cache/**',
      'node_modules/**',
      'dist/**',
      'desktop/**',
      'public/**',
      'scratch/**',
      'demo-recordings/**'
    ]
  },
  {
    rules: {
      'onnich/prefer-domain-folders-over-filename-prefixes': 'error',
      'onnich/strict-test-file-placement': 'error',
      'onnich/no-unit-assertions-in-e2e': 'error',
      'onnich/no-e2e-imports-in-unit-tests': 'error',
      'onnich/no-root-markdown-clutter': 'error',
      'onnich/no-prototype-or-generated-imports': 'error',
      'onnich/no-property-panel-imports-in-canvas': 'error',
      'onnich/no-app-imports-in-workspace-packages': 'error',
      'onnich/no-package-internals-in-app': 'error',
      'onnich/no-foreign-package-local-aliases': 'error',
      'onnich/no-app-imports-components-or-views': 'error',
      'onnich/no-components-import-views': 'error',
      'onnich/no-views-imported-outside-entry': 'error',
      'onnich/no-editor-imports-in-cloud-portal': 'error',
      'onnich/sdk-only-imports-in-embed': 'error',
      'onnich/no-tailwind-variants-in-themes': 'error',
      'onnich/no-non-ui-imports-in-shared-ui': 'error',
      'onnich/no-app-imports-in-shared-ui': 'error',
      'onnich/no-property-panel-internals-outside-panel': 'error',
      'onnich/no-production-test-ids-in-shared-layers': 'error',
      'onnich/no-native-title-attributes-in-vue': 'error',
      'onnich/no-ui-imports-in-core': 'error',
      'onnich/no-graph-builders-in-front-ends': 'error',
      'onnich/scripts-are-entrypoint-shims': 'error',
      'onnich/strict-tools-layout': 'error',
      'onnich/unique-component-names': 'error',
      'onnich/multi-word-component-names': 'error'
    }
  }
])
