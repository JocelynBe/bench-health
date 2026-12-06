// Data store: one JSON file (web/data/db.json, not committed). Every request re-reads it if it
// changed on disk, so the seed script and the server never disagree. Fine for one demo server.
import fs from "node:fs";
import path from "node:path";
import { dateStr, nowFrom } from "./clock";
import type { Alert, CarePlan, CheckIn, Member, OutreachCall, ProfileNote, Provider, Session } from "./types";

export interface DB {
  version: 1;
  providers: Provider[];
  members: Member[];
  plans: CarePlan[];
  sessions: Session[];
  checkins: CheckIn[];
  calls: OutreachCall[];
  alerts: Alert[];
  notes?: ProfileNote[]; // missing in data files written before notes existed
  settings: { clock_offset_ms: number };
}

export const DATA_PATH = process.env.DATA_PATH ?? path.join(process.cwd(), "data", "db.json");

const g = globalThis as unknown as { __db?: { db: DB; mtimeMs: number } };

function readFromDisk(): DB | null {
  try {
    const stat = fs.statSync(DATA_PATH);
    if (g.__db && g.__db.mtimeMs === stat.mtimeMs) return g.__db.db;
    const db = JSON.parse(fs.readFileSync(DATA_PATH, "utf8")) as DB;
    g.__db = { db, mtimeMs: stat.mtimeMs };
    return db;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export function saveDb(db: DB): void {
  fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
  const tmp = `${DATA_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  fs.renameSync(tmp, DATA_PATH);
  g.__db = { db, mtimeMs: fs.statSync(DATA_PATH).mtimeMs };
}

export function emptyDb(): DB {
  return {
    version: 1,
    providers: [],
    members: [],
    plans: [],
    sessions: [],
    checkins: [],
    calls: [],
    alerts: [],
    notes: [],
    settings: { clock_offset_ms: 0 },
  };
}

let seeder: (() => DB) | null = null;
/** seed.ts registers itself here, so a missing data file is filled with made-up patients. */
export function setSeeder(fn: () => DB) {
  seeder = fn;
}

export function getDb(): DB {
  const db = readFromDisk();
  if (db) return db;
  const fresh = seeder ? seeder() : emptyDb();
  saveDb(fresh);
  return fresh;
}

/** Read, change and save in one step. Returns what `fn` returns. */
export function mutate<T>(fn: (db: DB) => T): T {
  const db = structuredClone(getDb());
  const out = fn(db);
  saveDb(db);
  return out;
}

export function now(db: DB): Date {
  return nowFrom(db.settings.clock_offset_ms);
}

export function today(db: DB): string {
  return dateStr(now(db));
}
