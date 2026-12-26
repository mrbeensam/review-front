// Sending files. Nothing outside the folder asked for, and no dotfile, can be reached.
import { createReadStream } from 'node:fs'
import { readFile, realpath, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { gzipSync } from 'node:zlib'

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
}
const compressible = /\.(js|css|json|svg|vtt|txt|xml)$/

/** The path of `relative` (with forward slashes) inside `root`, or null if it is not a plain name there. */
export function safeJoin(root: string, relative: string) {
  const parts = relative.split('/')
  return parts.every((part) => /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(part)) ? join(root, ...parts) : null
}

export function acceptsGzip(req: IncomingMessage) {
  return /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')
}

const zipped = new Map<string, { changed: number; body: Buffer }>()

/** Sends the file, or returns false if there is none. */
export async function sendFile(req: IncomingMessage, res: ServerResponse, root: string, relative: string, cache: string) {
  const file = safeJoin(root, relative)
  const type = file && types[extname(file).toLowerCase()]
  if (!file || !type) return false
  let size: number
  let changed: number
  try {
    // A link inside the folder must not lead out of it.
    if (!(await realpath(file)).startsWith((await realpath(root)) + sep)) return false
    const info = await stat(file)
    if (!info.isFile()) return false
    ;[size, changed] = [info.size, info.mtimeMs]
  } catch {
    return false
  }
  const headers: Record<string, string | number> = { 'Content-Type': type, 'Cache-Control': cache }

  if (compressible.test(file) && acceptsGzip(req) && !req.headers.range) {
    let entry = zipped.get(file)
    if (entry?.changed !== changed) zipped.set(file, (entry = { changed, body: gzipSync(await readFile(file)) }))
    res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': entry.body.length })
    res.end(req.method === 'HEAD' ? undefined : entry.body)
    return true
  }

  headers['Accept-Ranges'] = 'bytes'
  let [start, end, status] = [0, size - 1, 200]
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
  if (range && (range[1] || range[2])) {
    if (range[1]) [start, end] = [Number(range[1]), range[2] ? Math.min(Number(range[2]), size - 1) : size - 1]
    else start = Math.max(0, size - Number(range[2]))
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end()
      return true
    }
    status = 206
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  }
  headers['Content-Length'] = end - start + 1
  res.writeHead(status, headers)
  if (req.method === 'HEAD' || !size) res.end()
  // A visitor who stops watching closes the connection; that is not an error.
  else await pipeline(createReadStream(file, { start, end }), res).catch(() => {})
  return true
}
