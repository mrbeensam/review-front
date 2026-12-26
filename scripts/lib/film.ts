// What is made from every film: the muted preview and the posters.
import type { Orientation } from '../../src/data/reviews.ts'

export const fit = (max: number) => `scale='if(gt(iw,ih),min(${max},iw),-2)':'if(gt(iw,ih),-2,min(${max},ih))'`

/** Where the preview and posters are taken from. */
export const startOf = (duration: number) => String(Math.min(1, duration / 4))

export function orientationOf(width: number, height: number): Orientation {
  const ratio = width / height
  return ratio > 1.15 ? 'landscape' : ratio < 0.87 ? 'portrait' : 'square'
}

/** `input` is the input's own arguments, ending in `-i file`. */
export const previewArgs = (input: string[], start: string, out: string) => [
  '-ss', start, ...input, '-t', '6', '-an', '-vf', `scale='min(480,iw)':-2,fps=24`,
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out,
]

export const posterFormats = [
  ['webp', ['-c:v', 'libwebp', '-quality', '72']],
  ['jpg', ['-q:v', '4']],
] as const

export const posterArgs = (input: string[], start: string, quality: readonly string[], out: string) => [
  '-ss', start, ...input, '-frames:v', '1', '-vf', fit(1280), ...quality, out,
]
