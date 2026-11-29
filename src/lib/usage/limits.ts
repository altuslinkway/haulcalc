import { createHash } from "node:crypto";
import type { Db } from "@/lib/learning/store";

// Daily allowances for the routes that spend the owner's Anthropic money.
// There's no login, so requests are counted three ways: per phone (the random
// id the app sends), per network address, and across the whole site. Counts
// are per UTC day and start over at midnight UTC.

export type UsageKind = "analyze" | "rate_card";
export type UsageScope = "device" | "ip" | "global";

export interface UsageStore {
  /** Adds 1 to the counter for (key, day) in one step and returns the new count. */
  hit(key: string, day: string): Promise<number>;
}

/** Best effort: counts live in this server process, so a restart or a second instance starts from zero. */
export function memoryUsageStore(): UsageStore {
  const days = new Map<string, Map<string, number>>();
  return {
    async hit(key, day) {
      // Earlier days are never read again; dropping them keeps this from growing forever.
      for (const d of days.keys()) if (d < day) days.delete(d);
      let counts = days.get(day);
      if (!counts) days.set(day, (counts = new Map()));
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return count;
    },
  };
}

const SCHEMA = `
  create table if not exists haulcalc_usage (
    key text not null,
    day date not null,
    count integer not null,
    primary key (key, day)
  );
  alter table haulcalc_usage enable row level security;
`;
// Row level security with no policies keeps the table out of Supabase's public
// data API; this server's own database login is not affected.

// Counts are only read on their own day. The two days of slack cover a
// database whose clock isn't set to UTC.
const CLEANUP = `delete from haulcalc_usage where day < current_date - 2`;
const CLEANUP_EVERY = 50;

export function postgresUsageStore(db: Db): UsageStore {
  let ready: Promise<unknown> | null = null;
  let hits = 0;

  // Housekeeping only: a failed cleanup must never cost someone their quote.
  const cleanUp = async () => {
    try {
      await db.query(CLEANUP);
    } catch (err) {
      console.error("Couldn't clear old usage counts", err);
    }
  };

  const init = () =>
    (ready ??= db.query(SCHEMA).then(cleanUp, (err) => {
      // Try again on the next request instead of leaving the limits off until a restart.
      ready = null;
      throw err;
    }));

  return {
    async hit(key, day) {
      await init();
      const rows = await db.query(
        `insert into haulcalc_usage (key, day, count) values ($1, $2::date, 1)
         on conflict (key, day) do update set count = haulcalc_usage.count + 1
         returning count`,
        [key, day],
      );
      if (++hits % CLEANUP_EVERY === 0) await cleanUp();
      return Number(rows[0].count);
    },
  };
}

export interface UsageLimits {
  analyze: { device: number; ip: number };
  rate_card: { device: number; ip: number };
  /** Across both kinds and every visitor. */
  global: number;
}

/** A whole number from the environment. Anything else (unset, blank, "lots", -5) gets the default. */
function limitFrom(value: string | undefined, fallback: number): number {
  const raw = value?.trim() ?? "";
  return /^\d+$/.test(raw) ? Number(raw) : fallback;
}

// Reading a rate card is a once-in-a-while job, so it gets a quarter of the
// photo quote allowance, rounded up. Off (0) stays off.
const quarter = (n: number) => Math.ceil(n / 4);

/** Limits per day. 0 switches that limit off. */
export function limitsFromEnv(env: Record<string, string | undefined> = process.env): UsageLimits {
  const device = limitFrom(env.HAULCALC_LIMIT_DEVICE_PER_DAY, 20);
  const ip = limitFrom(env.HAULCALC_LIMIT_IP_PER_DAY, 60);
  return {
    analyze: { device, ip },
    rate_card: { device: quarter(device), ip: quarter(ip) },
    global: limitFrom(env.HAULCALC_LIMIT_GLOBAL_PER_DAY, 1500),
  };
}

/**
 * IP addresses and device ids are never stored, only this. The day is mixed
 * in so one day's counters can't be matched up with the next day's.
 */
const dailyHash = (value: string, day: string) => createHash("sha256").update(`${day}:${value}`).digest("hex").slice(0, 32);

// Shown to a hauler on their phone, so plain words and what they can still do.
function limitMessage(kind: UsageKind, scope: UsageScope, limit: number): string {
  if (scope === "global") {
    return "HaulCalc has hit its limit for photo quotes today. Quick quote still works. Please try photos again tomorrow.";
  }
  if (kind === "rate_card") {
    return "That's enough rate card imports for today. You can still type your prices in, or try again tomorrow.";
  }
  return `That's today's ${limit} photo quote${limit === 1 ? "" : "s"} on this phone. Quick quote still works, and photo quotes are back tomorrow.`;
}

export type UsageResult = { ok: true } | { ok: false; scope: UsageScope; message: string };

export interface UsageRequest {
  kind: UsageKind;
  /** Null when the app didn't send a usable id; the request then counts by IP only. */
  deviceId: string | null;
  ip: string;
  now?: Date;
  limits?: UsageLimits;
}

/**
 * Counts this request and says whether it's within today's limits. Checks the
 * phone, then the IP, then the whole site, and stops at the first one that's
 * over, so a blocked request doesn't use up anyone else's allowance.
 */
export async function checkUsage(
  store: UsageStore,
  { kind, deviceId, ip, now = new Date(), limits = limitsFromEnv() }: UsageRequest,
): Promise<UsageResult> {
  const day = now.toISOString().slice(0, 10);
  const checks: { scope: UsageScope; key: string; limit: number }[] = [
    { scope: "ip", key: `${kind}:ip:${dailyHash(ip, day)}`, limit: limits[kind].ip },
    { scope: "global", key: "global", limit: limits.global },
  ];
  if (deviceId) {
    checks.unshift({ scope: "device", key: `${kind}:device:${dailyHash(deviceId, day)}`, limit: limits[kind].device });
  }

  try {
    for (const { scope, key, limit } of checks) {
      // 0 means no limit, so there's nothing to count.
      if (limit === 0) continue;
      if ((await store.hit(key, day)) > limit) return { ok: false, scope, message: limitMessage(kind, scope, limit) };
    }
  } catch (err) {
    // The limits protect the bill; a database hiccup must never block a quote.
    console.error("Couldn't check usage limits", err);
  }
  return { ok: true };
}

/** Best guess at who's calling, from the headers hosts and proxies add. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0].trim();
  return (forwarded || headers.get("x-real-ip")?.trim() || "unknown").slice(0, 64);
}

/** The app's random device id, if the request carries one that looks real. */
export function deviceIdFrom(headers: Headers): string | null {
  const id = headers.get("x-haulcalc-device");
  return id && /^[A-Za-z0-9-]{8,64}$/.test(id) ? id : null;
}
