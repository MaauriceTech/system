import 'dotenv/config';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

/**
 * Applies the SQL files in supabase/migrations in name order.
 * Each file runs once, inside a transaction, and is recorded in schema_migrations.
 * Usage (PowerShell, in backend/): npm run migrate
 */
const localDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../supabase/migrations',
);
const rootDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../supabase/migrations',
);
const dir = existsSync(localDir) ? localDir : rootDir;

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Add it to backend/.env.');

  const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
  const client = new pg.Client({
    connectionString: url,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    await client.query(
      'create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())',
    );
    const done = new Set(
      (await client.query<{ name: string }>('select name from public.schema_migrations')).rows.map(
        (r) => r.name,
      ),
    );
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      if (done.has(file)) continue;
      const sql = await readFile(path.join(dir, file), 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into public.schema_migrations (name) values ($1)', [file]);
        await client.query('commit');
        process.stdout.write(`applied ${file}\n`);
      } catch (err) {
        await client.query('rollback');
        throw new Error(`${file} failed: ${err instanceof Error ? err.message : 'unknown error'}`, {
          cause: err,
        });
      }
    }
    process.stdout.write('migrations up to date\n');
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : 'migration failed'}\n`);
  process.exit(1);
});
