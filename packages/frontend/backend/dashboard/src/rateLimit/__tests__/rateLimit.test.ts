import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, type CountHit } from "../checkRateLimit";
import { RATE_LIMITS } from "../limits";
import { hashSender, normalizeIp, senderFromHeaders } from "../sender";
import { DAY_MS, HOUR_MS, decide, windowAt } from "../window";

vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);

const NOON = Date.UTC(2026, 0, 15, 12, 0, 0);

const from = (ip?: string) =>
  new Headers(ip ? { "x-forwarded-for": ip } : undefined);

function memoryCounter() {
  const counters = new Map<string, { count: number; expiresAt: Date }>();
  const countHit: CountHit = async (id, expiresAt) => {
    const count = (counters.get(id)?.count ?? 0) + 1;
    counters.set(id, { count, expiresAt });
    return count;
  };
  return { counters, countHit };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("time window", () => {
  it("covers the full hour around a moment", () => {
    const hour = { start: NOON, end: NOON + HOUR_MS };
    expect(windowAt(NOON, HOUR_MS)).toEqual(hour);
    expect(windowAt(NOON + HOUR_MS - 1, HOUR_MS)).toEqual(hour);
    expect(windowAt(NOON + HOUR_MS, HOUR_MS).start).toBe(NOON + HOUR_MS);
  });

  it("covers the UTC day", () => {
    expect(windowAt(NOON, DAY_MS)).toEqual({
      start: Date.UTC(2026, 0, 15),
      end: Date.UTC(2026, 0, 16),
    });
  });

  it("allows up to the limit and then names the waiting time", () => {
    const window = windowAt(NOON, HOUR_MS);
    expect(decide(5, 5, window, NOON)).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
    });
    expect(decide(6, 5, window, NOON + HOUR_MS - 90_000)).toEqual({
      allowed: false,
      retryAfterSeconds: 90,
    });
    expect(decide(6, 5, window, window.end - 1).retryAfterSeconds).toBe(1);
  });
});

describe("sender", () => {
  it("counts an IPv6 network as one sender", () => {
    expect(normalizeIp("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(normalizeIp("2001:0db8:0001:0002:bbbb:1:2:3")).toBe(
      "2001:db8:1:2::/64"
    );
    expect(normalizeIp("2001:db8:1:3::1")).toBe("2001:db8:1:3::/64");
    expect(normalizeIp("::1")).toBe("0:0:0:0::/64");
  });

  it("reads IPv4 and rejects anything else", () => {
    expect(normalizeIp(" 192.0.2.7 ")).toBe("192.0.2.7");
    expect(normalizeIp("::ffff:192.0.2.7")).toBe("192.0.2.7");
    expect(normalizeIp("unknown")).toBeNull();
    expect(senderFromHeaders(from("192.0.2.7, 10.0.0.1"))).toBe("192.0.2.7");
    expect(senderFromHeaders(from())).toBeNull();
  });

  it("hashes with salt, per route and per window", () => {
    vi.stubEnv("RATE_LIMIT_SALT", "one");
    const hash = hashSender("192.0.2.7", "contact-form", NOON);
    expect(hash).toMatch(/^[0-9a-f]{40}$/);
    expect(hashSender("192.0.2.7", "contact-form", NOON)).toBe(hash);
    expect(hashSender("192.0.2.7", "upload-url", NOON)).not.toBe(hash);
    expect(hashSender("192.0.2.7", "contact-form", NOON + HOUR_MS)).not.toBe(
      hash
    );
    vi.stubEnv("RATE_LIMIT_SALT", "two");
    expect(hashSender("192.0.2.7", "contact-form", NOON)).not.toBe(hash);
  });
});

describe("checkRateLimit", () => {
  const limit = RATE_LIMITS["contact-form"].perSenderPerHour;

  it("stops one sender, not the others, until the next hour", async () => {
    const { countHit } = memoryCounter();
    const send = (ip: string, now = NOON) =>
      checkRateLimit("contact-form", from(ip), { now, countHit });

    for (let i = 0; i < limit; i++) {
      expect((await send("192.0.2.7")).allowed).toBe(true);
    }
    expect(await send("192.0.2.7")).toEqual({
      allowed: false,
      retryAfterSeconds: 3600,
    });
    expect((await send("192.0.2.8")).allowed).toBe(true);
    expect((await send("192.0.2.7", NOON + HOUR_MS)).allowed).toBe(true);
  });

  it("stops everybody at the daily limit", async () => {
    const { countHit } = memoryCounter();
    const { allPerDay } = RATE_LIMITS["contact-form"];
    const send = (i: number, now = NOON) =>
      checkRateLimit("contact-form", from(`198.51.100.${i}`), {
        now,
        countHit,
      });
    for (let i = 0; i < allPerDay; i++) {
      expect((await send(i)).allowed).toBe(true);
    }
    expect((await send(allPerDay)).allowed).toBe(false);
    expect((await send(allPerDay, NOON + DAY_MS)).allowed).toBe(true);
  });

  it("does not let a blocked sender use up the daily limit", async () => {
    const { counters, countHit } = memoryCounter();
    for (let i = 0; i < limit + 20; i++) {
      await checkRateLimit("contact-form", from("192.0.2.7"), {
        now: NOON,
        countHit,
      });
    }
    expect(counters.get("contact-form:all:2026-01-15")?.count).toBe(limit);
  });

  it("stores no IP address and an end date for each counter", async () => {
    const { counters, countHit } = memoryCounter();
    await checkRateLimit("upload-url", from("192.0.2.7"), {
      now: NOON,
      countHit,
    });
    expect(Array.from(counters.keys()).join()).not.toContain("192.0.2");
    expect(
      Array.from(counters.values()).map((c) => c.expiresAt.getTime())
    ).toEqual([NOON + HOUR_MS, Date.UTC(2026, 0, 16)]);
  });

  it("lets the request through if the database fails", async () => {
    const decision = await checkRateLimit("contact-form", from("192.0.2.7"), {
      countHit: async () => {
        throw new Error("database down");
      },
    });
    expect(decision.allowed).toBe(true);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("lets the request through if the database does not answer", async () => {
    vi.useFakeTimers();
    const pending = checkRateLimit("contact-form", from("192.0.2.7"), {
      countHit: () => new Promise(() => {}),
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect((await pending).allowed).toBe(true);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("lets the request through without a configured database", async () => {
    vi.stubEnv("MONGODB_URI", "");
    const decision = await checkRateLimit("contact-form", from("192.0.2.7"));
    expect(decision.allowed).toBe(true);
    expect(console.error).toHaveBeenCalledOnce();
  });
});
