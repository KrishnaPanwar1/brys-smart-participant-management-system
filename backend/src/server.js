import { env } from './config/env.js';
import { runMigrations } from './db/migrate.js';
import { seedDefaults } from './db/seed.js';
import { getPool } from './db/pool.js';
import { createApp } from './app.js';

async function start() {
  await runMigrations();
  await seedDefaults();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(
      `BRYS Control Centre server listening on port ${env.port} (${env.nodeEnv})`
    );
  });

  const shutdown = async () => {
    server.close();
    try {
      const pool = await getPool();
      await pool.end();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Failed to start BRYS Control Centre:', err);
  process.exit(1);
});
