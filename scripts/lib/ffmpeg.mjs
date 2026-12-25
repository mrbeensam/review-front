import { spawnSync } from 'node:child_process'
import ffmpegPath from 'ffmpeg-static'

export function ffmpeg(args, cwd) {
  const result = spawnSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8', cwd })
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${result.stderr || result.error}`)
}

export function probe(file) {
  const { stderr } = spawnSync(ffmpegPath, ['-hide_banner', '-i', file], { encoding: 'utf8' })
  const time = /Duration: (\d+):(\d+):([\d.]+)/.exec(stderr)
  const size = /Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(stderr)
  if (!time || !size) throw new Error(`Could not read ${file}`)
  let [width, height] = [Number(size[1]), Number(size[2])]
  const rotation = /rotation of (-?[\d.]+)/.exec(stderr)
  if (rotation && Math.abs(Math.round(Number(rotation[1]))) % 180 === 90) [width, height] = [height, width]
  return { duration: Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]), width, height }
}
