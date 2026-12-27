import { app, checkDatabase } from './app.js';
import { env } from './config/env.js';
const server = app.listen(env.PORT, async () => {
    console.log(`KikiChat API listening on port ${env.PORT}`);
    const problem = await checkDatabase();
    console.log(problem ? `Database problem: ${problem}` : 'Database connection OK');
});
server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE'
        ? `Port ${env.PORT} is already in use. Change PORT.`
        : error);
    process.exit(1);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => server.close(() => process.exit(0)));
}
