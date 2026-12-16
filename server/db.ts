import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function wrap(query: (sql: string, params?: unknown[]) => Promise<unknown[]>, exec: (sql: string) => Promise<void>, close: () => Promise<void>): Db {
  const db: Db = {
    async query<T>(sql: string, params: unknown[] = []) {
      return (await query(sql, params)) as T[];
    },
    exec,
    async transaction(fn) {
      await exec("BEGIN");
      try {
        const result = await fn(db);
        await exec("COMMIT");
        return result;
      } catch (error) {
        await exec("ROLLBACK");
        throw error;
      }
    },
    close,
  };
  return db;
}

export async function openMemoryDatabase(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const client = new PGlite();
  return wrap(
    async (sql, params) => {
      const result = await client.query(sql, params);
      return result.rows;
    },
    async (sql) => {
      await client.exec(sql);
    },
    async () => {
      await client.close();
    },
  );
}

export async function openDatabase(databaseUrl: string | undefined, dataDir: string): Promise<Db> {
  if (databaseUrl) {
    const pool = new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return wrap(
      async (sql, params) => {
        const result = await pool.query(sql, params);
        return result.rows;
      },
      async (sql) => {
        await pool.query(sql);
      },
      async () => {
        await pool.end();
      },
    );
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const client = new PGlite(dataDir);
  return wrap(
    async (sql, params) => {
      const result = await client.query(sql, params);
      return result.rows;
    },
    async (sql) => {
      await client.exec(sql);
    },
    async () => {
      await client.close();
    },
  );
}

export async function migrate(db: Db, root: string): Promise<void> {
  const dir = path.join(root, "migrations");
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(readFileSync(path.join(dir, file), "utf8"));
    const id = file.replace(/\.sql$/, "");
    await db.query("INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT DO NOTHING", [id]);
  }
}
