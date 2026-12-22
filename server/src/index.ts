import { createApp } from './app';
import { env } from './config/env';
import { runMigrations } from './db/migrate';
import { pool } from './db/pool';

async function bootstrap(): Promise<void> {
  await runMigrations();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(
      `[server] AI Scam Case Investigator API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch(async (err) => {
  console.error('[server] Fatal startup error:', err);
  await pool.end().catch(() => undefined);
  process.exit(1);
});
