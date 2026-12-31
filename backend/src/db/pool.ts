import pg from 'pg';

/** Creates the Postgres pool used for transactions and row locks. */
export function createPool(databaseUrl: string): pg.Pool {
  const isLocal = databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
  const pool = new pg.Pool({
    connectionString: toTransactionPooler(databaseUrl),
    max: 4,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    // On Vercel the function sleeps between requests and Supabase closes idle connections.
    // Dropping idle connections early stops the next request from picking up a dead one
    // (which failed with "Something went wrong. Please try again.").
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
  });
  // A connection closed by the server while idle must not crash the function.
  pool.on('error', (err) => {
    console.warn('[db] idle connection closed:', err.message);
  });
  // If a query lands on a connection that was closed while the function slept, try once more
  // on a fresh connection. Only connection failures are retried, never SQL errors.
  const query = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
  (pool as unknown as { query: (...args: unknown[]) => Promise<unknown> }).query = async (
    ...args: unknown[]
  ) => {
    try {
      return await query(...args);
    } catch (err) {
      if (!isDroppedConnection(err) || typeof args[args.length - 1] === 'function') throw err;
      return query(...args);
    }
  };
  return pool;
}

/**
 * Supabase's pooler in session mode (port 5432) allows only ~15 connections in total on the free
 * plan. On Vercel every request can start its own copy of the API, so the admin page (about 10
 * requests at once) fills those 15 and the rest fail with "max clients reached" (shown as
 * "Something went wrong. Please try again."). Transaction mode (port 6543) is made for serverless
 * and shares connections between requests. The API uses no named prepared statements or session
 * settings, so it works unchanged there. Direct database URLs are left alone.
 */
function toTransactionPooler(databaseUrl: string): string {
  try {
    const url = new URL(databaseUrl);
    if (url.hostname.endsWith('.pooler.supabase.com') && (url.port === '5432' || url.port === '')) {
      url.port = '6543';
      return url.toString();
    }
  } catch {
    // Not a URL we understand: use it as given.
  }
  return databaseUrl;
}

function isDroppedConnection(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code && ['ECONNRESET', 'EPIPE', 'ETIMEDOUT', '57P01', '08006', '08003'].includes(e.code)) return true;
  return /Connection terminated|Client has encountered a connection error|not queryable|timeout exceeded when trying to connect/i.test(
    e.message ?? '',
  );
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
