import { app, checkDatabase } from './app.js'
import { env } from './config/env.js'

const server = app.listen(env.PORT, async () => {
  console.log(`KikiChat API running at http://localhost:${env.PORT}`)
  const problem = await checkDatabase()
  console.log(problem ? `Database problem: ${problem}` : 'Database connection OK')
})

server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${env.PORT} is already in use. Stop the other program or change PORT in backend/.env.`
    : error)
  process.exit(1)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)))
}
