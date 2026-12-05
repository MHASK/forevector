#!/usr/bin/env bun
import { writeCloudMCPCatalog } from '#mcp-catalog/catalog'

import { resolveWorkspaceRoot } from '@onnich/package-artifacts-tools'

await writeCloudMCPCatalog(await resolveWorkspaceRoot(process.cwd()))
