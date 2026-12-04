import { readFile } from 'node:fs/promises'

import {
  CloudConfigError,
  parseCloudDeploymentTOML,
  type CloudEnvironment,
  type CloudServerConfig
} from '#cloud/server'
import { environmentValue } from '#cloud/server/config/environment'

export async function loadNodeCloudServerConfig(
  environment: CloudEnvironment
): Promise<CloudServerConfig> {
  // Forevector: `TOMADORA_CLOUD_CONFIG`, else upstream's `OPENPENCIL_CLOUD_CONFIG`.
  const path = environmentValue(environment, 'TOMADORA_CLOUD_CONFIG')
  if (!path) throw new CloudConfigError('TOMADORA_CLOUD_CONFIG must name a deployment TOML file')
  return parseCloudDeploymentTOML(await readFile(path, 'utf8'), environment)
}
