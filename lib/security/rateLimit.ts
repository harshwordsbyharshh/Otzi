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
