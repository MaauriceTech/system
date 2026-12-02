import pg from 'pg';

/** Creates the Postgres pool used for transactions and row locks. */
export function createPool(databaseUrl: string): pg.Pool {
  const isLocal = databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
  return new pg.Pool({
    connectionString: databaseUrl,
    max: 4,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
}

/**
 * Runs work inside one transaction. Commits on success, rolls back on any error.
 * Use "select ... for update" inside to lock rows.
 */
export async function withTransaction<T>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
}
