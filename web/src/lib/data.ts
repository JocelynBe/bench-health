// Entry point for API routes: the store, with the made-up patients as the starting data.
import { buildSeedDb } from "./seed";
import { setSeeder } from "./store";

setSeeder(buildSeedDb);

export { getDb, mutate, now, today, saveDb, type DB } from "./store";
