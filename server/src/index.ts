import { createApp } from './app';
import { loadConfig } from './config';
import { connect } from './db/client';
import { createRepository } from './db/repository';
import { createProvider } from './providers';
import { createSupervisor } from './workflow/supervisor';

const config = loadConfig();
const db = connect(config.DATABASE_URL);
const repository = createRepository(db);

try {
  const recovered = await repository.recoverInterruptedRuns();
  if (recovered) console.log(`Marked ${recovered} interrupted review(s) as failed; they can be run again.`);
} catch (error) {
  console.error(`Cannot use the database: ${error instanceof Error ? error.message : String(error)}`);
  console.error('Check DATABASE_URL and run "npm run db:setup" first.');
  process.exit(1);
}

const provider = createProvider(config);
const supervisor = createSupervisor({ repository, provider, limits: config });
const app = createApp({ repository, supervisor, provider, config });

const server = app.listen(config.PORT, config.HOST, (error?: Error) => {
  if (error) {
    console.error(`Cannot listen on ${config.HOST}:${config.PORT}: ${error.message}`);
    process.exit(1);
  }
  console.log(`API on http://${config.HOST}:${config.PORT} using ${provider.name} (${provider.model})`);
});

/** Lets running reviews finish before exit; whatever is cut off is recovered at the next start. */
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close();
  await supervisor.idle();
  await db.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
