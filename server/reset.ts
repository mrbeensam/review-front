// npm run admin:reset: forgets the login and signs everyone out. Films are not touched.
import { authFile, sessionsFile } from './auth.ts'
import { remove } from './files.ts'

await remove(authFile)
await remove(sessionsFile)
console.log('The login and every session have been cleared. Start the server (or reload /admin) for a new setup link.')
