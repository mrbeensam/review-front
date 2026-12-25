// Runs the suite in Chrome and Edge side by side, each with its own preview server and port.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const suite = fileURLToPath(new URL('e2e.mjs', import.meta.url))
const channels = (process.env.BROWSERS ?? 'chrome,msedge').split(',')

const results = await Promise.all(
  channels.map(
    (channel, i) =>
      new Promise((done) => {
        const child = spawn(process.execPath, ['--test', '--test-reporter=spec', suite], { env: { ...process.env, BROWSERS: channel, PORT: String(4329 + i) } })
        let output = ''
        child.stdout.on('data', (data) => (output += data))
        child.stderr.on('data', (data) => (output += data))
        child.on('close', (code) => done({ output, code }))
      }),
  ),
)
results.forEach(({ output }) => console.log(output))
process.exit(results.some((r) => r.code !== 0) ? 1 : 0)
