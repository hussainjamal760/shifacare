import { createSchema, seedUsersAndDoctors, seedAppointments } from "./schema.ts";

export type Row = Record<string, any>;
export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<Row[]>;
}
export interface Db extends Queryable {
  /** Runs everything or nothing. */
  tx<T>(work: (q: Queryable) => Promise<T>): Promise<T>;
}

/** Hosted Postgres in production. */
async function connectPg(url: string): Promise<Db> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000 });
  pool.on("error", (e) => console.error("Idle database connection failed:", e.message));
  return {
    query: async (sql, params) => (await pool.query(sql, params as any[])).rows,
    async tx(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work({ query: async (sql, params) => (await client.query(sql, params as any[])).rows });
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

/** The same Postgres engine, in-process, for local work and tests. */
export async function connectLocal(dir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const lite = new PGlite(dir);
  return {
    query: async (sql, params) => (await lite.query<Row>(sql, params as any[])).rows,
    tx: (work) =>
      lite.transaction((t) => work({ query: async (sql, params) => (await t.query<Row>(sql, params as any[])).rows })) as Promise<any>,
  };
}

/** Safe to run on every cold start: the lock makes simultaneous starts take turns. */
export async function prepare(db: Db): Promise<Db> {
  await db.tx(async (q) => {
    await q.query("SELECT pg_advisory_xact_lock(1206)");
    await createSchema(q);
    const [{ n }] = await q.query("SELECT count(*)::int AS n FROM users");
    if (n === 0) {
      await seedUsersAndDoctors(q);
      await seedAppointments(q);
    }
  });
  return db;
}

// Kept on globalThis so hot reloads in development reuse one connection.
const store = globalThis as unknown as { __shifaDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!store.__shifaDb) {
    const url = process.env.DATABASE_URL?.trim();
    if (!url && process.env.VERCEL) return Promise.reject(new Error("DATABASE_URL is not set"));
    store.__shifaDb = (url ? connectPg(url) : connectLocal("./.pglite")).then(prepare);
    store.__shifaDb.catch(() => { store.__shifaDb = undefined; }); // let the next request retry
  }
  return store.__shifaDb;
}
