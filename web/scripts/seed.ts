// npm run seed: rebuild web/data/db.json with the made-up patients.
import { buildSeedDb } from "../src/lib/seed";
import { DATA_PATH, saveDb } from "../src/lib/store";

const db = buildSeedDb();
saveDb(db);
console.log(`Seeded ${db.members.length} members, ${db.sessions.length} sessions, ${db.calls.length} calls, ${db.alerts.length} alerts → ${DATA_PATH}`);
for (const m of db.members) console.log(`  ${m.name.padEnd(16)} ${m.demo_persona?.padEnd(15)} /m/${m.access_token}`);
