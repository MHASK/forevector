/**
 * Reads video clips placed on the canvas with the browser's own decoder: their size, length, and
 * first frame, which the layer shows as its poster wherever the clip does not play, as Figma does.
 */
import type { VideoClipInfo, VideoReader } from '@onnich/core'
import { abortReason, DEADLINE_MS, withDeadline } from '@onnich/std/timing'

import { fvMessages } from '@/app/forevector/messages'
import { toast } from '@/app/shell/ui'

/** The largest clip a video fill takes, as Figma takes clips up to 300 MB. */
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024

/** Resolves once `video` fires `event`, or rejects when it reports an error or `signal` aborts. */
function videoEvent(video: HTMLVideoElement, event: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      video.removeEventListener(event, ok)
      video.removeEventListener('error', failed)
      signal.removeEventListener('abort', aborted)
    }
    const ok = () => {
      done()
      resolve()
    }
    const failed = () => {
      done()
      reject(new Error('This video could not be decoded'))
    }
    const aborted = () => {
      done()
      reject(abortReason(signal))
    }
    video.addEventListener(event, ok, { once: true })
    video.addEventListener('error', failed, { once: true })
    signal.addEventListener('abort', aborted, { once: true })
  })
}

/** `source`'s current frame as PNG bytes, at the clip's own size. */
async function frameAsPNG(source: HTMLVideoElement): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  canvas.width = source.videoWidth
  canvas.height = source.videoHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No 2D canvas to draw the poster frame with')
  context.drawImage(source, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png')
  })
  if (!blob) throw new Error('The poster frame could not be encoded')
  return new Uint8Array(await blob.arrayBuffer())
}

/** A clip's size, length, and first frame, read in a detached, muted `<video>`. */
export async function readVideoClip(clip: Blob): Promise<VideoClipInfo> {
  const url = URL.createObjectURL(clip)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  try {
    return await withDeadline(DEADLINE_MS.slowRequest, async (signal) => {
      const loaded = videoEvent(video, 'loadeddata', signal)
      video.src = url
      await loaded
      // Seeking to the start makes every browser paint the first frame before it is drawn.
      const seeked = videoEvent(video, 'seeked', signal)
      video.currentTime = 0
      await seeked
      return {
        width: video.videoWidth,
        height: video.videoHeight,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        poster: await frameAsPNG(video)
      }
    })
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}

/** The editor's video reader: refuses clips past Figma's limit and ones the browser cannot play. */
export function createVideoReader(): VideoReader {
  return {
    async read(clip) {
      if (clip.size > MAX_VIDEO_BYTES) {
        toast.error(fvMessages.video.tooLarge)
        return null
      }
      try {
        const info = await readVideoClip(clip)
        return info.width > 0 && info.height > 0 ? info : null
      } catch (error) {
        console.error('Failed to read a placed video', error)
        toast.error(fvMessages.video.unreadable)
        return null
      }
    }
  }
}

/**
 * A clip chosen for a video fill, as the fill picker's Upload from computer reads it: its bytes
 * and first frame, or null once the reason it was refused is shown.
 */
export async function readVideoForFill(
  file: File
): Promise<{ clip: Uint8Array; poster: Uint8Array } | null> {
  const info = await createVideoReader().read(file)
  if (!info) return null
  return { clip: new Uint8Array(await file.arrayBuffer()), poster: info.poster }
}
