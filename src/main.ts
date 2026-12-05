import { reportBootFailure, runSupportGate } from '@/app/shell/support/gate'

// Keep this module free of the app bundle: it must evaluate on engines that
// cannot run the app so it can explain why (see src/app/shell/support/).
async function start(): Promise<void> {
  if (!(await runSupportGate())) return
  // The browser data under the names from before the rename moves once (beta.6; gone in beta.7).
  await import('@/app/storage/legacy-names')
    .then(({ moveLegacyNames }) => moveLegacyNames())
    .catch((error: unknown) => console.warn(error))
  try {
    // A Cloud server's root welcomes visitors who are not signed in before loading the editor.
    if (__ONNICH_CLOUD_SITE__) {
      const { enterCloudSite } = await import('@/app/cloud-portal/site')
      if (!(await enterCloudSite())) return
    }
    const { boot } = await import('./boot')
    await boot()
  } catch (error) {
    await reportBootFailure(error)
  }
}

void start()
