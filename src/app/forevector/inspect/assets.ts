/**
 * The assets Dev Mode's Inspect tab lists for the selection: the layers in it that someone marked
 * for export (they have export settings), and the images its layers are filled with. Only those
 * two, said by the file itself: a layer is never taken for an icon by its shape or its name.
 */
import type { ExportSetting, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { drawnImageHash, imageMimeType, type ImageMimeType } from '@open-pencil/scene-graph/images'
import { appendAll } from '@open-pencil/std/arrays'

import type { ExportTargetRequest } from '@/app/document/export/create'
import type { ExportedFile } from '@/app/document/export/files'
import { exportSettingOptions } from '@/app/forevector/export/settings'

export type InspectAsset =
  | { kind: 'export'; nodeId: string; name: string; settings: ExportSetting[] }
  | { kind: 'image'; nodeId: string; name: string; imageHash: string }

const IMAGE_EXTENSIONS: Record<ImageMimeType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif'
}

/** How many layers the list reads and how many assets it shows, so a whole page stays quick. */
const ASSET_LAYER_LIMIT = 5_000
const ASSET_LIMIT = 200

function imageHashes(graph: SceneGraph, node: SceneNode): string[] {
  return node.fills.flatMap((fill) => {
    const hash = fill.visible ? drawnImageHash(fill) : undefined
    return hash && graph.images.has(hash) ? [hash] : []
  })
}

/** The selection's assets, the selected layers first, then what is inside them in order. */
export function inspectAssets(graph: SceneGraph, ids: readonly string[]): InspectAsset[] {
  const assets: InspectAsset[] = []
  const seenImages = new Set<string>()
  const queue = [...ids]
  let read = 0
  for (
    let index = 0;
    index < queue.length && read < ASSET_LAYER_LIMIT && assets.length < ASSET_LIMIT;
    index++
  ) {
    const node = graph.getNode(queue[index])
    if (!node?.visible) continue
    read += 1
    if (node.exportSettings.length > 0) {
      assets.push({
        kind: 'export',
        nodeId: node.id,
        name: node.name,
        settings: node.exportSettings
      })
    }
    for (const imageHash of imageHashes(graph, node)) {
      if (seenImages.has(imageHash)) continue
      seenImages.add(imageHash)
      assets.push({ kind: 'image', nodeId: node.id, name: node.name, imageHash })
    }
    appendAll(queue, node.childIds)
  }
  return assets.slice(0, ASSET_LIMIT)
}

/** The exports an exportable asset makes, one per export setting. */
export function assetExportRequests(graph: SceneGraph, asset: InspectAsset): ExportTargetRequest[] {
  if (asset.kind !== 'export') return []
  const node = graph.getNode(asset.nodeId)
  return asset.settings.map((setting) => ({
    target: { scope: 'node', nodeId: asset.nodeId },
    formatId: setting.format,
    options: exportSettingOptions(setting, node)
  }))
}

/** An image asset as the file it was placed from, named after its layer. */
export function assetImageFile(graph: SceneGraph, asset: InspectAsset): ExportedFile | null {
  if (asset.kind !== 'image') return null
  const bytes = graph.images.get(asset.imageHash)
  if (!bytes) return null
  const mime = imageMimeType(bytes)
  const ext = IMAGE_EXTENSIONS[mime]
  return {
    bytes,
    fileName: `${asset.name.trim() || 'image'}.${ext}`,
    format: ext.toUpperCase(),
    ext: `.${ext}`,
    mime
  }
}
