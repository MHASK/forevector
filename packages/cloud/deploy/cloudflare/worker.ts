import { createCloudflareCloud } from '@open-pencil/cloud/runtime/cloudflare'

// Forevector: the deployment TOML's name.
import config from './tomadora-cloud.toml'

const cloud = createCloudflareCloud(config)

export default cloud.worker
export const CollaborationRelayObject = cloud.CollaborationRelayObject
