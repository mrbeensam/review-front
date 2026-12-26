import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('..', import.meta.url))

// Settings already in the environment win, then .env.local, then .env.
for (const name of ['.env.local', '.env']) {
  if (existsSync(join(root, name))) process.loadEnvFile(join(root, name))
}
const env = process.env
const storage = resolve(root, env.STORAGE_DIR || 'storage')

export const config = {
  port: Number(env.PORT || 4320),
  host: env.HOST || '127.0.0.1',
  siteUrl: (env.SITE_URL || env.VITE_SITE_URL || '').replace(/\/+$/, ''),
  trustProxy: /^(1|true|yes)$/i.test(env.TRUST_PROXY ?? ''),
  maxUploadMB: Number(env.MAX_UPLOAD_MB || 2048),
  storage,
  media: join(storage, 'media'),
  temporary: join(storage, 'tmp'),
  dist: join(root, 'dist'),
  template: join(root, 'dist-server', 'index.html'),
}
