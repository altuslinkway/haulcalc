import { getDb } from "@/lib/db";
import { memoryUsageStore, postgresUsageStore, type UsageStore } from "./limits";

// Server-only: picks where usage counts live. With a database every server
// instance shares them; without one each instance keeps its own, which slows
// abuse down but isn't a hard cap.

let store: UsageStore | undefined;

export function getUsageStore(): UsageStore {
  if (store) return store;
  const db = getDb();
  store = db ? postgresUsageStore(db) : memoryUsageStore();
  return store;
}
