import { app, checkDatabase } from './app.js'
import { env } from './config/env.js'
import { runModerationBatch } from './services/moderation.service.js'
import { publishScheduledDrafts } from './services/content-scheduler.service.js'
import { processGoogleDriveBackupBatch } from './routes/googleDrive.js'

console.info('Content moderation worker enabled')
void runModerationBatch()
const moderationTimer = setInterval(() => { void runModerationBatch() }, 15_000)
moderationTimer.unref()

// Requires an always-on Node service. Publication is never before scheduled_at; network latency can delay it.
void publishScheduledDrafts()
const contentTimer = setInterval(() => { void publishScheduledDrafts() }, 1_000)
contentTimer.unref()

// Durable Drive backup jobs are stored in Supabase and survive process restarts.
void processGoogleDriveBackupBatch()
const driveBackupTimer = setInterval(() => { void processGoogleDriveBackupBatch() }, 15_000)
driveBackupTimer.unref()

const server = app.listen(env.PORT, async () => {
  console.log(`KikiChat API listening on port ${env.PORT}`)
  console.log(`Allowed origins: ${env.clientOrigins.join(', ')}`)
  // Supabase is reached over HTTPS, one request at a time, so there is no connection to reopen.
  // Retry the startup check so a short outage is logged and then confirmed as recovered.
  for (let attempt = 1; attempt <= 5; attempt++) {
    const problem = await checkDatabase()
    if (!problem) return console.log('Database connection OK')
    console.error(`Database problem (check ${attempt} of 5): ${problem}`)
    await new Promise((resolve) => setTimeout(resolve, attempt * 3000))
  }
})

process.on('unhandledRejection', (reason) => console.error('Unhandled rejection:', reason))

server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${env.PORT} is already in use. Change PORT.`
    : error)
  process.exit(1)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)))
}
