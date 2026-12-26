/** Reads length and upright picture size from what `ffmpeg -i` prints. */
export function parseProbe(stderr: string, file: string) {
  const time = /Duration: (\d+):(\d+):([\d.]+)/.exec(stderr)
  const size = /Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(stderr)
  if (!time || !size) throw new Error(`Could not read ${file}`)
  let [width, height] = [Number(size[1]), Number(size[2])]
  const rotation = /rotation of (-?[\d.]+)/.exec(stderr)
  if (rotation && Math.abs(Math.round(Number(rotation[1]))) % 180 === 90) [width, height] = [height, width]
  return { duration: Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]), width, height }
}
