import { createHmac } from "node:crypto";

/**
 * Bounded-memory sliding/fixed-window rate limiter.
 *
 * IMPORTANT LIMITATION:
 * In serverless deployments (such as Vercel), each function instance maintains its
 * own in-memory Map. This limiter provides best-effort burst protection per instance
 * and does NOT provide globally consistent distributed rate limiting across cold
 * starts or multiple instances.
 */

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxEntries?: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  count: number;
  expiresAt: number;
}

export class BoundedRateLimiter {
  private readonly store = new Map<string, BucketEntry>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxEntries: number;

  constructor(options: RateLimiterOptions) {
    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.maxEntries = options.maxEntries ?? 1000;
  }

  pruneExpired(now = Date.now()): void {
    for (const [key, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) {
        this.store.delete(key);
      }
    }
  }

  check(key: string, now = Date.now()): RateLimitDecision {
    this.pruneExpired(now);

    const existing = this.store.get(key);
    if (!existing || existing.expiresAt <= now) {
      // Enforce bounded memory by evicting the oldest inserted entry when full
      if (this.store.size >= this.maxEntries) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey !== undefined) {
          this.store.delete(oldestKey);
        }
      }

      this.store.set(key, { count: 1, expiresAt: now + this.windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSeconds: 0,
      };
    }

    if (existing.count >= this.maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existing.expiresAt - now) / 1000)
      );
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
      };
    }

    existing.count += 1;
    // Refresh insertion order for LRU-like eviction when bounded
    this.store.delete(key);
    this.store.set(key, existing);

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - existing.count),
      retryAfterSeconds: 0,
    };
  }

  get size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }
}

export const contactRateLimiter = new BoundedRateLimiter({
  windowMs: 10 * 60 * 1000, // 10 minutes
  maxRequests: 5,
  maxEntries: 1000,
});

/**
 * Derives a privacy-preserving HMAC-SHA256 rate-limit bucket key so raw
 * email addresses or client IP addresses are never stored in Redis.
 */
export function createHmacBucketKey(
  secret: string,
  namespace: "email" | "phone" | "ip",
  rawValue: string
): string {
  const digest = createHmac("sha256", secret)
    .update(`${namespace}:${rawValue.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 32);
  return `rl:contact:${namespace}:${digest}`;
}

export interface DistributedRateLimiter {
  check(key: string): Promise<RateLimitDecision>;
}

export interface UpstashRateLimiterOptions {
  restUrl: string;
  restToken: string;
  windowMs: number;
  maxRequests: number;
  fetchImpl?: typeof fetch;
}

const ATOMIC_FIXED_WINDOW_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`.trim();

/**
 * Atomic Redis-backed fixed-window rate limiter using Upstash REST API.
 * Fails closed (throws) when Redis is unreachable or returns an invalid response.
 */
export class UpstashDistributedRateLimiter implements DistributedRateLimiter {
  private readonly restUrl: string;
  private readonly restToken: string;
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: UpstashRateLimiterOptions) {
    this.restUrl = options.restUrl.replace(/\/+$/, "");
    this.restToken = options.restToken;
    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async check(key: string): Promise<RateLimitDecision> {
    const res = await this.fetchImpl(`${this.restUrl}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["EVAL", ATOMIC_FIXED_WINDOW_LUA, 1, key, this.windowMs]),
      signal: AbortSignal.timeout(3000),
    });

    if (!res.ok) {
      throw new Error(`Upstash REST error: HTTP ${res.status}`);
    }

    const payload = (await res.json()) as { result?: unknown; error?: string };
    if (payload?.error || !Array.isArray(payload?.result) || payload.result.length < 2) {
      throw new Error("Invalid Upstash rate-limit response");
    }

    const count = Number(payload.result[0]);
    const ttlMs = Number(payload.result[1]);
    if (!Number.isFinite(count) || !Number.isFinite(ttlMs)) {
      throw new Error("Non-numeric Upstash rate-limit response");
    }

    if (count > this.maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - count),
      retryAfterSeconds: 0,
    };
  }
}
