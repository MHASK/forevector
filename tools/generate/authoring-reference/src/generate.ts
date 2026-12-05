import { writeReferences } from '#authoring-reference/artifacts'

import { resolveWorkspaceRoot } from '@onnich/package-artifacts-tools'

await writeReferences(await resolveWorkspaceRoot(process.cwd()))
