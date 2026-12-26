// ffmpeg run beside the server, never in its way.
import { spawn } from 'node:child_process'
import ffmpegPath from 'ffmpeg-static'
import { parseProbe } from '../scripts/lib/probe.ts'

const running = new Set<AbortController>()

function start(args: string[], signal?: AbortSignal) {
  return new Promise<{ code: number | null; stderr: string }>((done, fail) => {
    const own = new AbortController()
    running.add(own)
    const child = spawn(ffmpegPath as unknown as string, ['-hide_banner', '-nostdin', ...args], {
      stdio: ['ignore', 'ignore', 'pipe'],
      signal: signal ? AbortSignal.any([signal, own.signal]) : own.signal,
      // A file that would take longer than this to prepare is not worth waiting for.
      timeout: 60 * 60_000,
      windowsHide: true,
    })
    let stderr = ''
    let failure: Error | undefined
    child.stderr!.on('data', (data) => (stderr = (stderr + data).slice(-20_000)))
    child.on('error', (error) => (failure = error))
    // Settled on close, when the process has let go of its files.
    child.on('close', (code) => {
      running.delete(own)
      if (failure) fail(failure)
      else done({ code, stderr })
    })
  })
}

export async function ffmpeg(args: string[], signal?: AbortSignal) {
  const { code, stderr } = await start(['-loglevel', 'error', '-y', ...args], signal)
  if (code !== 0) throw new Error(`ffmpeg failed: ${stderr.slice(-2000)}`)
}

export async function probe(input: string[], signal?: AbortSignal) {
  const { stderr } = await start(input, signal)
  return parseProbe(stderr, input.at(-1)!)
}

export const stopAll = () => running.forEach((controller) => controller.abort())
