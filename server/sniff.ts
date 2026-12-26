// What a file is, judged by how it starts. The answer also fixes which reader ffmpeg may use.
import { open } from 'node:fs/promises'

export type Format = 'mov' | 'matroska' | 'avi' | 'jpeg_pipe' | 'png_pipe' | 'webp_pipe'

export async function sniff(file: string): Promise<Format | null> {
  const handle = await open(file, 'r')
  const head = Buffer.alloc(16)
  try {
    await handle.read(head, 0, 16, 0)
  } finally {
    await handle.close()
  }
  const ascii = (from: number, to: number) => head.toString('latin1', from, to)
  if (['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(ascii(4, 8))) return 'mov'
  if (head.readUInt32BE(0) === 0x1a45dfa3) return 'matroska'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'AVI ') return 'avi'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp_pipe'
  if (head.readUInt16BE(0) === 0xffd8) return 'jpeg_pipe'
  if (head.readUInt32BE(0) === 0x89504e47) return 'png_pipe'
  return null
}

export const isFilm = (format: Format | null): format is 'mov' | 'matroska' | 'avi' => format === 'mov' || format === 'matroska' || format === 'avi'
export const isImage = (format: Format | null) => !!format?.endsWith('_pipe')

/** Input arguments: local files only, read as exactly the format found. */
export const guard = (format: Format) => ['-protocol_whitelist', 'file', '-f', format]
