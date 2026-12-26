import { createWriteStream } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { config } from './config.ts'
import { HttpError } from './errors.ts'
import { remove } from './files.ts'

export function sendJson(res: ServerResponse, status: number, value: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers })
  res.end(JSON.stringify(value))
}

const tooLarge = (limit: number) =>
  new HttpError(413, `This file is larger than the ${limit >= 1 << 20 ? `${Math.round(limit / (1 << 20))} MB` : `${Math.round(limit / 1024)} KB`} limit.`)

const declared = (req: IncomingMessage, limit: number) => {
  if (Number(req.headers['content-length'] ?? 0) > limit) throw tooLarge(limit)
}

export async function readBody(req: IncomingMessage, limit = 256 * 1024): Promise<Buffer> {
  declared(req, limit)
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += (chunk as Buffer).length
    if (size > limit) throw tooLarge(limit)
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks)
}

export async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'Send JSON.')
  let value: unknown
  try {
    value = JSON.parse((await readBody(req)).toString('utf8') || '{}')
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(400, 'That request could not be read.')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'That request could not be read.')
  return value as Record<string, unknown>
}

/** Streams the body into a new file, which is removed again if anything goes wrong. */
export async function receiveFile(req: IncomingMessage, destination: string, limit = config.maxUploadMB * (1 << 20)) {
  declared(req, limit)
  let size = 0
  const count = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length
      done(size > limit ? tooLarge(limit) : null, chunk)
    },
  })
  try {
    await pipeline(req, count, createWriteStream(destination, { flags: 'wx' }))
  } catch (error) {
    await remove(destination)
    throw error
  }
}

const https = (req: IncomingMessage) =>
  'encrypted' in req.socket ||
  (config.trustProxy && req.headers['x-forwarded-proto'] === 'https') ||
  (config.siteUrl.startsWith('https:') && new URL(config.siteUrl).host === req.headers.host)

export function sessionCookie(req: IncomingMessage, token: string, seconds: number) {
  return `session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${https(req) ? '; Secure' : ''}`
}

export const cookieToken = (req: IncomingMessage) => /(?:^|;\s*)session=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1]

/** The address a request came from. A proxy's word is taken only when it has been said to be trusted. */
export function address(req: IncomingMessage) {
  const forwarded = config.trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim() : ''
  return forwarded || req.socket.remoteAddress || 'unknown'
}

/** A change must come from a page of this site. */
export function sameOrigin(req: IncomingMessage) {
  const origin = req.headers.origin
  if (!origin || !URL.canParse(origin)) return false
  const { host } = new URL(origin)
  const forwarded = config.trustProxy ? req.headers['x-forwarded-host'] : undefined
  return host === req.headers.host || host === forwarded || (!!config.siteUrl && origin === new URL(config.siteUrl).origin)
}
