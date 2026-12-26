import { spawnSync } from 'node:child_process'
import ffmpegPath from 'ffmpeg-static'
import { parseProbe } from './probe.ts'

export function ffmpeg(args, cwd) {
  const result = spawnSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8', cwd })
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${result.stderr || result.error}`)
}

export function probe(file) {
  const { stderr } = spawnSync(ffmpegPath, ['-hide_banner', '-i', file], { encoding: 'utf8' })
  return parseProbe(stderr, file)
}
