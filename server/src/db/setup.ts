import pg from 'pg';
import { loadConfig } from '../config';
import { connect } from './client';
import { migrate, seed } from './migrate';

/** Creates the database when missing, applies migrations, then seeds the synthetic samples. */
async function ensureDatabase(connectionString: string): Promise<void> {
  const url = new URL(connectionString);
  const name = decodeURIComponent(url.pathname.slice(1));
  url.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: url.toString(), connectionTimeoutMillis: 5_000 });
  await admin.connect();
  try {
    const existing = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (existing.rowCount === 0) {
      await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
      console.log(`Created database ${name}`);
    }
  } finally {
    await admin.end();
  }
}

try {
  const { DATABASE_URL } = loadConfig();
  await ensureDatabase(DATABASE_URL);
  const db = connect(DATABASE_URL);
  try {
    const applied = await migrate(db);
    const inserted = await seed(db);
    console.log(`Migrations applied: ${applied.join(', ') || 'none (up to date)'}`);
    console.log(`Sample cases added: ${inserted}`);
  } finally {
    await db.close();
  }
} catch (error) {
  const reason = error instanceof AggregateError ? error.errors.map(String).join('; ') : String(error);
  console.error(`Database setup failed: ${reason}\nCheck that PostgreSQL is running and DATABASE_URL in .env is correct.`);
  process.exitCode = 1;
}
