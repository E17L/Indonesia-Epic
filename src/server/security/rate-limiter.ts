import "server-only";
import { serverEnv } from "@/server/config/env";
import { DomainError } from "@/server/domain/errors";

interface MemoryBucket {
  count: number;
  resetAtMs: number;
}

const memoryBuckets = new Map<string, MemoryBucket>();

export function resetInMemoryRateLimits(): void {
  memoryBuckets.clear();
}

export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("cf-connecting-ip")?.trim() || headers.get("x-real-ip")?.trim() || "127.0.0.1";
}

async function checkUpstashFixedWindow(
  baseUrl: string,
  restToken: string,
  bucketKey: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; count: number }> {
  // Pipeline INCR + EXPIRE NX over Upstash Redis REST API
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${restToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      ["INCR", bucketKey],
      ["EXPIRE", bucketKey, String(windowSeconds), "NX"],
    ]),
    signal: AbortSignal.timeout(3_000),
  });

  if (!response.ok) {
    throw new Error(`Upstash HTTP ${response.status}`);
  }
  const results = (await response.json()) as Array<{ result?: number }>;
  const count = Number(results[0]?.result ?? 1);
  return { allowed: count <= limit, count };
}

function checkMemoryFixedWindow(
  bucketKey: string,
  limit: number,
  windowSeconds: number,
  nowMs: number,
): { allowed: boolean; count: number } {
  const existing = memoryBuckets.get(bucketKey);
  if (!existing || existing.resetAtMs <= nowMs) {
    memoryBuckets.set(bucketKey, { count: 1, resetAtMs: nowMs + windowSeconds * 1000 });
    return { allowed: 1 <= limit, count: 1 };
  }
  existing.count += 1;
  return { allowed: existing.count <= limit, count: existing.count };
}

/**
 * Enforces fixed-window rate limits via Upstash Redis REST (`ADR-10`) with an
 * automatic in-memory fallback for local development and deterministic tests.
 */
export async function assertRateLimit(input: {
  namespace: string;
  identifier: string;
  limit: number;
  windowSeconds: number;
  nowMs?: number;
}): Promise<void> {
  const nowMs = input.nowMs ?? Date.now();
  const windowSlot = Math.floor(nowMs / (input.windowSeconds * 1000));
  const bucketKey = `rl:${input.namespace}:${input.identifier}:${windowSlot}`;

  const env = serverEnv();
  const outcome =
    env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
      ? await checkUpstashFixedWindow(
          env.UPSTASH_REDIS_REST_URL,
          env.UPSTASH_REDIS_REST_TOKEN,
          bucketKey,
          input.limit,
          input.windowSeconds,
        )
      : checkMemoryFixedWindow(bucketKey, input.limit, input.windowSeconds, nowMs);

  if (!outcome.allowed) {
    throw new DomainError("RATE_LIMITED", "Too many requests. Please wait before trying again.");
  }
}
