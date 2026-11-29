import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/learning/store";
import {
  checkUsage,
  clientIp,
  deviceIdFrom,
  limitsFromEnv,
  memoryUsageStore,
  postgresUsageStore,
  type UsageLimits,
  type UsageRequest,
  type UsageStore,
} from "./limits";

const limits: UsageLimits = { analyze: { device: 2, ip: 3 }, rate_card: { device: 1, ip: 2 }, global: 100 };
const noon = new Date("2026-03-01T12:00:00Z");
const phoneA = "aaaaaaaa-1111-4111-8111-111111111111";
const phoneB = "bbbbbbbb-2222-4222-8222-222222222222";
const phoneC = "cccccccc-3333-4333-8333-333333333333";
const home = "203.0.113.7";
const shop = "198.51.100.24";

/** A memory store that also remembers every key it was asked to count. */
function recordingStore() {
  const keys: string[] = [];
  const counts = memoryUsageStore();
  const store: UsageStore = {
    hit(key, day) {
      keys.push(key);
      return counts.hit(key, day);
    },
  };
  return { store, keys };
}

const request = (over: Partial<UsageRequest> = {}): UsageRequest => ({
  kind: "analyze",
  deviceId: phoneA,
  ip: home,
  now: noon,
  limits,
  ...over,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("checkUsage", () => {
  it("lets a phone use its daily photo quotes, then stops it", async () => {
    const { store } = recordingStore();
    expect(await checkUsage(store, request())).toEqual({ ok: true });
    expect(await checkUsage(store, request())).toEqual({ ok: true });
    expect(await checkUsage(store, request())).toEqual({
      ok: false,
      scope: "device",
      message: "That's today's 2 photo quotes on this phone. Quick quote still works, and photo quotes are back tomorrow.",
    });
    // Another phone on the same wifi still has its own allowance.
    expect(await checkUsage(store, request({ deviceId: phoneB }))).toEqual({ ok: true });
  });

  it("stops at the first limit that's over, so a blocked request doesn't count against the IP or the site", async () => {
    const { store, keys } = recordingStore();
    await checkUsage(store, request());
    await checkUsage(store, request());
    keys.length = 0;
    await checkUsage(store, request());
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^analyze:device:/);

    // The IP has only been counted twice, so it has one left before its limit of 3.
    expect(await checkUsage(store, request({ deviceId: phoneB }))).toEqual({ ok: true });
    keys.length = 0;
    expect(await checkUsage(store, request({ deviceId: phoneC }))).toMatchObject({ ok: false, scope: "ip" });
    expect(keys.map((k) => k.split(":")[1])).toEqual(["device", "ip"]);
  });

  it("counts by IP alone when there's no device id", async () => {
    const { store, keys } = recordingStore();
    for (let i = 0; i < 3; i++) expect(await checkUsage(store, request({ deviceId: null }))).toEqual({ ok: true });
    expect(await checkUsage(store, request({ deviceId: null }))).toEqual({
      ok: false,
      scope: "ip",
      message: "That's today's 3 photo quotes on this phone. Quick quote still works, and photo quotes are back tomorrow.",
    });
    expect(keys.some((k) => k.includes(":device:"))).toBe(false);
    // A different network isn't affected.
    expect(await checkUsage(store, request({ deviceId: null, ip: shop }))).toEqual({ ok: true });
  });

  it("caps the whole site across photo quotes and rate cards together", async () => {
    const { store } = recordingStore();
    const tight = { ...limits, global: 2 };
    expect(await checkUsage(store, request({ limits: tight }))).toEqual({ ok: true });
    expect(await checkUsage(store, request({ limits: tight, kind: "rate_card", deviceId: phoneB, ip: shop }))).toEqual({ ok: true });
    const blocked = {
      ok: false,
      scope: "global",
      message: "HaulCalc has hit its limit for photo quotes today. Quick quote still works. Please try photos again tomorrow.",
    };
    expect(await checkUsage(store, request({ limits: tight, deviceId: phoneC, ip: "192.0.2.55" }))).toEqual(blocked);
    expect(await checkUsage(store, request({ limits: tight, kind: "rate_card", deviceId: phoneC, ip: "192.0.2.55" }))).toEqual(blocked);
  });

  it("gives rate card imports their own, smaller count", async () => {
    const { store } = recordingStore();
    expect(await checkUsage(store, request({ kind: "rate_card" }))).toEqual({ ok: true });
    expect(await checkUsage(store, request({ kind: "rate_card" }))).toEqual({
      ok: false,
      scope: "device",
      message: "That's enough rate card imports for today. You can still type your prices in, or try again tomorrow.",
    });
    // Photo quotes on the same phone are counted separately.
    expect(await checkUsage(store, request())).toEqual({ ok: true });
  });

  it("starts over at midnight UTC", async () => {
    const { store } = recordingStore();
    const lateEvening = new Date("2026-03-01T23:59:59Z");
    await checkUsage(store, request({ now: lateEvening }));
    await checkUsage(store, request({ now: lateEvening }));
    expect(await checkUsage(store, request({ now: lateEvening }))).toMatchObject({ ok: false, scope: "device" });
    expect(await checkUsage(store, request({ now: new Date("2026-03-02T00:00:01Z") }))).toEqual({ ok: true });
  });

  it("treats a limit of 0 as no limit", async () => {
    const { store, keys } = recordingStore();
    const off: UsageLimits = { analyze: { device: 0, ip: 0 }, rate_card: { device: 0, ip: 0 }, global: 0 };
    for (let i = 0; i < 25; i++) expect(await checkUsage(store, request({ limits: off }))).toEqual({ ok: true });
    expect(keys).toEqual([]);

    // Switching one limit off leaves the others on.
    const ipOnly: UsageLimits = { ...off, analyze: { device: 0, ip: 1 } };
    expect(await checkUsage(store, request({ limits: ipOnly }))).toEqual({ ok: true });
    expect(await checkUsage(store, request({ limits: ipOnly }))).toMatchObject({ ok: false, scope: "ip" });
  });

  it("says 'quote', not 'quotes', when the limit is one", async () => {
    const { store } = recordingStore();
    const one = { ...limits, analyze: { device: 1, ip: 3 } };
    await checkUsage(store, request({ limits: one }));
    expect(await checkUsage(store, request({ limits: one }))).toMatchObject({
      message: "That's today's 1 photo quote on this phone. Quick quote still works, and photo quotes are back tomorrow.",
    });
  });

  it("never hands the store a raw IP or device id, and changes the keys every day", async () => {
    const { store, keys } = recordingStore();
    await checkUsage(store, request());
    await checkUsage(store, request());
    expect(keys.slice(0, 3)).toEqual([
      expect.stringMatching(/^analyze:device:[0-9a-f]{32}$/),
      expect.stringMatching(/^analyze:ip:[0-9a-f]{32}$/),
      "global",
    ]);
    // Same phone and IP on the same day land on the same counters.
    expect(keys.slice(3)).toEqual(keys.slice(0, 3));

    await checkUsage(store, request({ now: new Date("2026-03-02T12:00:00Z") }));
    expect(keys[6]).not.toBe(keys[0]);
    expect(keys[7]).not.toBe(keys[1]);

    for (const key of keys) {
      expect(key).not.toContain(home);
      expect(key).not.toContain(phoneA);
    }
  });

  it("lets the request through when the store fails, and logs it once", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const down: UsageStore = {
      hit: async () => {
        throw new Error("database is down");
      },
    };
    expect(await checkUsage(down, request())).toEqual({ ok: true });
    expect(logged).toHaveBeenCalledTimes(1);

    // Also when it fails partway through the checks.
    const { store } = recordingStore();
    const flaky: UsageStore = {
      hit: (key, day) => (key === "global" ? Promise.reject(new Error("timeout")) : store.hit(key, day)),
    };
    expect(await checkUsage(flaky, request())).toEqual({ ok: true });
    expect(logged).toHaveBeenCalledTimes(2);
  });
});

describe("limitsFromEnv", () => {
  it("has sensible defaults", () => {
    expect(limitsFromEnv({})).toEqual({
      analyze: { device: 20, ip: 60 },
      rate_card: { device: 5, ip: 15 },
      global: 1500,
    });
  });

  it("reads overrides, giving rate cards a quarter of the photo quote limits, rounded up", () => {
    expect(
      limitsFromEnv({
        HAULCALC_LIMIT_DEVICE_PER_DAY: "10",
        HAULCALC_LIMIT_IP_PER_DAY: " 41 ",
        HAULCALC_LIMIT_GLOBAL_PER_DAY: "300",
      }),
    ).toEqual({ analyze: { device: 10, ip: 41 }, rate_card: { device: 3, ip: 11 }, global: 300 });
    // Never rounds a small limit down to nothing.
    expect(limitsFromEnv({ HAULCALC_LIMIT_DEVICE_PER_DAY: "1", HAULCALC_LIMIT_IP_PER_DAY: "3" }).rate_card).toEqual({ device: 1, ip: 1 });
  });

  it("ignores values that aren't whole numbers", () => {
    for (const junk of ["", "  ", "lots", "12abc", "-5", "2.5", "1e3", "NaN", "Infinity"]) {
      expect(
        limitsFromEnv({
          HAULCALC_LIMIT_DEVICE_PER_DAY: junk,
          HAULCALC_LIMIT_IP_PER_DAY: junk,
          HAULCALC_LIMIT_GLOBAL_PER_DAY: junk,
        }),
      ).toEqual(limitsFromEnv({}));
    }
  });

  it("keeps 0 as 'no limit', for rate cards too", () => {
    expect(
      limitsFromEnv({ HAULCALC_LIMIT_DEVICE_PER_DAY: "0", HAULCALC_LIMIT_IP_PER_DAY: "0", HAULCALC_LIMIT_GLOBAL_PER_DAY: "0" }),
    ).toEqual({ analyze: { device: 0, ip: 0 }, rate_card: { device: 0, ip: 0 }, global: 0 });
  });
});

describe("clientIp", () => {
  it("takes the first address a proxy forwarded", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": " 203.0.113.7 , 10.0.0.1, 10.0.0.2", "x-real-ip": "10.9.9.9" }))).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip, then to 'unknown'", () => {
    expect(clientIp(new Headers({ "x-real-ip": " 198.51.100.24 " }))).toBe("198.51.100.24");
    expect(clientIp(new Headers({ "x-forwarded-for": " , 10.0.0.1", "x-real-ip": "198.51.100.24" }))).toBe("198.51.100.24");
    expect(clientIp(new Headers())).toBe("unknown");
  });

  it("caps the length so a made-up header can't bloat the keys", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "9".repeat(500) }))).toHaveLength(64);
  });
});

describe("deviceIdFrom", () => {
  it("reads the id the app sends", () => {
    expect(deviceIdFrom(new Headers({ "X-HaulCalc-Device": phoneA }))).toBe(phoneA);
  });

  it("ignores ids that are missing, too short, too long or have odd characters", () => {
    expect(deviceIdFrom(new Headers())).toBeNull();
    for (const bad of ["short", "a".repeat(65), "has spaces in it", "semi;colon-12345", "../../etc/passwd"]) {
      expect(deviceIdFrom(new Headers({ "x-haulcalc-device": bad }))).toBeNull();
    }
    expect(deviceIdFrom(new Headers({ "x-haulcalc-device": "a".repeat(8) }))).toBe("a".repeat(8));
    expect(deviceIdFrom(new Headers({ "x-haulcalc-device": "a".repeat(64) }))).toBe("a".repeat(64));
  });
});

describe("Memory store", () => {
  it("counts each key per day", async () => {
    const store = memoryUsageStore();
    expect(await store.hit("a", "2026-03-01")).toBe(1);
    expect(await store.hit("a", "2026-03-01")).toBe(2);
    expect(await store.hit("b", "2026-03-01")).toBe(1);
    expect(await store.hit("a", "2026-03-02")).toBe(1);
  });

  it("forgets earlier days once a new one starts", async () => {
    const store = memoryUsageStore();
    await store.hit("a", "2026-03-01");
    await store.hit("a", "2026-03-01");
    await store.hit("a", "2026-03-02");
    // Only possible if yesterday's count was dropped rather than kept around.
    expect(await store.hit("a", "2026-03-01")).toBe(1);
  });
});

/** An in-process Postgres, wired up the same way as the learning store's tests. */
function pglite() {
  const pg = new PGlite();
  const db: Db = {
    query: async (text, params) => {
      // PGlite's query() runs one statement with parameters; anything without parameters goes through exec().
      if (!params) {
        await pg.exec(text);
        return [];
      }
      return (await pg.query<Record<string, unknown>>(text, params)).rows;
    },
  };
  const keys = async () =>
    (await pg.query<{ key: string }>("select key from haulcalc_usage order by key")).rows.map((r) => r.key);
  const addOldRow = (key: string) =>
    pg.query("insert into haulcalc_usage (key, day, count) values ($1, current_date - 3, 7)", [key]);
  return { db, keys, addOldRow };
}

const today = () => new Date().toISOString().slice(0, 10);

// The in-process Postgres takes a few seconds to boot the first time.
describe("Postgres store", { timeout: 30_000 }, () => {
  it("counts each key per day", async () => {
    const store = postgresUsageStore(pglite().db);
    expect(await store.hit("a", "2026-03-01")).toBe(1);
    expect(await store.hit("a", "2026-03-01")).toBe(2);
    expect(await store.hit("b", "2026-03-01")).toBe(1);
    expect(await store.hit("a", "2026-03-02")).toBe(1);
  });

  it("doesn't lose counts when requests arrive together", async () => {
    const store = postgresUsageStore(pglite().db);
    const counts = await Promise.all(Array.from({ length: 20 }, () => store.hit("busy", "2026-03-01")));
    expect(counts.sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("enforces limits through checkUsage and stores only hashed keys", async () => {
    const { db, keys } = pglite();
    const store = postgresUsageStore(db);
    expect(await checkUsage(store, request())).toEqual({ ok: true });
    expect(await checkUsage(store, request())).toEqual({ ok: true });
    expect(await checkUsage(store, request())).toMatchObject({ ok: false, scope: "device" });

    const stored = await keys();
    expect(stored).toEqual([
      expect.stringMatching(/^analyze:device:[0-9a-f]{32}$/),
      expect.stringMatching(/^analyze:ip:[0-9a-f]{32}$/),
      "global",
    ]);
    for (const key of stored) {
      expect(key).not.toContain(home);
      expect(key).not.toContain(phoneA);
    }
  });

  it("clears out counts more than two days old when it starts up", async () => {
    const { db, keys, addOldRow } = pglite();
    await postgresUsageStore(db).hit("fresh", today());
    await addOldRow("stale");
    expect(await keys()).toEqual(["fresh", "stale"]);

    // A new server instance starting on the same database.
    await postgresUsageStore(db).hit("fresh", today());
    expect(await keys()).toEqual(["fresh"]);
  });

  it("clears out old counts again every 50 hits", async () => {
    const { db, keys, addOldRow } = pglite();
    const store = postgresUsageStore(db);
    await store.hit("fresh", today());
    await addOldRow("stale");
    for (let i = 2; i <= 49; i++) await store.hit("fresh", today());
    expect(await keys()).toEqual(["fresh", "stale"]);
    expect(await store.hit("fresh", today())).toBe(50);
    expect(await keys()).toEqual(["fresh"]);
  });

  it("still counts when clearing old rows fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { db } = pglite();
    const store = postgresUsageStore({
      query: (text, params) => (text.includes("delete") ? Promise.reject(new Error("deadlock")) : db.query(text, params)),
    });
    expect(await store.hit("a", "2026-03-01")).toBe(1);
    expect(await store.hit("a", "2026-03-01")).toBe(2);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("tries to create its table again after a failed first attempt", async () => {
    const { db } = pglite();
    let failures = 1;
    const store = postgresUsageStore({
      query: (text, params) => (text.includes("create table") && failures-- > 0 ? Promise.reject(new Error("blip")) : db.query(text, params)),
    });
    await expect(store.hit("a", "2026-03-01")).rejects.toThrow("blip");
    expect(await store.hit("a", "2026-03-01")).toBe(1);
  });
});
