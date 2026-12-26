// Runs each suite in Chrome and Edge side by side, each browser with its own server and port.
// The suites run one after the other: preparing films would disturb the opening's timing.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const channels = (process.env.BROWSERS ?? 'chrome,msedge').split(',')
const suites = [
  ['e2e.mjs', Number(process.env.PORT_BASE ?? 4329)],
  ['admin.mjs', Number(process.env.ADMIN_PORT_BASE ?? 4350)],
]

let failed = false
for (const [suite, port] of suites) {
  const file = fileURLToPath(new URL(suite, import.meta.url))
  const results = await Promise.all(
    channels.map(
      (channel, i) =>
        new Promise((done) => {
          // Admin servers take two ports each.
          const env = { ...process.env, BROWSERS: channel, PORT: String(port + i * 2) }
          const child = spawn(process.execPath, ['--test', '--test-reporter=spec', file], { env })
          let output = ''
          child.stdout.on('data', (data) => (output += data))
          child.stderr.on('data', (data) => (output += data))
          child.on('close', (code) => done({ output, code }))
        }),
    ),
  )
  results.forEach(({ output }, i) => console.log(`\n=== ${suite} in ${channels[i]} ===\n${output}`))
  failed ||= results.some((r) => r.code !== 0)
}
process.exit(failed ? 1 : 0)
