/**
 * Forevector: asking again for a handle the browser kept, a picked file or folder listed in Recents,
 * to be read and written. Must run from a click, as the browser asks only then.
 */

/** The permission calls of a picked handle, which not every browser's types know yet. */
interface PermissionHandle {
  queryPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>
}

function hasPermissionCalls(handle: object): handle is PermissionHandle {
  return 'queryPermission' in handle && 'requestPermission' in handle
}

/** Whether the file or folder may be read and written, asking where the browser wants to. */
export async function handleAccess(handle: FileSystemHandle): Promise<boolean> {
  if (!hasPermissionCalls(handle)) return true
  const access = { mode: 'readwrite' as const }
  if ((await handle.queryPermission(access)) === 'granted') return true
  return (await handle.requestPermission(access)) === 'granted'
}
