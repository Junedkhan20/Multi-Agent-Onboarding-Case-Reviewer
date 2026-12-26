import { readdir, readFile } from 'node:fs/promises';
import { OnboardingCaseData } from '@onboarding/shared';
import { REPO_ROOT } from '../config';
import type { Database } from './client';

const MIGRATIONS = `${REPO_ROOT}server/db/migrations/`;
const SAMPLES = `${REPO_ROOT}data/samples/`;

const listFiles = async (directory: string, extension: string) =>
  (await readdir(directory)).filter((name) => name.endsWith(extension)).sort();

/** Applies new SQL files in name order. Each file and its bookkeeping commit together. */
export async function migrate(db: Database): Promise<string[]> {
  await db.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  const { rows } = await db.query<{ name: string }>('SELECT name FROM schema_migrations');
  const done = new Set(rows.map((row) => row.name));
  const applied: string[] = [];
  for (const name of await listFiles(MIGRATIONS, '.sql')) {
    if (done.has(name)) continue;
    const sql = await readFile(MIGRATIONS + name, 'utf8');
    // File names come from this repository, never from user input.
    // A multi-statement simple query is one implicit transaction, so a failure leaves nothing behind.
    await db.exec(`${sql}\nINSERT INTO schema_migrations (name) VALUES ('${name}');`);
    applied.push(name);
  }
  return applied;
}

/** Inserts the sample cases. Safe to repeat: existing samples are left alone. */
export async function seed(db: Database): Promise<number> {
  let inserted = 0;
  for (const name of await listFiles(SAMPLES, '.json')) {
    const data = OnboardingCaseData.parse(JSON.parse(await readFile(SAMPLES + name, 'utf8')));
    const { rows } = await db.query(
      `INSERT INTO cases (sample_key, data) VALUES ($1, $2::jsonb)
       ON CONFLICT (sample_key) DO NOTHING RETURNING id`,
      [name.replace('.json', ''), JSON.stringify(data)],
    );
    inserted += rows.length;
  }
  return inserted;
}
