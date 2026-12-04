export { WorkSpaceRefusedError } from './errors'
export { createWorkProcedures } from './procedures'
export { createWorkService, type WorkService, type WorkServiceOptions } from './service'
export {
  claimInSpace,
  emptySpaceState,
  mergeSpaceUpdate,
  type ClaimRequest,
  type ClaimResult,
  type SpaceClaim,
  type SpaceMerge
} from './space'
