import { createCloudflareCloud } from '@onnich/cloud/runtime/cloudflare'

// The deployment TOML's name.
import config from './tomadora-cloud.toml'

const cloud = createCloudflareCloud(config)

export default cloud.worker
export const CollaborationRelayObject = cloud.CollaborationRelayObject
