import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getDMQueue, getRedisConnection } from "@/lib/queue/client";
import { getWorkerHealth } from "@/lib/ops/worker-health";
import {
  hasWebhookSigningSecret,
  isWebhookSignatureBypassEnabled,
} from "@/lib/meta/webhook-bypass";

export const runtime = "nodejs";
// Health must reflect live state (worker heartbeat, queue depth), never a
// cached response, or it reports stale worker start times.
export const dynamic = "force-dynamic";

type CheckStatus = "ok" | "error";

interface HealthCheck {
  status: CheckStatus;
  detail?: string;
}

async function checkDatabase(): Promise<HealthCheck> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: "ok" };
  } catch (error) {
    return {
      status: "error",
      detail: error instanceof Error ? error.message : "Database check failed",
    };
  }
}

async function checkRedis(): Promise<HealthCheck> {
  try {
    const pong = await getRedisConnection().ping();
    return { status: pong === "PONG" ? "ok" : "error", detail: pong };
  } catch (error) {
    return {
      status: "error",
      detail: error instanceof Error ? error.message : "Redis check failed",
    };
  }
}

async function checkQueue(): Promise<HealthCheck & { counts?: unknown }> {
  try {
    const counts = await getDMQueue().getJobCounts(
      "waiting",
      "active",
      "delayed",
      "failed"
    );
    return { status: "ok", counts };
  } catch (error) {
    return {
      status: "error",
      detail: error instanceof Error ? error.message : "Queue check failed",
    };
  }
}

// How long a job may sit in "waiting" with nothing active before the queue is
// reported as stalled.
const QUEUE_STALL_THRESHOLD_MS = 3 * 60 * 1000;

/**
 * A dead queue consumer is the one failure a worker heartbeat cannot see.
 *
 * On 2026-12-21 the BullMQ consumer lost its Redis connection to an ECONNRESET
 * storm while the worker process stayed up (its pollers keep it alive), so
 * `worker.healthy` reported true for ~20 hours while five comment jobs sat in
 * "waiting" untouched and no DM was sent. A heartbeat proves the process is
 * alive, not that it is draining work. This check is what makes that visible.
 */
async function checkQueueDrain(): Promise<
  HealthCheck & { oldestWaitingAgeMs?: number }
> {
  try {
    const queue = getDMQueue();
    // asc = true → oldest first, so index 0 is the longest-waiting job.
    const [oldest] = await queue.getJobs(["waiting"], 0, 0, true);
    if (!oldest) return { status: "ok" };

    const ageMs = Date.now() - oldest.timestamp;
    const activeCount = await queue.getActiveCount();

    if (activeCount === 0 && ageMs > QUEUE_STALL_THRESHOLD_MS) {
      return {
        status: "error",
        detail:
          `oldest waiting job is ${Math.round(ageMs / 1000)}s old with ` +
          `nothing active — the queue consumer is probably dead ` +
          `(restart it: pm2 restart openreply-worker)`,
        oldestWaitingAgeMs: ageMs,
      };
    }

    return { status: "ok", oldestWaitingAgeMs: ageMs };
  } catch (error) {
    return {
      status: "error",
      detail:
        error instanceof Error ? error.message : "Queue drain check failed",
    };
  }
}

export async function GET() {
  const [database, redis, queue, queueDrain, worker] = await Promise.all([
    checkDatabase(),
    checkRedis(),
    checkQueue(),
    checkQueueDrain(),
    getWorkerHealth().catch((error) => ({
      healthy: false,
      heartbeat: null,
      ageMs: null,
      error: error instanceof Error ? error.message : "Worker check failed",
    })),
  ]);

  const healthy =
    database.status === "ok" &&
    redis.status === "ok" &&
    queue.status === "ok" &&
    queueDrain.status === "ok" &&
    worker.healthy;

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      // Security posture is reported but deliberately does NOT feed the
      // `status`/HTTP code above: a running signature bypass is a real problem
      // worth alerting on, but folding it into 503 would page on-call as an
      // availability outage and mask the database/queue/worker checks. Booleans
      // only — never the secret values themselves.
      security: {
        webhookSignatureBypass: isWebhookSignatureBypassEnabled(),
        webhookSigningSecretConfigured: hasWebhookSigningSecret(),
      },
      checks: {
        database,
        redis,
        queue,
        queueDrain,
        worker,
      },
    },
    { status: healthy ? 200 : 503 }
  );
}
