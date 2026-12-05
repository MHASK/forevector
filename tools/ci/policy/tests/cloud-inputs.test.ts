import { expect, test } from 'bun:test'

import { cloudInputs } from '#ci/cloud-inputs'

import { resolveWorkspaceRoot } from '@onnich/package-artifacts-tools'

test('Cloud inputs follow its workspace dependencies and shared test setup', async () => {
  const inputs = await cloudInputs(await resolveWorkspaceRoot(import.meta.dir))
  expect(inputs).toContain('packages/cloud/')
  // `@onnich/cloud` depends on `@onnich/scene-graph` for random identifiers.
  expect(inputs).toContain('packages/scene-graph/')
  expect(inputs).toContain('bun.lock')
  expect(inputs).toContain('tests/helpers/mcp/discovery-isolation.ts')
  // Its build generates the MCP tools it lists from Core's, through a development dependency.
  expect(inputs).toContain('packages/core/')
  expect(inputs).not.toContain('src/')
})
