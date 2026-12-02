/**
 * Plays video fills on the canvas, as Figma's on-canvas video controls do: each playing layer's
 * clip runs in a detached `<video>`, and its frames replace the poster frame wherever the canvas
 * paints that poster, so masks, clipping, and the layers above draw as usual. Pausing, leaving the
 * page, or the layer losing its video shows the poster (the first frame) again.
 */
import { onScopeDispose, shallowReactive, watch } from 'vue'

import type { Editor } from '@open-pencil/core'
import type { SkiaRenderer } from '@open-pencil/core/canvas'
import type { Fill, SceneNode } from '@open-pencil/scene-graph'

/** The layers whose videos play on the canvas, by id. */
export const playingVideos = shallowReactive(new Set<string>())

/** The first visible video fill of a layer, the one its Play button plays. */
export function videoFillOf(node: Pick<SceneNode, 'fills'> | null | undefined): Fill | null {
  return node?.fills.find((fill) => fill.type === 'VIDEO' && fill.visible && fill.videoHash) ?? null
}

export function toggleVideo(id: string): void {
  if (playingVideos.has(id)) playingVideos.delete(id)
  else playingVideos.add(id)
}

/** How a layer's video plays on the canvas, and how far it has got. */
export interface VideoState {
  /** Seconds played, and the clip's length, both 0 until it first plays. */
  time: number
  duration: number
  /** Videos start without sound on the canvas, until its sound is turned on. */
  muted: boolean
  rate: number
}

/** The playback speeds the canvas offers. */
export const VIDEO_RATES = [0.5, 1, 1.5, 2] as const

const STILL: VideoState = { time: 0, duration: 0, muted: true, rate: 1 }

/** Each layer's playback on the canvas, kept while the document is open. */
export const videoStates = shallowReactive(new Map<string, VideoState>())

export function videoStateOf(id: string): VideoState {
  return videoStates.get(id) ?? STILL
}

export function setVideoState(id: string, changes: Partial<VideoState>): void {
  videoStates.set(id, { ...videoStateOf(id), ...changes })
}

/**
 * Shows the layer's clip full screen in the browser's own player, from where the canvas has got
 * to; leaving full screen puts it away.
 */
export async function showVideoFullScreen(
  images: ReadonlyMap<string, Uint8Array>,
  node: Pick<SceneNode, 'id' | 'fills'>
): Promise<void> {
  const fill = videoFillOf(node)
  const bytes = fill?.videoHash ? images.get(fill.videoHash) : undefined
  if (!bytes) return
  const url = URL.createObjectURL(new Blob([bytes.slice()]))
  const state = videoStateOf(node.id)
  const video = document.createElement('video')
  video.src = url
  video.controls = true
  video.loop = true
  video.muted = state.muted
  video.playbackRate = state.rate
  video.currentTime = state.time
  video.className = 'fixed inset-0 size-full bg-black'
  document.body.append(video)
  const putAway = () => {
    if (document.fullscreenElement === video) return
    document.removeEventListener('fullscreenchange', putAway)
    video.pause()
    video.remove()
    URL.revokeObjectURL(url)
  }
  document.addEventListener('fullscreenchange', putAway)
  try {
    await video.requestFullscreen()
    await video.play()
  } catch (error) {
    console.error('A video could not be shown full screen', error)
    document.removeEventListener('fullscreenchange', putAway)
    video.remove()
    URL.revokeObjectURL(url)
  }
}

/** A clip playing for every layer that plays it, drawn wherever its poster frame is painted. */
interface Player {
  clip: string
  poster: string
  nodeIds: Set<string>
  video: HTMLVideoElement
  url: string
  /** The pending frame callback, cancelled when the player stops. */
  frame: number
}

/** Whether this browser tells when a video presents each frame, rather than every repaint. */
function hasFrameCallbacks(video: HTMLVideoElement): boolean {
  return 'requestVideoFrameCallback' in video
}

export function useVideoPlayback(options: {
  editor: Editor
  getRenderer: () => SkiaRenderer | null
  markDirty: () => void
}) {
  const { editor, getRenderer, markDirty } = options
  /** Players by poster frame, the image their frames replace. */
  const players = new Map<string, Player>()

  function present(player: Player) {
    const { video } = player
    const [first] = player.nodeIds
    const state = first ? videoStateOf(first) : STILL
    video.muted = state.muted
    video.playbackRate = state.rate
    for (const id of player.nodeIds) {
      const duration = Number.isFinite(video.duration) ? video.duration : 0
      setVideoState(id, { time: video.currentTime, duration })
    }
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) return
    // The renderer reuses one texture while the source's size, read from these, stays the same.
    video.width = video.videoWidth
    video.height = video.videoHeight
    getRenderer()?.setLiveImage(player.poster, video, player.nodeIds)
    markDirty()
  }

  function schedule(player: Player) {
    const { video } = player
    const next = () => {
      if (!players.has(player.poster)) return
      present(player)
      schedule(player)
    }
    player.frame = hasFrameCallbacks(video)
      ? video.requestVideoFrameCallback(next)
      : requestAnimationFrame(next)
  }

  function stop(player: Player) {
    players.delete(player.poster)
    if (hasFrameCallbacks(player.video)) player.video.cancelVideoFrameCallback(player.frame)
    else cancelAnimationFrame(player.frame)
    player.video.pause()
    player.video.removeAttribute('src')
    player.video.load()
    URL.revokeObjectURL(player.url)
    getRenderer()?.setLiveImage(player.poster, null, player.nodeIds)
    markDirty()
  }

  function start(clip: string, poster: string, nodeIds: Set<string>): Player | null {
    const bytes = editor.graph.images.get(clip)
    if (!bytes) return null
    const url = URL.createObjectURL(new Blob([bytes.slice()]))
    const video = document.createElement('video')
    const [first] = nodeIds
    const state = first ? videoStateOf(first) : STILL
    video.muted = state.muted
    video.playbackRate = state.rate
    video.loop = true
    video.playsInline = true
    video.src = url
    // A paused video goes on from where it stopped.
    video.currentTime = state.time
    const player: Player = { clip, poster, nodeIds, video, url, frame: 0 }
    players.set(poster, player)
    schedule(player)
    video.play().catch((error: unknown) => {
      console.error('A video fill could not play', error)
      for (const id of nodeIds) playingVideos.delete(id)
    })
    return player
  }

  /** Starts, stops, and regroups players to match the layers asked to play. */
  function sync() {
    const wanted = new Map<string, { clip: string; nodeIds: Set<string> }>()
    for (const id of playingVideos) {
      const node = editor.graph.getNode(id)
      const fill = videoFillOf(node)
      const poster = fill?.imageHash
      if (!node || !fill?.videoHash || !poster) {
        playingVideos.delete(id)
        continue
      }
      const entry = wanted.get(poster) ?? { clip: fill.videoHash, nodeIds: new Set<string>() }
      entry.nodeIds.add(id)
      wanted.set(poster, entry)
    }
    // A copy, as stopping a player takes it out of the map.
    for (const player of Array.from(players.values())) {
      const want = wanted.get(player.poster)
      if (want?.clip === player.clip) player.nodeIds = want.nodeIds
      else stop(player)
    }
    for (const [poster, { clip, nodeIds }] of wanted) {
      if (!players.has(poster)) start(clip, poster, nodeIds)
    }
  }

  watch(() => [...playingVideos], sync, { flush: 'post' })
  // A video stops on another page, and once its layer plays another clip or none.
  watch(
    () => editor.state.currentPageId,
    () => playingVideos.clear()
  )
  const unsubscribe = [
    editor.onEditorEvent('node:updated', (id) => {
      if (playingVideos.has(id)) sync()
    }),
    editor.onEditorEvent('node:deleted', (id) => {
      if (playingVideos.delete(id)) sync()
    }),
    // Another document: its layers are not the ones that played.
    editor.onEditorEvent('graph:replaced', () => {
      playingVideos.clear()
      videoStates.clear()
    })
  ]

  onScopeDispose(() => {
    for (const stopListening of unsubscribe) stopListening()
    for (const player of Array.from(players.values())) stop(player)
    playingVideos.clear()
  })
}
