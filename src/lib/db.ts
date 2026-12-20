// SQLite connection, schema, and first-run seeding. Server-only.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import seed from "./seed.json";

export type DB = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS agents (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  skills          TEXT NOT NULL,              -- JSON array, e.g. ["api","ui"]
  capacity_points INTEGER NOT NULL CHECK (capacity_points >= 0)
);

CREATE TABLE IF NOT EXISTS requests (
  id                TEXT PRIMARY KEY,
  title             TEXT NOT NULL,
  priority          INTEGER NOT NULL CHECK (priority IN (1, 2, 3)),
  created_at        TEXT NOT NULL,            -- ISO-8601 UTC
  skill             TEXT NOT NULL CHECK (skill IN ('api', 'ui', 'data', 'security')),
  effort_points     INTEGER NOT NULL CHECK (effort_points BETWEEN 1 AND 5),
  assigned_agent_id TEXT REFERENCES agents(id),
  unassigned_reason TEXT CHECK (unassigned_reason IN ('no_matching_skill', 'no_capacity')),
  CHECK (assigned_agent_id IS NULL OR unassigned_reason IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_requests_agent ON requests(assigned_agent_id);
`;

export function resolveDbPath(): string {
  return (
    process.env.OPS_QUEUE_DB_PATH ??
    path.join(process.cwd(), "data", "ops-queue.db")
  );
}

/** Opens (or creates) a database, applies the schema, and seeds it if empty. */
export function openDb(file: string = resolveDbPath()): DB {
  if (file !== ":memory:") {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new Database(file);
  if (file !== ":memory:") db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  seedIfEmpty(db);
  return db;
}

/** Seeds agents and unassigned requests the first time the database is used. */
export function seedIfEmpty(db: DB): void {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM agents").get() as {
    n: number;
  };
  if (n > 0) return;

  const insertAgent = db.prepare(
    "INSERT INTO agents (id, name, skills, capacity_points) VALUES (?, ?, ?, ?)",
  );
  const insertRequest = db.prepare(
    `INSERT INTO requests (id, title, priority, created_at, skill, effort_points)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  db.transaction(() => {
    for (const a of seed.agents) {
      insertAgent.run(a.id, a.name, JSON.stringify(a.skills), a.capacityPoints);
    }
    for (const r of seed.requests) {
      insertRequest.run(
        r.id,
        r.title,
        r.priority,
        r.createdAt,
        r.skill,
        r.effortPoints,
      );
    }
  })();
}

// One connection per server process. Cached on globalThis so Next.js dev
// hot reloads don't open a new connection on every edit.
const globalForDb = globalThis as unknown as { __opsQueueDb?: DB };

export function getDb(): DB {
  if (!globalForDb.__opsQueueDb) globalForDb.__opsQueueDb = openDb();
  return globalForDb.__opsQueueDb;
}
